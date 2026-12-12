// Level 11: security headers (helmet) and rate limits.
// Rate-limit counters live in memory per process, and every test file runs in its own process,
// so hammering the limits here can't affect other files.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { send, get, login } from "./helpers.js";

let rohan, eventId;
before(async () => {
  rohan = await login("rohan@example.com");
  const { body } = await send("POST", "/events", {
    title: "Limit Test", venue: "Hall", city: "Limitpur", total_seats: 100, price: 10,
    starts_at: `${new Date().getFullYear() + 1}-10-01 18:00:00`,
  }, rohan);
  eventId = body.data.id;
});

const tryLogin = (email, password) => send("POST", "/auth/login", { email, password });
async function newUser() {
  const email = `u-${randomUUID()}@example.com`;
  await send("POST", "/auth/signup", { name: "Limit", email, password: "password123" });
  return (await tryLogin(email, "password123")).body.data.token;
}

test("security headers are set on every response", async () => {
  const { headers } = await get("/events");
  assert.equal(headers.get("x-content-type-options"), "nosniff");
  assert.equal(headers.get("x-frame-options"), "SAMEORIGIN");
  assert.match(headers.get("content-security-policy"), /default-src 'self'/);
  assert.match(headers.get("strict-transport-security"), /max-age=/);
  assert.equal(headers.get("x-powered-by"), null);
});

test("5 wrong passwords lock that account (from this IP) for a while", async () => {
  const email = "aarav@example.com";
  for (let i = 0; i < 5; i++) assert.equal((await tryLogin(email, "wrong-password")).status, 401);
  const blocked = await tryLogin(email, "password123"); // even the right password waits now
  assert.equal(blocked.status, 429);
  assert.equal(blocked.body.error.code, "RATE_LIMITED");
  assert.ok(Number(blocked.headers.get("retry-after")) > 0);
  assert.equal((await tryLogin("AARAV@example.com ", "password123")).status, 429); // same account, other spelling
  assert.equal((await tryLogin("priya@example.com", "password123")).status, 200); // other accounts are fine
});

test("successful logins don't count towards the lockout", async () => {
  for (let i = 0; i < 8; i++) assert.equal((await tryLogin("priya@example.com", "password123")).status, 200);
});

test("a user can create at most 20 bookings a minute; replays and refusals don't count", async () => {
  const token = await newUser();
  const book = (seat, key = randomUUID()) =>
    send("POST", `/events/${eventId}/bookings`, { seat_numbers: [seat] }, token, { "Idempotency-Key": key });

  const key = randomUUID();
  assert.equal((await book(1, key)).status, 201);
  assert.equal((await book(1, key)).headers.get("idempotent-replayed"), "true"); // replay: free
  assert.equal((await book(1)).status, 409); // seat taken: free
  for (let seat = 2; seat <= 20; seat++) assert.equal((await book(seat)).status, 201);

  const over = await book(21);
  assert.equal(over.status, 429);
  assert.equal(over.body.error.code, "RATE_LIMITED");
  assert.equal((await book(21, randomUUID())).status, 429);
  assert.equal((await send("POST", `/events/${eventId}/bookings`, { seat_numbers: [22] }, await newUser(),
    { "Idempotency-Key": randomUUID() })).status, 201); // another user isn't affected
});

// Last: after this, every /api request from this process is blocked for a minute.
test("one client gets at most 300 API requests a minute", async () => {
  let n = 0, res;
  do res = await get("/nope"), n++; while (res.status !== 429 && n < 400);
  assert.equal(res.status, 429);
  assert.ok(n <= 300, `blocked after ${n} requests`);
  assert.equal(res.body.error.code, "RATE_LIMITED");
  assert.match(res.headers.get("ratelimit-policy"), /q=300/);
  assert.equal((await fetch(new URL("/health", (await import("./helpers.js")).api)).catch(() => null))?.status, 200); // /health isn't under /api
});
