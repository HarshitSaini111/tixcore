// Level 12: event details and search results are cached in Redis; free seats are always live.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { send, get, login } from "./helpers.js";
import { pool } from "../src/config/db.js";
import { redis } from "../src/config/cache.js";

let rohan, aarav, eventId;
const city = `Cachepur-${randomUUID().slice(0, 8)}`;
before(async () => {
  [rohan, aarav] = await Promise.all(["rohan", "aarav"].map((u) => login(`${u}@example.com`)));
  const { body } = await send("POST", "/events", {
    title: "Cache Show", venue: "Hall", city, total_seats: 10, price: 100,
    starts_at: `${new Date().getFullYear() + 1}-09-01 18:00:00`,
  }, rohan);
  eventId = body.data.id;
});
// Change the row behind the app's back: a cached read still shows the old value.
const sneakyRename = (title) => pool.query("UPDATE events SET title = ? WHERE id = ?", [title, eventId]);

test("event details are served from the cache and cleared when the organizer edits", async () => {
  await get(`/events/${eventId}`);
  assert.ok(await redis.exists(`tixcore_test:event:${eventId}`));
  await sneakyRename("Changed In DB Only");
  assert.equal((await get(`/events/${eventId}`)).body.data.title, "Cache Show"); // proof it came from Redis

  await send("PATCH", `/events/${eventId}`, { title: "Renamed Show" }, rohan);
  assert.equal((await get(`/events/${eventId}`)).body.data.title, "Renamed Show");
});

test("search results are cached and refreshed by any event change", async (t) => {
  const titles = async () => (await get(`/events?city=${city}`)).body.data.map((e) => e.title);
  // Other test files create events in parallel, which (correctly) clears all cached searches.
  // So: two searches in a row; if nothing changed in between, the second must not touch MySQL.
  const query = pool.query.bind(pool);
  let searches = 0;
  t.mock.method(pool, "query", (sql, ...rest) => {
    if (String(sql).includes("COUNT(*) AS total FROM events")) searches++;
    return query(sql, ...rest);
  });
  const gen = () => redis.get("tixcore_test:events:generation");
  for (let attempt = 1; ; attempt++) {
    const before = await gen();
    await titles();
    searches = 0;
    assert.deepEqual(await titles(), ["Renamed Show"]);
    if (before === (await gen())) break;
    assert.ok(attempt < 10, "the generation never stayed still");
  }
  assert.equal(searches, 0); // answered from Redis
  t.mock.restoreAll();
  await sneakyRename("Hidden Rename");

  await send("POST", "/events", {
    title: "Second Show", venue: "Hall", city, total_seats: 5,
    starts_at: `${new Date().getFullYear() + 1}-09-02 18:00:00`,
  }, rohan);
  assert.deepEqual(await titles(), ["Hidden Rename", "Second Show"]); // a new event clears all searches
});

test("free seats are always live, even when the event is cached", async () => {
  const free = async () => [
    (await get(`/events/${eventId}`)).body.data.available_seats,
    (await get(`/events?city=${city}`)).body.data[0].available_seats,
  ];
  assert.deepEqual(await free(), [10, 10]);
  const { body } = await send("POST", `/events/${eventId}/bookings`, { seat_numbers: [1, 2] }, aarav, { "Idempotency-Key": randomUUID() });
  assert.deepEqual(await free(), [8, 8]);
  // The hold runs out on its own: no code runs, nothing is invalidated, the seats are free anyway.
  await pool.query("UPDATE bookings SET hold_expires_at = NOW() - INTERVAL 1 SECOND WHERE id = ?", [body.data.id]);
  assert.deepEqual(await free(), [10, 10]);
});

test("when Redis fails, the API still answers from MySQL", async (t) => {
  const down = async () => { throw new Error("Redis down"); };
  t.mock.method(redis, "get", down);
  t.mock.method(redis, "set", down);
  t.mock.method(redis, "incr", down);
  t.mock.method(redis, "del", down);

  const one = await get(`/events/${eventId}`);
  assert.equal(one.status, 200);
  assert.equal(one.body.data.title, "Hidden Rename"); // straight from MySQL
  assert.equal((await get(`/events?city=${city}`)).status, 200);
  assert.equal((await send("PATCH", `/events/${eventId}`, { venue: "New Hall" }, rohan)).status, 200);
});
