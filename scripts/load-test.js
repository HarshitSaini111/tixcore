// Level 13: load test. Run with `npm run loadtest` (needs `npm run db` first).
// Fills the TEST database with realistic volume, starts its own server on port 4100 with that
// database, hammers it with autocannon, then checks that no seat was ever sold twice.
// The dev database and the server on port 4000 are never touched.
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import autocannon from "autocannon";
import mysql from "mysql2/promise";
import jwt from "jsonwebtoken";

const DB = "tixcore_test";
const PORT = 4100;
const BASE = `http://127.0.0.1:${PORT}`;
const EVENTS = 50_000, USERS = 2_000, SEATS = 5_000, BIG = 100_000;
const DURATION = Number(process.env.LOAD_SECONDS) || 10;

const run = (cmd, args, env) =>
  new Promise((ok, fail) =>
    spawn(cmd, args, { stdio: "inherit", env: { ...process.env, ...env } }).on("exit", (c) => (c ? fail(new Error(`${cmd} failed`)) : ok()))
  );

// ---------- 1. Fresh test database with lots of data ----------
console.log(`Seeding ${EVENTS} events, ${USERS} users, events with ${SEATS} and ${BIG} seats…`);
await run("npm", ["run", "pretest", "--silent"]);
const db = await mysql.createConnection({
  host: process.env.DB_HOST, port: Number(process.env.DB_PORT), user: process.env.DB_USER,
  password: process.env.DB_PASSWORD, database: DB, allowPublicKeyRetrieval: true,
});
await db.query("SET SESSION cte_max_recursion_depth = 1000000");
await db.query(`INSERT INTO events (organizer_id, title, venue, city, starts_at, total_seats, price)
  WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ?)
  SELECT 3, CONCAT('Load Show ', i), CONCAT('Venue ', i % 500), ELT(1 + i % 5, 'Delhi','Mumbai','Pune','Jaipur','Goa'),
         '2030-01-01 10:00:00' + INTERVAL i MINUTE, 10, 100 + i % 900 FROM n`, [EVENTS]);
const [ev] = await db.query(`INSERT INTO events (organizer_id, title, venue, city, starts_at, total_seats, price)
  VALUES (3, 'Big Concert', 'Stadium', 'Delhi', '2030-06-01 19:00:00', ?, 999)`, [SEATS]);
const bigEvent = ev.insertId;
const [st] = await db.query(`INSERT INTO events (organizer_id, title, venue, city, starts_at, total_seats, price)
  VALUES (3, 'Huge Stadium', 'Stadium', 'Mumbai', '2030-07-01 19:00:00', ?, 499)`, [BIG]);
const stadium = st.insertId;
for (const [id, n] of [[bigEvent, SEATS], [stadium, BIG]]) {
  await db.query(`INSERT INTO seats (event_id, seat_number)
    WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ?) SELECT ?, i FROM n`, [n, id]);
}
// Users get a password hash nobody can log in with; the test signs their tokens directly.
const [u] = await db.query(`INSERT INTO users (name, email, password_hash)
  WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ?)
  SELECT CONCAT('Load ', i), CONCAT('load', i, '@example.com'), 'x' FROM n`, [USERS]);
const tokens = Array.from({ length: USERS }, (_, i) =>
  jwt.sign({}, process.env.JWT_SECRET, { subject: String(u.insertId + i), expiresIn: "1h", algorithm: "HS256" })
);

// ---------- 2. Our own server on the test database ----------
async function startServer(env = {}) {
  const server = spawn("node", ["--env-file=.env", "src/server.js"], {
    env: { ...process.env, DB_NAME: DB, PORT: String(PORT), API_RATE_LIMIT: "100000000", ...env },
    stdio: ["ignore", "ignore", "inherit"],
  });
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(`${BASE}/health`)).ok) return server; } catch {}
    await sleep(200);
  }
  throw new Error("server didn't start");
}
const stop = (server) => new Promise((ok) => { server.on("exit", ok); server.kill(); });

// ---------- 3. Scenarios ----------
const rand = (n) => 1 + Math.floor(Math.random() * n);
const results = [];
async function scenario(name, opts) {
  const r = await autocannon({ url: BASE, duration: DURATION, connections: 50, ...opts });
  const codes = Object.fromEntries(Object.entries(r.statusCodeStats).map(([c, { count }]) => [c, count]));
  results.push({ scenario: name, "req/s": Math.round(r.requests.average), "p50 ms": r.latency.p50, "p99 ms": r.latency.p99, errors: r.errors + r.timeouts, statuses: JSON.stringify(codes) });
  console.log(`  done: ${name}`);
}

const search = { path: "/api/events?city=Delhi&q=Venue%2042&sort=-price" };
const detail = { setupRequest: (req) => ({ ...req, path: `/api/events/${rand(EVENTS)}` }) };
const asUser = () => ({ "content-type": "application/json", authorization: `Bearer ${tokens[rand(USERS) - 1]}`, "idempotency-key": randomUUID() });
// Everyone wants the same 5,000 seats: most requests must be refused (409), none double-sold.
const bookings = {
  method: "POST",
  setupRequest: (req) => ({
    ...req,
    path: `/api/events/${bigEvent}/bookings`,
    headers: asUser(),
    body: JSON.stringify({ seat_numbers: [rand(SEATS), rand(SEATS)].filter((v, i, a) => a.indexOf(v) === i) }),
  }),
};
// Every request takes the next free seat: measures how many bookings per second get written.
let nextSeat = 0;
const freeSeats = {
  method: "POST",
  setupRequest: (req) => ({
    ...req,
    path: `/api/events/${stadium}/bookings`,
    headers: asUser(),
    body: JSON.stringify({ seat_numbers: [++nextSeat] }),
  }),
};

let server = await startServer();
console.log(`Running each scenario for ${DURATION}s with 50 connections…`);
await scenario("search (cached)", { requests: [search] });
await scenario("event detail (cached)", { requests: [detail] });
await scenario("book seats (contended)", { requests: [bookings] });
await scenario("book seats (no conflicts)", { requests: [freeSeats] });
await stop(server);

server = await startServer({ REDIS_URL: "redis://127.0.0.1:1" }); // nothing listens there: no cache
await scenario("search (no cache)", { requests: [search] });
await scenario("event detail (no cache)", { requests: [detail] });
await stop(server);

console.table(results);

// ---------- 4. Correctness after the storm ----------
const [[{ doubles }]] = await db.query(
  `SELECT COUNT(*) AS doubles FROM (
     SELECT bs.seat_id FROM booking_seats bs JOIN bookings b ON b.id = bs.booking_id
     WHERE b.status = 'confirmed' OR (b.status = 'pending' AND b.hold_expires_at > NOW())
     GROUP BY bs.seat_id HAVING COUNT(*) > 1) d`
);
const [[{ made }]] = await db.query("SELECT COUNT(*) AS made FROM bookings");
console.log(`Bookings created: ${made}. Seats held by more than one booking: ${doubles}.`);
await db.end();
await run("npm", ["run", "pretest", "--silent"]); // leave the test database clean
if (doubles > 0) process.exit(1);
