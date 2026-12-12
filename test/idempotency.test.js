// Level 8: retrying a booking with the same Idempotency-Key never books twice.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { send, login } from "./helpers.js";
import { pool } from "../src/config/db.js";

let rohan, aarav, priya, eventId;
before(async () => {
  [rohan, aarav, priya] = await Promise.all(["rohan", "aarav", "priya"].map((u) => login(`${u}@example.com`)));
  const { body } = await send("POST", "/events", {
    title: "Retry Test", venue: "Hall", city: "Retrypur", total_seats: 30, price: 100,
    starts_at: `${new Date().getFullYear() + 1}-10-01 18:00:00`,
  }, rohan);
  eventId = body.data.id;
});

const book = (token, seat_numbers, key) =>
  send("POST", `/events/${eventId}/bookings`, { seat_numbers }, token, key ? { "Idempotency-Key": key } : {});
const bookingsWithKey = async (key) =>
  (await pool.query("SELECT COUNT(*) AS n FROM bookings WHERE idempotency_key = ?", [key]))[0][0].n;

test("a retry with the same key returns the same booking instead of a new one", async () => {
  const key = randomUUID();
  const first = await book(aarav, [1, 2], key);
  const retry = await book(aarav, [2, 1], key); // same seats, different order: same request
  assert.equal(first.status, 201);
  assert.equal(retry.status, 201);
  assert.equal(retry.body.data.id, first.body.data.id);
  assert.equal(first.headers.get("idempotent-replayed"), null);
  assert.equal(retry.headers.get("idempotent-replayed"), "true");
  assert.equal(await bookingsWithKey(key), 1);
});

test("10 copies of one request at the same moment: one booking, everyone gets it", async () => {
  // e.g. a flaky network makes the app fire the same request again and again
  const key = randomUUID();
  const results = await Promise.all(Array.from({ length: 10 }, () => book(aarav, [3, 4], key)));
  assert.deepEqual(results.map((r) => r.status), Array(10).fill(201));
  assert.equal(new Set(results.map((r) => r.body.data.id)).size, 1);
  assert.equal(results.filter((r) => r.headers.get("idempotent-replayed") === null).length, 1);
  assert.equal(await bookingsWithKey(key), 1);
});

test("reusing a key for a different booking is refused", async () => {
  const key = randomUUID();
  assert.equal((await book(aarav, [5], key)).status, 201);
  const other = await book(aarav, [6], key);
  assert.equal(other.status, 422);
  assert.equal(other.body.error.code, "IDEMPOTENCY_KEY_REUSED");
});

test("same key, different requests, at the same moment: one wins, the rest are refused", async () => {
  const key = randomUUID();
  const results = await Promise.all([7, 8, 9, 10, 11].map((n) => book(aarav, [n], key)));
  assert.equal(results.filter((r) => r.status === 201).length, 1);
  assert.ok(results.filter((r) => r.status !== 201).every((r) => r.body.error.code === "IDEMPOTENCY_KEY_REUSED"));
  assert.equal(await bookingsWithKey(key), 1);
});

test("keys belong to one user: the same key from someone else is a separate booking", async () => {
  const key = randomUUID();
  const a = await book(aarav, [12], key);
  const p = await book(priya, [13], key);
  assert.equal(p.status, 201);
  assert.notEqual(p.body.data.id, a.body.data.id);
});

test("a failed attempt doesn't use up the key", async () => {
  const key = randomUUID();
  await book(priya, [14], randomUUID()); // Priya takes seat 14
  assert.equal((await book(aarav, [14], key)).body.error.code, "SEAT_TAKEN");
  assert.equal((await book(aarav, [14], key)).body.error.code, "SEAT_TAKEN"); // retried: same answer, not a 422
  assert.equal(await bookingsWithKey(key), 0);
});

test("the header is required and checked", async () => {
  for (const key of [undefined, "short", "has spaces in it", "x".repeat(101)]) {
    const res = await book(aarav, [20], key);
    assert.equal(res.status, 400, String(key));
    assert.equal(res.body.error.code, "IDEMPOTENCY_KEY_REQUIRED");
  }
});
