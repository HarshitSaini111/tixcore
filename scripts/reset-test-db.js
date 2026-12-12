// Wipes the test database and rebuilds it from db/schema.sql, so every `npm test` starts clean.
import { readFile } from "node:fs/promises";
import mysql from "mysql2/promise";
import { createClient } from "redis";

const name = process.env.DB_NAME;
// Guard: this drops a whole database, so it must never point at the dev one.
if (!name?.endsWith("_test")) {
  console.error(`Refusing to reset "${name}": the test database name must end with _test`);
  process.exit(1);
}

const conn = await mysql.createConnection({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  allowPublicKeyRetrieval: ["127.0.0.1", "localhost"].includes(process.env.DB_HOST),
  multipleStatements: true, // only here, to run the schema file in one go; never on the app's pool
});
const schema = await readFile(new URL("../db/schema.sql", import.meta.url), "utf8");
await conn.query(`DROP DATABASE IF EXISTS \`${name}\`; CREATE DATABASE \`${name}\`; USE \`${name}\`; ${schema}`);
await conn.end();

// The cache must be wiped too: new rows reuse old ids, and an old cached "event 5" would be wrong.
// Only this database's keys (see the prefix in src/config/cache.js); dev entries are left alone.
const redis = createClient({ url: process.env.REDIS_URL, socket: { connectTimeout: 1000, reconnectStrategy: false } });
try {
  await redis.connect();
  for await (const keys of redis.scanIterator({ MATCH: `${name}:*`, COUNT: 500 })) if (keys.length) await redis.del(keys);
  await redis.close();
} catch (err) {
  console.warn("Redis not reachable, cache not cleared:", err.message);
}
