// Level 2: joins across events, seats, users and bookings. Uses the sample data from db/schema.sql,
// which `npm test` loads fresh into tixcore_test before every run.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { app } from "../src/app.js";
import { pool } from "../src/config/db.js";

const server = app.listen(0);
const api = `http://localhost:${server.address().port}/api`;
const get = async (path) => {
  const res = await fetch(api + path);
  return { status: res.status, body: await res.json() };
};

after(async () => {
  server.close();
  await pool.end();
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

test("user bookings come with their event and seat numbers", async () => {
  const { status, body } = await get("/users/2/bookings");
  assert.equal(status, 200);
  assert.equal(body.data.user.name, "Priya Sharma");
  assert.deepEqual(
    body.data.bookings.map((b) => [b.status, b.event.title, b.seat_numbers]),
    [
      ["confirmed", "Standup Night", [10]],
      ["cancelled", "Arijit Singh Live", [3]],
    ]
  );
  assert.deepEqual((await get("/users/3/bookings")).body.data.bookings, []);
  assert.equal((await get("/users/999/bookings")).status, 404);
  assert.equal((await get("/users/abc/bookings")).status, 400);
});
