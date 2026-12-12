// Level 5: search, filters, sorting, pagination and indexes on GET /api/events.
// Uses its own city ("Testpur") so events created by other test files running in parallel don't interfere.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { send, get, login } from "./helpers.js";
import { pool } from "../src/config/db.js";

const year = new Date().getFullYear() + 2;
const EVENTS = [
  { title: "Flat 100% Off Comedy", starts_at: `${year}-01-05 19:00:00`, price: 100 },
  { title: "Flat 1000 Off Jazz", starts_at: `${year}-01-10 19:00:00`, price: 500 },
  { title: "Morning Yoga", starts_at: `${year}-01-10 07:00:00`, price: 0 },
  { title: "Rock Night", starts_at: `${year}-01-20 21:00:00`, price: 999.5 },
  { title: "Poetry Evening", starts_at: `${year}-02-01 18:00:00`, price: 250 },
];
let rohan;
const ids = [];

before(async () => {
  rohan = await login("rohan@example.com");
  for (const e of EVENTS) {
    const { body } = await send("POST", "/events", { ...e, venue: "Town Hall", city: "Testpur", total_seats: 2 }, rohan);
    ids.push(body.data.id);
  }
});
// No cleanup needed: tixcore_test is rebuilt before every run, and these events are 2 years out,
// after everything the other test files look at.

const titles = (res) => res.body.data.map((e) => e.title);
const list = (qs) => get(`/events?city=testpur&${qs}`); // lower-case on purpose: the match is case-insensitive

test("city filter is case-insensitive and reports a total", async () => {
  const res = await list("");
  assert.equal(res.body.meta.total, 5);
  assert.deepEqual(titles(res), [ // default sort: soonest first
    "Flat 100% Off Comedy", "Morning Yoga", "Flat 1000 Off Jazz", "Rock Night", "Poetry Evening",
  ]);
});

test("pages don't overlap or skip, even with equal dates", async () => {
  const seen = [];
  for (let page = 1; page <= 3; page++) {
    const res = await list(`limit=2&page=${page}`);
    assert.deepEqual(res.body.meta, { page, limit: 2, total: 5, total_pages: 3 });
    seen.push(...titles(res));
  }
  assert.equal(new Set(seen).size, 5);
  assert.deepEqual((await list("limit=2&page=4")).body.data, []); // past the end: empty, not an error
});

test("sort by price, both directions", async () => {
  assert.deepEqual(titles(await list("sort=-price&limit=2")), ["Rock Night", "Flat 1000 Off Jazz"]);
  assert.deepEqual(titles(await list("sort=price&limit=2")), ["Morning Yoga", "Flat 100% Off Comedy"]);
});

test("date range includes the whole 'to' day; price range is inclusive", async () => {
  assert.deepEqual(titles(await list(`from=${year}-01-10&to=${year}-01-10`)), ["Morning Yoga", "Flat 1000 Off Jazz"]);
  assert.deepEqual(titles(await list("min_price=250&max_price=999.50&sort=price")), [
    "Poetry Evening", "Flat 1000 Off Jazz", "Rock Night",
  ]);
});

test("search treats % and _ as plain characters", async () => {
  assert.deepEqual(titles(await list("q=night")), ["Rock Night"]);
  assert.deepEqual(titles(await list("q=hall")), titles(await list(""))); // venue is searched too
  assert.deepEqual(titles(await list(`q=${encodeURIComponent("100%")}`)), ["Flat 100% Off Comedy"]); // not "1000"
  assert.deepEqual(titles(await list("q=_")), []);
});

test("bad query parameters are a 400 with details", async () => {
  const res = await get("/events?limit=500&sort=hack&page=abc&from=2027-02-30&city=a&city=b");
  assert.equal(res.status, 400);
  assert.deepEqual(res.body.error.details.map((d) => d.field), ["city", "from", "sort", "page", "limit"]);
  assert.equal((await get("/events?city=&q=")).status, 200); // empty means "no filter"
});

test("filtering by city uses the index instead of reading every row", async () => {
  const [[plan]] = await pool.query("EXPLAIN SELECT * FROM events WHERE city = 'Testpur' ORDER BY starts_at");
  assert.equal(plan.key, "idx_events_city_starts_at");
  assert.ok(!String(plan.Extra).includes("filesort")); // rows come out of the index already sorted
});
