// Forgot / reset password: one-time 30-minute links, no account discovery, old sessions logged out.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID, createHash } from "node:crypto";
import { send, get } from "./helpers.js";
import { pool } from "../src/config/db.js";
import { requestReset } from "../src/models/password-reset.model.js";

// A fresh account per test (the 1-a-minute limit is per account).
async function account() {
  const email = `reset-${randomUUID()}@example.com`;
  const { body } = await send("POST", "/auth/signup", { name: "Reset Me", email, password: "old-password" });
  return { email, token: body.data.token };
}
// Ask for a link, catching the email instead of sending it.
async function link(email) {
  const sent = [];
  await requestReset(email, { send: async (m) => sent.push(m) });
  return { sent, token: sent[0] && new URL(sent[0].text.match(/http\S+/)[0]).hash.slice("#token=".length) };
}
const reset = (token, password = "new-password") => send("POST", "/auth/reset-password", { token, password });
const login = (email, password) => send("POST", "/auth/login", { email, password });

test("same answer whether or not the account exists", async () => {
  const { email } = await account();
  const real = await send("POST", "/auth/forgot-password", { email });
  const fake = await send("POST", "/auth/forgot-password", { email: `nobody-${randomUUID()}@example.com` });
  assert.equal(real.status, 200);
  assert.deepEqual(real.body, fake.body);
});

test("the emailed link resets the password once; old password and old sessions stop working", async () => {
  const { email, token: session } = await account();
  const { sent, token } = await link(email);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, email);
  assert.match(sent[0].text, /^http:\/\/localhost:\d+\/reset-password#token=[A-Za-z0-9_-]{43}$/m);
  // Only the hash is stored: the token itself isn't anywhere in the database.
  const sha = createHash("sha256").update(token).digest("hex");
  const [[{ hashed, plain }]] = await pool.query(
    "SELECT SUM(token_hash = ?) AS hashed, SUM(token_hash = ?) AS plain FROM password_resets", [sha, token]
  );
  assert.deepEqual([Number(hashed), Number(plain)], [1, 0]);

  assert.equal((await reset(token)).status, 200);
  assert.equal((await login(email, "old-password")).status, 401);
  assert.equal((await login(email, "new-password")).status, 200);
  assert.equal((await get("/me", session)).status, 401); // logged out everywhere
  assert.equal((await reset(token, "another-one")).body.error.code, "INVALID_RESET_TOKEN"); // used up
});

test("expired, made-up and weak-password resets are refused", async () => {
  const { email } = await account();
  const { token } = await link(email);
  assert.equal((await reset(token, "short")).status, 400); // password rules apply here too
  assert.equal((await reset("x".repeat(43))).body.error.code, "INVALID_RESET_TOKEN");
  await pool.query("UPDATE password_resets SET expires_at = NOW() - INTERVAL 1 SECOND WHERE used_at IS NULL AND user_id = (SELECT id FROM users WHERE email = ?)", [email]);
  assert.equal((await reset(token)).body.error.code, "INVALID_RESET_TOKEN");
});

test("one email a minute per account, so nobody can flood an inbox", async () => {
  const { email } = await account();
  assert.equal((await link(email)).sent.length, 1);
  assert.equal((await link(email)).sent.length, 0);
});

test("the same link used twice at once: only one reset wins", async () => {
  const { email } = await account();
  const { token } = await link(email);
  const results = await Promise.all([reset(token, "first-password"), reset(token, "second-password")]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 400]);
});
