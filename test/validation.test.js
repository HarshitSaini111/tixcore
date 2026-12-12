// Level 4: the shared validation layer and the single error shape.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { api, send, get, login } from "./helpers.js";

let rohan, aarav;
before(async () => {
  [rohan, aarav] = await Promise.all([login("rohan@example.com"), login("aarav@example.com")]);
});
const starts_at = `${new Date().getFullYear() + 1}-07-01 18:00:00`;

test("every error has the same shape: code + message (+ details)", async () => {
  const raw = (init) => fetch(`${api}/events`, { method: "POST", headers: { "Content-Type": "application/json" }, ...init });
  const cases = [
    [await get("/events/999999"), 404, "NOT_FOUND"],
    [await get("/events/abc"), 400, "INVALID_ID"],
    [await get("/nope"), 404, "ROUTE_NOT_FOUND"],
    [await get("/me"), 401, "UNAUTHORIZED"],
    [await send("POST", "/events", {}, aarav), 403, "FORBIDDEN"],
    [await send("DELETE", "/events/1", undefined, rohan), 409, "CONFLICT"],
    [await send("POST", "/events", [1, 2], rohan), 400, "INVALID_BODY"],
    [await send("POST", "/events", {}, rohan), 400, "VALIDATION_FAILED"],
  ];
  for (const [res, status, code] of cases) {
    assert.equal(res.status, status, code);
    assert.equal(res.body.error.code, code);
    assert.equal(typeof res.body.error.message, "string");
  }

  // Errors from express.json() itself, before any of our code runs
  const auth = { Authorization: `Bearer ${rohan}`, "Content-Type": "application/json" };
  const badJson = await raw({ headers: auth, body: "{oops" });
  assert.equal(badJson.status, 400);
  assert.equal((await badJson.json()).error.code, "INVALID_JSON");
  const huge = await raw({ headers: auth, body: JSON.stringify({ description: "x".repeat(200_000) }) });
  assert.equal(huge.status, 413);
  assert.equal((await huge.json()).error.code, "PAYLOAD_TOO_LARGE");
});

test("unknown fields are dropped, never written to the database", async () => {
  // Own event, not a seeded one: test files run in parallel and others read the seeded events.
  const { body: created } = await send("POST", "/events", {
    title: "Drop Test", venue: "Hall", city: "Delhi", starts_at, total_seats: 2,
  }, rohan);
  const id = created.data.id;
  const { body } = await send("PATCH", `/events/${id}`, {
    title: "Renamed", id: 999, organizer_id: 1, created_at: "2000-01-01 00:00:00",
  }, rohan);
  assert.equal(body.data.id, id);
  assert.equal(body.data.organizer_id, 3);
  assert.notEqual(body.data.created_at, "2000-01-01 00:00:00");
  assert.equal(body.data.title, "Renamed");
  await send("DELETE", `/events/${id}`, undefined, rohan);
});

test("strings are trimmed; whitespace-only counts as empty", async () => {
  const ok = await send("POST", "/events", {
    title: "  Padded Title  ", venue: " Hall ", city: "Delhi", starts_at, total_seats: 2,
  }, rohan);
  assert.equal(ok.status, 201);
  assert.equal(ok.body.data.title, "Padded Title");
  assert.equal(ok.body.data.venue, "Hall");

  const blank = await send("PATCH", `/events/${ok.body.data.id}`, { city: "   " }, rohan);
  assert.deepEqual(blank.body.error.details, [{ field: "city", message: "must not be empty" }]);
  await send("DELETE", `/events/${ok.body.data.id}`, undefined, rohan);
});

test("passwords are never trimmed", async () => {
  const password = "  spaced pass  ";
  await send("POST", "/auth/signup", { name: "Space", email: "space@example.com", password });
  const exact = await send("POST", "/auth/login", { email: "space@example.com", password });
  const trimmed = await send("POST", "/auth/login", { email: "space@example.com", password: password.trim() });
  assert.equal(exact.status, 200);
  assert.equal(trimmed.status, 401);
});
