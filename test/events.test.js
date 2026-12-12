// Level 1 tests: full CRUD against a real MySQL database (tixcore_test, reset before every run).
// Run with: npm test   (MySQL must be up: npm run db)
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { app } from "../src/app.js";
import { pool } from "../src/config/db.js";

const server = app.listen(0);
const base = `http://localhost:${server.address().port}/api/events`;
// A date always one year ahead, so the tests don't start failing once 2027 has passed.
const nextYear = `${new Date().getFullYear() + 1}-03-01 18:00:00`;
const valid = { title: "Test Gig", venue: "Hall A", city: "Delhi", starts_at: nextYear, total_seats: 50 };
const json = (method, body) => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

after(async () => {
  server.close();
  await pool.end();
});

test("create → read → update → delete an event", async () => {
  const created = await fetch(base, json("POST", {
    ...valid, price: 299.5,
  }));
  assert.equal(created.status, 201);
  const { data: event } = await created.json();
  assert.equal(event.title, "Test Gig");
  assert.equal(event.price, "299.50"); // DECIMAL comes back as an exact string

  const fetched = await fetch(`${base}/${event.id}`);
  assert.equal(fetched.status, 200);

  const patched = await fetch(`${base}/${event.id}`, json("PATCH", { price: 349 }));
  assert.equal((await patched.json()).data.price, "349.00");

  const deleted = await fetch(`${base}/${event.id}`, { method: "DELETE" });
  assert.equal(deleted.status, 204);
  assert.equal((await fetch(`${base}/${event.id}`)).status, 404);
});

test("rejects bad input with 400 and a list of problems", async () => {
  const res = await fetch(base, json("POST", { title: "", total_seats: -5 }));
  // (total_seats is also fixed after creation; see level2.test.js)
  assert.equal(res.status, 400);
  const { error } = await res.json();
  assert.ok(error.details.includes("venue is required"));
  assert.ok(error.details.includes("total_seats must be a whole number between 1 and 100000"));
});

test("bad id and unknown route return clean errors", async () => {
  assert.equal((await fetch(`${base}/abc`)).status, 400);
  assert.equal((await fetch(`${base}/999999`)).status, 404);
  assert.equal((await fetch(`${base.replace("/events", "/nope")}`)).status, 404);
});

// Each of these used to slip past validation and crash in MySQL with a 500.
test("input MySQL would reject is a 400, never a 500", async () => {
  const cases = [
    [{ starts_at: "Jan 20 2027" }, "starts_at must be a real date like 2027-01-20 19:00:00"],
    [{ starts_at: `${new Date().getFullYear() + 1}-02-30 10:00:00` }, "starts_at must be a real date like 2027-01-20 19:00:00"],
    [{ starts_at: "2001-01-01 10:00:00" }, "starts_at must be in the future"],
    [{ title: "a".repeat(151) }, "title must be at most 150 characters"],
    [{ city: "c".repeat(81) }, "city must be at most 80 characters"],
    [{ price: 1_000_000_000 }, "price must be a number between 0 and 99999999.99 with at most 2 decimals"],
    [{ price: 9.999 }, "price must be a number between 0 and 99999999.99 with at most 2 decimals"],
    [{ total_seats: 99_999_999_999 }, "total_seats must be a whole number between 1 and 100000"],
    [{ description: { a: 1 } }, "description must be a string or null"],
  ];
  for (const [override, message] of cases) {
    const res = await fetch(base, json("POST", { ...valid, ...override }));
    assert.equal(res.status, 400, JSON.stringify(override));
    assert.deepEqual((await res.json()).error.details, [message]);
  }
});

test("edge values that are valid still go through", async () => {
  const res = await fetch(base, json("POST", {
    ...valid, title: "a".repeat(150), starts_at: nextYear.replace(" ", "T").slice(0, 16), price: 0.1, description: null,
  }));
  assert.equal(res.status, 201);
  const { data } = await res.json();
  assert.equal(data.price, "0.10");
  assert.equal(data.starts_at, nextYear);
});

test("framework is not advertised in headers", async () => {
  const res = await fetch(base);
  assert.equal(res.headers.get("x-powered-by"), null);
});
