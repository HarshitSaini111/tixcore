// Level 9: a booking holds seats for 10 minutes; unpaid holds expire and free the seats.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { send, get, login } from "./helpers.js";
import { pool } from "../src/config/db.js";
import { expireHolds } from "../src/models/booking.model.js";
import { startExpireHoldsJob } from "../src/jobs/expire-holds.js";

let rohan, aarav, priya, eventId;
before(async () => {
  [rohan, aarav, priya] = await Promise.all(["rohan", "aarav", "priya"].map((u) => login(`${u}@example.com`)));
  const { body } = await send("POST", "/events", {
    title: "Hold Test", venue: "Hall", city: "Holdpur", total_seats: 40, price: 0, // free: /confirm is only for free bookings (paid ones: payments.test.js)
    starts_at: `${new Date().getFullYear() + 1}-11-01 18:00:00`,
  }, rohan);
  eventId = body.data.id;
});

const book = (token, seat_numbers) =>
  send("POST", `/events/${eventId}/bookings`, { seat_numbers }, token, { "Idempotency-Key": randomUUID() });
const confirm = (id, token) => send("POST", `/bookings/${id}/confirm`, undefined, token);
const cancel = (id, token) => send("POST", `/bookings/${id}/cancel`, undefined, token);
const seatStatus = async (n) =>
  (await get(`/events/${eventId}/seats`)).body.data.seats.find((s) => s.seat_number === n).status;
// Pretend the 10 minutes have passed, using MySQL's clock like the app does.
const expireNow = (id) =>
  pool.query("UPDATE bookings SET hold_expires_at = NOW() - INTERVAL 1 SECOND WHERE id = ?", [id]);

test("a new booking is a 10-minute hold, and its seats show as held", async () => {
  const { status, body } = await book(aarav, [1]);
  assert.equal(status, 201);
  assert.equal(body.data.status, "pending");
  assert.ok(body.data.hold_seconds_left > 590 && body.data.hold_seconds_left <= 600);
  assert.equal(await seatStatus(1), "held");
  assert.equal((await book(priya, [1])).body.error.code, "SEAT_TAKEN"); // a hold blocks others
});

test("paying confirms the hold; paying again is harmless", async () => {
  const { body } = await book(aarav, [2]);
  const paid = await confirm(body.data.id, aarav);
  assert.equal(paid.status, 200);
  assert.equal(paid.body.data.status, "confirmed");
  assert.equal(paid.body.data.hold_seconds_left, null);
  assert.equal(await seatStatus(2), "booked");
  assert.equal((await confirm(body.data.id, aarav)).body.data.status, "confirmed");
  assert.equal((await confirm(body.data.id, priya)).status, 404); // not hers
});

test("10 'pay' clicks at once: all get the same confirmed booking", async () => {
  const { body } = await book(aarav, [3]);
  const results = await Promise.all(Array.from({ length: 10 }, () => confirm(body.data.id, aarav)));
  assert.deepEqual(results.map((r) => r.status), Array(10).fill(200));
  assert.ok(results.every((r) => r.body.data.status === "confirmed"));
});

test("when the hold runs out, the seats are free at once, even before the job runs", async () => {
  const { body } = await book(aarav, [4, 5]);
  await expireNow(body.data.id);

  assert.equal(await seatStatus(4), "available");
  const mine = (await get("/me/bookings", aarav)).body.data.find((b) => b.id === body.data.id);
  assert.equal(mine.status, "expired"); // shown as expired although the row still says pending

  assert.equal((await book(priya, [4])).status, 201); // someone else can take it now
  assert.equal((await confirm(body.data.id, aarav)).body.error.code, "HOLD_EXPIRED"); // too late to pay
  assert.equal((await cancel(body.data.id, aarav)).body.error.code, "HOLD_EXPIRED");
});

test("expireHolds() marks run-out holds as expired, and only those", async () => {
  const a = (await book(aarav, [10])).body.data;
  const b = (await book(aarav, [11])).body.data;
  await expireNow(a.id);
  assert.ok((await expireHolds()) >= 1);
  const [[rowA]] = await pool.query("SELECT status FROM bookings WHERE id = ?", [a.id]);
  const [[rowB]] = await pool.query("SELECT status FROM bookings WHERE id = ?", [b.id]);
  assert.equal(rowA.status, "expired");
  assert.equal(rowB.status, "pending"); // still inside its 10 minutes
});

test("the background job runs on its own and survives errors", async () => {
  const { body } = await book(aarav, [12]);
  await expireNow(body.data.id);
  const logs = [];
  const stop = startExpireHoldsJob({ everyMs: 50, log: { info: (m) => logs.push(m), error: (m) => logs.push(m) } });
  await sleep(300);
  stop();
  const [[row]] = await pool.query("SELECT status FROM bookings WHERE id = ?", [body.data.id]);
  assert.equal(row.status, "expired");
  assert.ok(logs.some((m) => m.includes("expired")));
});

test("cancel works on holds and paid bookings, once", async () => {
  const hold = (await book(aarav, [20])).body.data;
  assert.equal((await cancel(hold.id, aarav)).body.data.status, "cancelled");
  assert.equal(await seatStatus(20), "available");
  assert.equal((await confirm(hold.id, aarav)).body.error.code, "ALREADY_CANCELLED"); // can't pay a cancelled one

  const paid = (await book(aarav, [21])).body.data;
  await confirm(paid.id, aarav);
  assert.equal((await cancel(paid.id, aarav)).body.data.status, "cancelled");
  assert.equal((await cancel(paid.id, aarav)).body.error.code, "ALREADY_CANCELLED");
});

test("racing: a hold ends while someone pays and someone else books", async () => {
  // Repeat a few times: the expired hold must never be paid AND re-sold.
  for (let i = 0; i < 5; i++) {
    const seat = 30 + i;
    const hold = (await book(aarav, [seat])).body.data;
    await expireNow(hold.id);
    const [pay, steal] = await Promise.all([confirm(hold.id, aarav), book(priya, [seat])]);
    assert.equal(pay.body.error?.code, "HOLD_EXPIRED");
    assert.equal(steal.status, 201);
  }
});
