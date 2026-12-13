// Level 2: joins across events, seats, users and bookings. Uses the sample data from db/schema.sql,
// which `npm test` loads fresh into tixcore_test before every run.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { send, get, login } from "./helpers.js";
import { pool } from "../src/config/db.js";
import * as Event from "../src/models/event.model.js";

let rohan, priya;
before(async () => {
  [rohan, priya] = await Promise.all([login("rohan@example.com"), login("priya@example.com")]);
});

test("available_seats counts only confirmed bookings", async () => {
  const { body } = await get("/events/1");
  // 500 seats; Aarav holds 2; Priya's seat 3 booking was cancelled, so it's free again.
  assert.equal(body.data.available_seats, 498);
  const list = (await get("/events")).body.data;
  assert.equal(list.find((e) => e.id === 3).available_seats, 80);
});

test("seat map marks booked and free seats", async () => {
  const { status, body } = await get("/events/1/seats");
  assert.equal(status, 200);
  assert.equal(body.data.seats.length, 500);
  const statusOf = (n) => body.data.seats.find((s) => s.seat_number === n).status;
  assert.equal(statusOf(1), "booked");
  assert.equal(statusOf(2), "booked");
  assert.equal(statusOf(3), "available"); // cancelled booking
  assert.equal((await get("/events/999/seats")).status, 404);
});

test("my bookings come with their event and seat numbers", async () => {
  const { status, body } = await get("/me/bookings", priya);
  assert.equal(status, 200);
  // Other test files book as Priya in parallel, so only look at the seeded events (ids 1-3).
  assert.deepEqual(
    body.data.filter((b) => b.event.id <= 3).map((b) => [b.status, b.event.title, b.seat_numbers]),
    [
      ["confirmed", "Standup Night", [10]],
      ["cancelled", "Arijit Singh Live", [3]],
    ]
  );
  assert.deepEqual((await get("/me/bookings", rohan)).body.data, []);
});

test("creating an event creates its seats; deleting it removes them", async () => {
  const starts_at = `${new Date().getFullYear() + 1}-05-01 18:00:00`;
  const { status, body } = await send("POST", "/events", {
    title: "Small Gig", venue: "Room 1", city: "Delhi", starts_at, total_seats: 5,
  }, rohan);
  assert.equal(status, 201);
  assert.equal(body.data.available_seats, 5);
  const id = body.data.id;
  assert.deepEqual((await get(`/events/${id}/seats`)).body.data.seats.map((s) => s.seat_number), [1, 2, 3, 4, 5]);

  assert.equal((await send("DELETE", `/events/${id}`, undefined, rohan)).status, 204);
  const [[{ left }]] = await pool.query("SELECT COUNT(*) AS `left` FROM seats WHERE event_id = ?", [id]);
  assert.equal(left, 0); // ON DELETE CASCADE removed the seats
});

test("total_seats is fixed after creation", async () => {
  const { status, body } = await send("PATCH", "/events/2", { total_seats: 10 }, rohan);
  assert.equal(status, 400);
  assert.deepEqual(body.error.details, [
    { field: "total_seats", message: "can't be changed after the event is created" },
  ]);
});

test("an event with bookings can't be deleted (409), and nothing is lost", async () => {
  const { status, body } = await send("DELETE", "/events/1", undefined, rohan);
  assert.equal(status, 409);
  assert.equal(body.error.message, "Event has bookings and can't be deleted");
  assert.equal((await get("/events/1/seats")).body.data.seats.length, 500); // cascade was rolled back too
});

test("if creating the seats fails, the event is rolled back too", async (t) => {
  // Count only this test's event: other test files create and delete events at the same time.
  const title = "Rollback Probe";
  const count = async () => (await pool.query("SELECT COUNT(*) AS n FROM events WHERE title = ?", [title]))[0][0].n;

  // Make only the seats INSERT fail, after the event INSERT has already run inside the transaction.
  const realGetConnection = pool.getConnection.bind(pool);
  t.mock.method(pool, "getConnection", async () => {
    const conn = await realGetConnection(); // a fresh wrapper each time, so patching it is safe
    const realQuery = conn.query.bind(conn);
    conn.query = (sql, ...rest) =>
      sql.startsWith("INSERT INTO seats") ? Promise.reject(new Error("seats insert failed")) : realQuery(sql, ...rest);
    return conn;
  });

  await assert.rejects(
    Event.create({ title, venue: "V", city: "C", starts_at: "2030-01-01 10:00:00", total_seats: 3 }, 3),
    /seats insert failed/
  );
  assert.equal(await count(), 0); // ROLLBACK removed the event that was already inserted
});
