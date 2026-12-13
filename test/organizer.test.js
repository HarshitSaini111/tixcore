// Organizer dashboard: sales per event, and the attendee list (owner only).
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { send, get, login } from "./helpers.js";
import { pool } from "../src/config/db.js";

let rohan, aarav, priya, eventId;
before(async () => {
  [rohan, aarav, priya] = await Promise.all(["rohan", "aarav", "priya"].map((u) => login(`${u}@example.com`)));
  const { body } = await send("POST", "/events", {
    title: "Dash Test", venue: "Hall", city: "Dashpur", total_seats: 20, price: 0,
    starts_at: `${new Date().getFullYear() + 1}-09-01 18:00:00`,
  }, rohan);
  eventId = body.data.id;
});

const book = async (token, seat_numbers) =>
  (await send("POST", `/events/${eventId}/bookings`, { seat_numbers }, token, { "Idempotency-Key": randomUUID() })).body.data;
const confirm = (id, token) => send("POST", `/bookings/${id}/confirm`, undefined, token);

test("dashboard counts sold, held and revenue per event; cancelled and expired don't count", async () => {
  const a = await book(aarav, [1, 2]);
  await confirm(a.id, aarav); // 2 sold
  await book(priya, [3]); // 1 held
  const c = await book(priya, [4]);
  await send("POST", `/bookings/${c.id}/cancel`, undefined, priya); // cancelled: nothing
  const d = await book(aarav, [5]);
  await pool.query("UPDATE bookings SET hold_expires_at = NOW() - INTERVAL 1 SECOND WHERE id = ?", [d.id]); // expired: nothing
  // Price is 0 above; give one confirmed booking a price to check revenue adds up.
  await pool.query("UPDATE bookings SET total_amount = 1499.50 WHERE id = ?", [a.id]);

  const { status, body } = await get("/me/events", rohan);
  assert.equal(status, 200);
  const mine = body.data.find((e) => e.id === eventId);
  assert.deepEqual(
    { sold: mine.sold, held: mine.held, bookings: mine.bookings, revenue: mine.revenue },
    { sold: 2, held: 1, bookings: 1, revenue: "1499.50" }
  );
});

test("only organizers have a dashboard", async () => {
  assert.equal((await get("/me/events", aarav)).status, 403);
  assert.equal((await get("/me/events")).status, 401);
});

test("attendees: confirmed bookings with names and seats, owner only", async () => {
  const { status, body } = await get(`/events/${eventId}/attendees`, rohan);
  assert.equal(status, 200);
  assert.deepEqual(body.data.map((a) => [a.name, a.email, a.seat_numbers]), [["Aarav Mehta", "aarav@example.com", [1, 2]]]);
  assert.equal((await get(`/events/${eventId}/attendees`, aarav)).status, 403); // attendees can't

  // Another organizer can't see rohan's attendees, and doesn't get rohan's events on their dashboard.
  const email = `org-${randomUUID()}@example.com`;
  const other = (await send("POST", "/auth/signup", { name: "Other Org", email, password: "password123", role: "organizer" })).body.data.token;
  assert.equal((await get(`/events/${eventId}/attendees`, other)).status, 403);
  assert.deepEqual((await get("/me/events", other)).body.data, []);
});
