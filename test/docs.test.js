// Level 14: the API docs exist, and every documented route really exists (docs can't drift silently).
import { test } from "node:test";
import assert from "node:assert/strict";
import { api } from "./helpers.js";
import { openapi } from "../src/docs/openapi.js";

const origin = new URL(api).origin;

test("Swagger UI and the raw spec are served", async () => {
  const page = await fetch(`${origin}/docs/`);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /swagger-ui/);
  assert.equal((await (await fetch(`${origin}/docs.json`)).json()).info.title, "TixCore API");
});

test("every documented method + path is a real route", async () => {
  const missing = [];
  for (const [path, methods] of Object.entries(openapi.paths)) {
    for (const method of Object.keys(methods)) {
      // No token and no body: real routes answer 2xx/400/401 etc., unknown ones answer ROUTE_NOT_FOUND.
      const res = await fetch(origin + path.replace("{id}", "1"), { method: method.toUpperCase() });
      const body = res.headers.get("content-type")?.includes("json") ? await res.json() : {};
      if (body.error?.code === "ROUTE_NOT_FOUND") missing.push(`${method.toUpperCase()} ${path}`);
    }
  }
  assert.deepEqual(missing, []);
});
