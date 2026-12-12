import { createHash } from "node:crypto";
import { createClient } from "redis";

// Redis is only a speed-up. MySQL stays the source of truth: when Redis is down or slow,
// every helper below quietly falls back to the database and the API keeps working.

// Keys start with the database name, so the dev and test databases never read each other's cache.
const PREFIX = `${process.env.DB_NAME}:`;

export const redis = createClient({
  url: process.env.REDIS_URL,
  disableOfflineQueue: true, // while disconnected, fail at once instead of queueing (which would hang requests)
  socket: { connectTimeout: 1000, reconnectStrategy: (retries) => Math.min(retries * 500, 5000) },
});
let warned = false;
redis.on("error", (err) => {
  if (!warned) console.warn("[cache] Redis unavailable, reading from MySQL:", err.message);
  warned = true;
});
redis.on("ready", () => (warned = false));
redis.connect().catch(() => {}); // keeps retrying in the background

// Runs a Redis command; on any problem returns `fallback` instead of failing the request.
async function safe(command, fallback) {
  if (!redis.isReady) return fallback;
  try {
    return await command();
  } catch {
    return fallback;
  }
}

// Cache-aside: return the cached value, or load it from MySQL, store it for `ttlSeconds`, return it.
// The TTL is a safety net: even if an invalidation is ever missed, stale data lives at most that long.
export async function remember(key, ttlSeconds, load) {
  const hit = await safe(() => redis.get(PREFIX + key), null);
  if (hit !== null) return JSON.parse(hit);
  const value = await load();
  if (value != null) await safe(() => redis.set(PREFIX + key, JSON.stringify(value), { EX: ttlSeconds }), null);
  return value;
}

export const forget = (key) => safe(() => redis.del(PREFIX + key), null);

// A counter that is part of a group of keys: bumping it makes every key of the old number
// unreachable at once (they expire by themselves), instead of finding and deleting each one.
export const generation = (name) => safe(async () => Number(await redis.get(PREFIX + name)), null);
export const bump = (name) => safe(() => redis.incr(PREFIX + name), null);

// Short, fixed-size key from any object (e.g. search filters); user text never becomes the key itself.
export const hashKey = (value) => createHash("sha256").update(JSON.stringify(value)).digest("hex").slice(0, 32);
