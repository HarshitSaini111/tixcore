// Level 1 tests: events CRUD and validation, against tixcore_test (reset before every run).
// Run with: npm test   (MySQL must be up: npm run db)
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { send, get, login } from "./helpers.js";

let rohan; // organizer who owns the seeded events
before(async () => {
  rohan = await login("rohan@example.com");
});

// A date always one year ahead, so the tests don't start failing once 2027 has passed.
const nextYear = `${new Date().getFullYear() + 1}-03-01 18:00:00`;
const valid = { title: "Test Gig", venue: "Hall A", city: "Delhi", starts_at: nextYear, total_seats: 50 };

test("create → read → update → delete an event", async () => {
  const created = await send("POST", "/events", { ...valid, price: 299.5 }, rohan);
  assert.equal(created.status, 201);
  const event = created.body.data;
  assert.equal(event.title, "Test Gig");
  assert.equal(event.price, "299.50"); // DECIMAL comes back as an exact string

  assert.equal((await get(`/events/${event.id}`)).status, 200);

  const patched = await send("PATCH", `/events/${event.id}`, { price: 349 }, rohan);
  assert.equal(patched.body.data.price, "349.00");

  assert.equal((await send("DELETE", `/events/${event.id}`, undefined, rohan)).status, 204);
  assert.equal((await get(`/events/${event.id}`)).status, 404);
});

test("rejects bad input with 400 and a list of problems", async () => {
  const { status, body } = await send("POST", "/events", { title: "", total_seats: -5 }, rohan);
  assert.equal(status, 400);
  assert.equal(body.error.code, "VALIDATION_FAILED");
  assert.deepEqual(body.error.details, [
    { field: "title", message: "must not be empty" },
    { field: "venue", message: "is required" },
    { field: "city", message: "is required" },
    { field: "starts_at", message: "is required" },
    { field: "total_seats", message: "must be a whole number between 1 and 100000" },
  ]);
});

test("bad id and unknown route return clean errors", async () => {
  assert.equal((await get("/events/abc")).status, 400);
  assert.equal((await get("/events/999999")).status, 404);
  assert.equal((await get("/nope")).status, 404);
});

// Each of these used to slip past validation and crash in MySQL with a 500.
test("input MySQL would reject is a 400, never a 500", async () => {
  const realDate = "must be a real date like 2027-01-20 19:00:00";
  const priceRule = "must be a number between 0 and 99999999.99 with at most 2 decimals";
  const cases = [
    [{ starts_at: "Jan 20 2027" }, "starts_at", realDate],
    [{ starts_at: `${new Date().getFullYear() + 1}-02-30 10:00:00` }, "starts_at", realDate],
    [{ starts_at: "2001-01-01 10:00:00" }, "starts_at", "must be in the future"],
    [{ title: "a".repeat(151) }, "title", "must be at most 150 characters"],
    [{ city: "c".repeat(81) }, "city", "must be at most 80 characters"],
    [{ price: 1_000_000_000 }, "price", priceRule],
    [{ price: 9.999 }, "price", priceRule],
    [{ total_seats: 99_999_999_999 }, "total_seats", "must be a whole number between 1 and 100000"],
    [{ description: { a: 1 } }, "description", "must be a string"],
  ];
  for (const [override, field, message] of cases) {
    const { status, body } = await send("POST", "/events", { ...valid, ...override }, rohan);
    assert.equal(status, 400, JSON.stringify(override));
    assert.deepEqual(body.error.details, [{ field, message }]);
  }
});

test("edge values that are valid still go through", async () => {
  const { status, body } = await send("POST", "/events", {
    ...valid, title: "a".repeat(150), starts_at: nextYear.replace(" ", "T").slice(0, 16), price: 0.1, description: null,
  }, rohan);
  assert.equal(status, 201);
  assert.equal(body.data.price, "0.10");
  assert.equal(body.data.starts_at, nextYear);
});

test("framework is not advertised in headers", async () => {
  const { headers } = await get("/events");
  assert.equal(headers.get("x-powered-by"), null);
});
