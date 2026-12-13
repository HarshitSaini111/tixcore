// The built website is served by the API server, without hiding the API's own 404s.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

// A fake build, so this test doesn't depend on running `npm run build:web` first.
const dist = mkdtempSync(path.join(tmpdir(), "tixcore-web-"));
mkdirSync(path.join(dist, "assets"));
writeFileSync(path.join(dist, "index.html"), "<!doctype html><div id=root></div>");
writeFileSync(path.join(dist, "assets", "app-abc123.js"), "console.log(1)");
process.env.WEB_DIST = dist;
const { api } = await import("./helpers.js"); // imports the app after WEB_DIST is set
const origin = new URL(api).origin;

test("pages of the website get index.html (React Router takes it from there)", async () => {
  for (const page of ["/", "/events/3", "/me", "/bookings/12"]) {
    const res = await fetch(origin + page);
    assert.equal(res.status, 200, page);
    assert.match(await res.text(), /id=root/);
  }
});

test("built assets are served and cached forever", async () => {
  const res = await fetch(`${origin}/assets/app-abc123.js`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get("cache-control"), /immutable/);
});

test("the API still answers JSON, including its 404s", async () => {
  const res = await fetch(`${origin}/api/nope`);
  assert.equal(res.status, 404);
  assert.equal((await res.json()).error.code, "ROUTE_NOT_FOUND");
  assert.equal((await fetch(`${origin}/api/events`)).headers.get("content-type").split(";")[0], "application/json");
});
