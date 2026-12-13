// Level 3: signup, login, JWT checks, roles and ownership.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import { send, get, login } from "./helpers.js";
import { pool } from "../src/config/db.js";

const SECRET = process.env.JWT_SECRET;
const starts_at = `${new Date().getFullYear() + 1}-06-01 18:00:00`;
const newEvent = { title: "Auth Test Gig", venue: "Hall", city: "Delhi", starts_at, total_seats: 3 };

let aarav; // attendee
before(async () => {
  aarav = await login("aarav@example.com");
});

test("signup returns a user and a working token, never the password", async () => {
  const { status, body } = await send("POST", "/auth/signup", {
    name: "Neha Gupta", email: "  Neha@Example.com ", password: "correct horse battery",
  });
  assert.equal(status, 201);
  assert.equal(body.data.user.email, "neha@example.com"); // trimmed and lower-cased
  assert.equal(body.data.user.role, "attendee"); // default role
  assert.equal(body.data.user.password_hash, undefined);

  const me = await get("/me", body.data.token);
  assert.equal(me.status, 200);
  assert.equal(me.body.data.name, "Neha Gupta");

  // Stored as a bcrypt hash, not the password itself
  const [[row]] = await pool.query("SELECT password_hash FROM users WHERE email = ?", ["neha@example.com"]);
  assert.match(row.password_hash, /^\$2b\$10\$.{53}$/);

  // The token only carries the user id and a version number: a JWT can be decoded by anyone
  const payload = jwt.decode(body.data.token);
  assert.deepEqual(Object.keys(payload).sort(), ["exp", "iat", "sub", "ver"]); // ver = session version (password reset bumps it)
});

test("the same email can't sign up twice, whatever its case", async () => {
  const { status, body } = await send("POST", "/auth/signup", {
    name: "Copy", email: "AARAV@example.com", password: "password123",
  });
  assert.equal(status, 409);
  assert.equal(body.error.message, "An account with this email already exists");
});

test("signup validates every field", async () => {
  const { status, body } = await send("POST", "/auth/signup", {
    name: "", email: "not-an-email", password: "short", role: "admin",
  });
  assert.equal(status, 400);
  assert.deepEqual(body.error.details, [
    { field: "name", message: "must not be empty" },
    { field: "email", message: "must be a valid email address" },
    { field: "password", message: "must be 8 to 72 characters" },
    { field: "role", message: "must be one of: attendee, organizer" },
  ]);
  // 73 bytes: bcrypt would silently ignore the end, so it is refused
  const long = await send("POST", "/auth/signup", { name: "L", email: "l@example.com", password: "a".repeat(73) });
  assert.equal(long.status, 400);
});

test("wrong password and unknown email get the same 401", async () => {
  const wrong = await send("POST", "/auth/login", { email: "aarav@example.com", password: "wrong-password" });
  const unknown = await send("POST", "/auth/login", { email: "nobody@example.com", password: "password123" });
  assert.equal(wrong.status, 401);
  assert.equal(unknown.status, 401);
  assert.deepEqual(wrong.body, unknown.body);
  assert.equal((await send("POST", "/auth/login", {})).status, 400);
});

test("protected routes reject missing, forged, tampered and expired tokens", async () => {
  const bad = {
    missing: undefined,
    garbage: "not.a.token",
    otherSecret: jwt.sign({}, "x".repeat(40), { subject: "1", expiresIn: "1h" }),
    algNone: jwt.sign({}, null, { subject: "1", algorithm: "none" }),
    expired: jwt.sign({}, SECRET, { subject: "1", expiresIn: -10 }),
    deletedUser: jwt.sign({}, SECRET, { subject: "999999", expiresIn: "1h" }),
  };
  for (const [name, token] of Object.entries(bad)) {
    const { status } = await get("/me", token);
    assert.equal(status, 401, name);
  }
});

test("only organizers can create events, and only their own can be changed", async () => {
  assert.equal((await send("POST", "/events", newEvent)).status, 401); // not logged in
  const attendee = await send("POST", "/events", newEvent, aarav);
  assert.equal(attendee.status, 403);
  assert.equal(attendee.body.error.message, "Only organizers can do this");

  // A second organizer can create events, but can't touch Rohan's event 1
  const other = await send("POST", "/auth/signup", {
    name: "Other Org", email: "other@example.com", password: "password123", role: "organizer",
  });
  const token = other.body.data.token;
  const created = await send("POST", "/events", { ...newEvent, organizer_id: 3 }, token);
  assert.equal(created.status, 201);
  assert.equal(created.body.data.organizer_id, other.body.data.user.id); // body's organizer_id is ignored

  assert.equal((await send("PATCH", "/events/1", { price: 1 }, token)).status, 403);
  assert.equal((await send("DELETE", "/events/1", undefined, token)).status, 403);
  assert.equal((await send("PATCH", "/events/999999", { price: 1 }, token)).status, 404);
  assert.equal((await send("DELETE", `/events/${created.body.data.id}`, undefined, token)).status, 204);
});

test("my bookings need a login", async () => {
  assert.equal((await get("/me/bookings")).status, 401);
  assert.equal((await get("/users/2/bookings")).status, 404); // the old URL that exposed anyone's bookings is gone
});
