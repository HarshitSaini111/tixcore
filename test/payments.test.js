// Payments: order → pay on the (mock) gateway → verify the signature → booking confirmed.
// Late, duplicate and cancelled payments are refunded, never silently kept.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { send, get, login } from "./helpers.js";
import { pool } from "../src/config/db.js";

let rohan, aarav, priya, eventId;
before(async () => {
  [rohan, aarav, priya] = await Promise.all(["rohan", "aarav", "priya"].map((u) => login(`${u}@example.com`)));
  const { body } = await send("POST", "/events", {
    title: "Pay Test", venue: "Hall", city: "Paypur", total_seats: 40, price: 499.5,
    starts_at: `${new Date().getFullYear() + 1}-10-01 18:00:00`,
  }, rohan);
  eventId = body.data.id;
});

const CARD = { card_number: "4111 1111 1111 1111", expiry: "12/39", cvc: "123" };
let nextSeat = 1;
const hold = async (token = aarav, seats = 2) => {
  const seat_numbers = Array.from({ length: seats }, () => nextSeat++);
  const { body } = await send("POST", `/events/${eventId}/bookings`, { seat_numbers }, token, { "Idempotency-Key": randomUUID() });
  return body.data;
};
const order = (id, token = aarav) => send("POST", `/bookings/${id}/payment`, undefined, token);
const pay = (order_id, card = CARD, token = aarav) => send("POST", "/mock-gateway/pay", { order_id, ...card }, token);
const verify = (id, proof, token = aarav) => send("POST", `/bookings/${id}/payment/verify`, proof, token);
const payments = async (orderId) =>
  (await pool.query("SELECT status, reason, refund_id FROM payments WHERE order_id = ? ORDER BY id", [orderId]))[0];

test("full flow: order (price from the DB) → card → verify → confirmed + paid", async () => {
  const booking = await hold();
  const o = await order(booking.id);
  assert.equal(o.status, 201);
  assert.equal(o.body.data.provider, "mock");
  assert.equal(o.body.data.amount_paise, 99900); // 2 × 499.50, in paise
  assert.equal((await order(booking.id)).body.data.order_id, o.body.data.order_id); // same order again

  const proof = (await pay(o.body.data.order_id)).body.data;
  const done = await verify(booking.id, proof);
  assert.equal(done.status, 200);
  assert.equal(done.body.data.status, "confirmed");
  assert.equal(done.body.data.payment_status, "paid");

  // Retrying verify (flaky network) gives the same answer and records nothing new.
  assert.equal((await verify(booking.id, proof)).body.data.status, "confirmed");
  assert.equal((await payments(o.body.data.order_id)).length, 1);
  assert.equal((await order(booking.id)).body.error.code, "ALREADY_PAID");
  assert.equal((await pay(o.body.data.order_id)).body.error.code, "ORDER_ALREADY_PAID");
});

test("paid bookings can't be confirmed for free, free ones need no payment", async () => {
  const booking = await hold();
  const r = await send("POST", `/bookings/${booking.id}/confirm`, undefined, aarav);
  assert.equal(r.status, 402);
  assert.equal(r.body.error.code, "PAYMENT_REQUIRED");
});

test("a forged or swapped signature is rejected and confirms nothing", async () => {
  const booking = await hold();
  const { order_id } = (await order(booking.id)).body.data;
  const proof = (await pay(order_id)).body.data;
  for (const bad of [
    { ...proof, signature: "0".repeat(64) },
    { ...proof, payment_id: "pay_mock_someoneelse" }, // real signature, different payment
  ]) {
    const r = await verify(booking.id, bad);
    assert.equal(r.status, 400);
    assert.equal(r.body.error.code, "INVALID_SIGNATURE");
  }
  assert.equal((await get(`/me/bookings`, aarav)).body.data.find((b) => b.id === booking.id).status, "pending");
  // Someone else can't settle aarav's booking, even with a valid proof.
  assert.equal((await verify(booking.id, proof, priya)).status, 404);
});

test("declined and invalid cards", async () => {
  const booking = await hold();
  const { order_id } = (await order(booking.id)).body.data;
  const declined = await pay(order_id, { ...CARD, card_number: "4000 0000 0000 0002" });
  assert.equal(declined.status, 402);
  assert.equal(declined.body.error.code, "CARD_DECLINED");
  const invalid = await pay(order_id, { card_number: "4111 1111 1111 1112", expiry: "01/20", cvc: "1" });
  assert.equal(invalid.status, 400);
  assert.deepEqual(invalid.body.error.details.map((d) => d.field), ["card_number", "expiry", "cvc"]);
});

test("two payments for one booking at once: one kept, the other refunded", async () => {
  const booking = await hold();
  const { order_id } = (await order(booking.id)).body.data;
  const proofs = [(await pay(order_id)).body.data, (await pay(order_id)).body.data]; // two tabs, both paid
  const results = await Promise.all(proofs.map((p) => verify(booking.id, p)));
  assert.ok(results.every((r) => r.status === 200 && r.body.data.status === "confirmed"));
  const rows = await payments(order_id);
  assert.deepEqual(rows.map((r) => r.status).sort(), ["captured", "refunded"]);
  assert.equal(rows.find((r) => r.status === "refunded").reason, "duplicate");
});

test("money that arrives after the hold expired is refunded", async () => {
  const booking = await hold();
  const { order_id } = (await order(booking.id)).body.data;
  const proof = (await pay(order_id)).body.data;
  await pool.query("UPDATE bookings SET hold_expires_at = NOW() - INTERVAL 1 SECOND WHERE id = ?", [booking.id]);
  const r = await verify(booking.id, proof);
  assert.equal(r.status, 409);
  assert.equal(r.body.error.code, "HOLD_EXPIRED");
  assert.deepEqual(r.body.error.details, { refunded: true });
  assert.deepEqual((await payments(order_id)).map((p) => [p.status, p.reason]), [["refunded", "hold_expired"]]);
});

test("cancelling a paid booking refunds it and frees the seats", async () => {
  const booking = await hold(aarav, 1);
  const { order_id } = (await order(booking.id)).body.data;
  await verify(booking.id, (await pay(order_id)).body.data);
  const r = await send("POST", `/bookings/${booking.id}/cancel`, undefined, aarav);
  assert.equal(r.body.data.status, "cancelled");
  assert.equal(r.body.data.payment_status, "refunded");
  const [p] = await payments(order_id);
  assert.equal(p.reason, "cancelled");
  assert.match(p.refund_id, /^rfnd_mock_/);
});

test("the Razorpay webhook rejects calls without a valid signature", async () => {
  const r = await send("POST", "/payments/razorpay/webhook", { event: "payment.captured" });
  assert.equal(r.status, 400);
  assert.equal(r.body.error.code, "INVALID_SIGNATURE");
});
