// Shared by the test files: start the app on a free port and log in as the seeded demo users.
import { after } from "node:test";
import { app } from "../src/app.js";
import { pool } from "../src/config/db.js";
import { redis } from "../src/config/cache.js";

const server = app.listen(0);
export const api = `http://localhost:${server.address().port}/api`;

after(async () => {
  server.close();
  await pool.end();
  if (redis.isOpen) await redis.close(); else redis.destroy();
});

// send("POST", "/events", body, token, extraHeaders) → { status, headers, body }
export async function send(method, path, body, token, extraHeaders = {}) {
  const headers = { "Content-Type": "application/json", ...extraHeaders };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(api + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  return { status: res.status, headers: res.headers, body: text ? JSON.parse(text) : null };
}
export const get = (path, token) => send("GET", path, undefined, token);

// Seeded accounts from db/schema.sql (password: password123)
export async function login(email) {
  const { body } = await send("POST", "/auth/login", { email, password: "password123" });
  return body.data.token;
}
