// Wipes the test database and rebuilds it from db/schema.sql, so every `npm test` starts clean.
import { readFile } from "node:fs/promises";
import mysql from "mysql2/promise";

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
