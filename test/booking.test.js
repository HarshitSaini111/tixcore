// Level 7: booking seats safely when many requests arrive at the same moment.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { send, get, login } from "./helpers.js";
import { pool } from "../src/config/db.js";
import { HOLDS_SEATS } from "../src/models/booking.model.js";

let rohan, eventId;
const users = []; // tokens of 10 fresh attendees
// Every call is a new booking attempt, so it gets a fresh Idempotency-Key (see idempotency.test.js for retries).
const book = (token, seat_numbers, id = eventId) =>
  send("POST", `/events/${id}/bookings`, { seat_numbers }, token, { "Idempotency-Key": randomUUID() });

before(async () => {
  rohan = await login("rohan@example.com");
  const { body } = await send("POST", "/events", {
    title: "Race Test", venue: "Hall", city: "Racepur", total_seats: 20, price: 250.5,
    starts_at: `${new Date().getFullYear() + 1}-09-01 18:00:00`,
  }, rohan);
  eventId = body.data.id;
  for (let i = 0; i < 10; i++) {
    const res = await send("POST", "/auth/signup", { name: `Racer ${i}`, email: `racer${i}@example.com`, password: "password123" });
    users.push(res.body.data.token);
  }
});

// The rule that must never break: a seat is in at most one active booking (held or paid).
async function doubleBookedSeats() {
  const [rows] = await pool.query(
    `SELECT bs.seat_id, COUNT(*) AS n FROM booking_seats bs JOIN bookings b ON b.id = bs.booking_id
     WHERE ${HOLDS_SEATS} GROUP BY bs.seat_id HAVING n > 1`
  );
  return rows;
}

test("30 people click 'book seat 1' at the same moment: exactly one gets it", async () => {
  const attempts = users.flatMap((token) => [token, token, token]).map((token) => book(token, [1]));
  const results = await Promise.all(attempts); // all 30 in flight together
  const won = results.filter((r) => r.status === 201);
  const lost = results.filter((r) => r.status === 409);
  assert.equal(won.length, 1);
  assert.equal(lost.length, 29);
  assert.ok(lost.every((r) => r.body.error.code === "SEAT_TAKEN"));
  assert.deepEqual(await doubleBookedSeats(), []);
});

test("overlapping multi-seat bookings racing each other never share a seat", async () => {
  // Seats 2..6, every request wants two neighbours: [2,3], [3,4], [4,5], [5,6], twice over.
  const pairs = [2, 3, 4, 5, 2, 3, 4, 5, 3, 4].map((n) => [n, n + 1]);
  const results = await Promise.all(pairs.map((seats, i) => book(users[i], seats)));
  const bookedSeats = results.filter((r) => r.status === 201).flatMap((r) => r.body.data.seat_numbers);
  assert.equal(new Set(bookedSeats).size, bookedSeats.length); // no seat handed out twice
  assert.ok(results.every((r) => r.status === 201 || r.body.error.code === "SEAT_TAKEN"));
  assert.deepEqual(await doubleBookedSeats(), []);
});

test("different seats at the same moment all succeed (no deadlocks)", async () => {
  const seats = [7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20];
  const results = await Promise.all(seats.map((n, i) => book(users[i % users.length], [n])));
  assert.deepEqual(results.map((r) => r.status), seats.map(() => 201));
  // available_seats (counted in SQL) agrees with the seat map
  const event = (await get(`/events/${eventId}`)).body.data;
  const map = (await get(`/events/${eventId}/seats`)).body.data.seats;
  assert.equal(event.available_seats, map.filter((s) => s.status === "available").length);
});

test("price is multiplied exactly, and the seat map updates", async () => {
  const { body } = await send("POST", "/events", {
    title: "Price Test", venue: "Hall", city: "Racepur", total_seats: 5, price: 250.5,
    starts_at: `${new Date().getFullYear() + 1}-09-02 18:00:00`,
  }, rohan);
  const res = await book(users[0], [2, 4], body.data.id);
  assert.equal(res.status, 201);
  assert.equal(res.body.data.total_amount, "501.00");
  assert.deepEqual(res.body.data.seat_numbers, [2, 4]);
  const map = (await get(`/events/${body.data.id}/seats`)).body.data;
  assert.equal(map.available_seats, 3);
  assert.deepEqual(map.seats.filter((s) => s.status === "held").map((s) => s.seat_number), [2, 4]);
});

test("cancelling frees the seats; only the owner can cancel, and only once", async () => {
  const { body } = await send("POST", "/events", {
    title: "Cancel Test", venue: "Hall", city: "Racepur", total_seats: 3,
    starts_at: `${new Date().getFullYear() + 1}-09-03 18:00:00`,
  }, rohan);
  const id = body.data.id;
  const booking = (await book(users[0], [1], id)).body.data;
  assert.equal((await book(users[1], [1], id)).status, 409);

  assert.equal((await send("POST", `/bookings/${booking.id}/cancel`, undefined, users[1])).status, 404); // not theirs
  const cancelled = await send("POST", `/bookings/${booking.id}/cancel`, undefined, users[0]);
  assert.equal(cancelled.body.data.status, "cancelled");
  assert.equal((await send("POST", `/bookings/${booking.id}/cancel`, undefined, users[0])).body.error.code, "ALREADY_CANCELLED");

  assert.equal((await book(users[1], [1], id)).status, 201); // the seat is free again
});

test("bad requests: missing seats, past events, no login, bad lists", async () => {
  const missing = await book(users[0], [999]);
  assert.equal(missing.status, 400);
  assert.deepEqual(missing.body.error.details, { seat_numbers: [999] });

  const { body } = await send("POST", "/events", {
    title: "Past Test", venue: "Hall", city: "Racepur", total_seats: 3,
    starts_at: `${new Date().getFullYear() + 1}-09-04 18:00:00`,
  }, rohan);
  await pool.query("UPDATE events SET starts_at = '2020-01-01 10:00:00' WHERE id = ?", [body.data.id]);
  assert.equal((await book(users[0], [1], body.data.id)).body.error.code, "EVENT_STARTED");

  assert.equal((await book(null, [1])).status, 401);
  assert.equal((await book(users[0], [])).status, 400);
  assert.equal((await book(users[0], [3, 3])).status, 400);
  assert.equal((await book(users[0], [1], 999999)).status, 404);
});
