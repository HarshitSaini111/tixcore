// Level 6: poster upload. Files land in .test-uploads/ (see the test script in package.json).
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import path from "node:path";
import { api, send, get, login } from "./helpers.js";

// A real 1×1 PNG, small enough to write out by hand.
const PNG = Buffer.from(
  "89504e470d0a1a0a0000000d4948445200000001000000010806000000" +
    "1f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082",
  "hex"
);
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(100)]);

let rohan, aarav, eventId;
before(async () => {
  [rohan, aarav] = await Promise.all([login("rohan@example.com"), login("aarav@example.com")]);
  const { body } = await send("POST", "/events", {
    title: "Poster Test", venue: "Hall", city: "Delhi", starts_at: `${new Date().getFullYear() + 1}-08-01 18:00:00`, total_seats: 2,
  }, rohan);
  eventId = body.data.id;
});

// Sends a multipart form like a browser would. name/type are what the client *claims*.
async function upload(id, bytes, { token = rohan, field = "poster", name = "poster.png", type = "image/png" } = {}) {
  const form = new FormData();
  form.append(field, new Blob([bytes], { type }), name);
  const res = await fetch(`${api}/events/${id}/poster`, {
    method: "PUT", headers: token ? { Authorization: `Bearer ${token}` } : {}, body: form,
  });
  return { status: res.status, body: await res.json() };
}
const fileOf = (url) => path.join(".test-uploads", "posters", path.basename(url));

test("upload a PNG: stored under a random name and served back", async () => {
  const { status, body } = await upload(eventId, PNG, { name: "../../evil.png" });
  assert.equal(status, 200);
  const url = body.data.poster_url;
  assert.match(url, /^\/uploads\/posters\/[0-9a-f-]{36}\.png$/); // the client's filename is ignored
  assert.ok(existsSync(fileOf(url)));

  const res = await fetch(api.replace("/api", "") + url);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("content-type"), "image/png");
  assert.equal(res.headers.get("x-content-type-options"), "nosniff");
  assert.deepEqual(Buffer.from(await res.arrayBuffer()), PNG);
});

test("type comes from the file's bytes, not its name or Content-Type", async () => {
  const fake = await upload(eventId, Buffer.from("<script>alert(1)</script>".padEnd(64)), { name: "x.png", type: "image/png" });
  assert.equal(fake.status, 400);
  assert.equal(fake.body.error.code, "INVALID_UPLOAD");

  const svg = await upload(eventId, Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>'), { name: "x.svg", type: "image/svg+xml" });
  assert.equal(svg.status, 400); // SVG can carry JavaScript, so it's not accepted

  // A real JPEG sent with a lying name and type is stored as .jpg
  const jpeg = await upload(eventId, JPEG, { name: "photo.gif", type: "image/gif" });
  assert.equal(jpeg.status, 200);
  assert.match(jpeg.body.data.poster_url, /\.jpg$/);
});

test("size, field and missing-file limits", async () => {
  const big = Buffer.concat([PNG, Buffer.alloc(2 * 1024 * 1024)]);
  const tooBig = await upload(eventId, big);
  assert.equal(tooBig.status, 413);
  assert.equal(tooBig.body.error.code, "PAYLOAD_TOO_LARGE");

  assert.equal((await upload(eventId, PNG, { field: "image" })).status, 400); // wrong field name
  const json = await send("PUT", `/events/${eventId}/poster`, { poster: "x" }, rohan); // not multipart
  assert.equal(json.status, 400);
  assert.equal(json.body.error.code, "INVALID_UPLOAD");
});

test("only the event's organizer can upload", async () => {
  assert.equal((await upload(eventId, PNG, { token: null })).status, 401);
  assert.equal((await upload(eventId, PNG, { token: aarav })).status, 403);
  assert.equal((await upload(1, PNG)).status, 200); // Rohan owns event 1 too
  assert.equal((await upload(999999, PNG)).status, 404);
});

test("replacing a poster deletes the old file; deleting the event deletes the poster", async () => {
  const first = (await upload(eventId, PNG)).body.data.poster_url;
  const second = (await upload(eventId, PNG)).body.data.poster_url;
  assert.notEqual(first, second);
  assert.ok(!existsSync(fileOf(first)));
  assert.ok(existsSync(fileOf(second)));
  assert.equal((await get(`/events/${eventId}`)).body.data.poster_url, second);

  assert.equal((await send("DELETE", `/events/${eventId}`, undefined, rohan)).status, 204);
  assert.ok(!existsSync(fileOf(second)));
});

test("poster_url can't be set through PATCH", async () => {
  const { body } = await send("PATCH", "/events/2", { poster_url: "https://evil.example/x.png" }, rohan);
  assert.equal(body.data.poster_url, null);
});
