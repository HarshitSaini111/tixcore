// QR tickets: confirmed bookings get a signed code; the organizer scans it once at the door.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { send, get, login } from "./helpers.js";

let rohan, aarav, priya, eventId, otherEventId;
const newEvent = async (title) =>
  (await send("POST", "/events", {
    title, venue: "Hall", city: "Doorpur", total_seats: 20, price: 0,
    starts_at: `${new Date().getFullYear() + 1}-08-01 18:00:00`,
  }, rohan)).body.data.id;

before(async () => {
  [rohan, aarav, priya] = await Promise.all(["rohan", "aarav", "priya"].map((u) => login(`${u}@example.com`)));
  [eventId, otherEventId] = await Promise.all([newEvent("Door Test"), newEvent("Other Door")]);
});

let nextSeat = 1;
async function ticket(token = aarav, event = eventId) {
  const { body } = await send("POST", `/events/${event}/bookings`, { seat_numbers: [nextSeat++] }, token, { "Idempotency-Key": randomUUID() });
  return (await send("POST", `/bookings/${body.data.id}/confirm`, undefined, token)).body.data;
}
const scan = (code, token = rohan, event = eventId) => send("POST", `/events/${event}/check-in`, { code }, token);

test("only confirmed bookings get a ticket code", async () => {
  const { body } = await send("POST", `/events/${eventId}/bookings`, { seat_numbers: [nextSeat++] }, aarav, { "Idempotency-Key": randomUUID() });
  assert.equal(body.data.ticket_code, null); // a hold isn't a ticket
  const t = await ticket();
  assert.match(t.ticket_code, /^TIX-\d+-[a-f0-9]{24}$/);
});

test("a ticket checks in once; the second scan is refused", async () => {
  const t = await ticket();
  const first = await scan(t.ticket_code);
  assert.equal(first.status, 200);
  assert.equal(first.body.data.name, "Aarav Mehta");
  assert.deepEqual(first.body.data.seat_numbers, t.seat_numbers);

  const again = await scan(t.ticket_code);
  assert.equal(again.status, 409);
  assert.equal(again.body.error.code, "ALREADY_CHECKED_IN");
  // ...and a used ticket can't be cancelled for a refund afterwards.
  assert.equal((await send("POST", `/bookings/${t.id}/cancel`, undefined, aarav)).body.error.code, "ALREADY_CHECKED_IN");
});

test("two doors scanning the same ticket at once: exactly one lets it in", async () => {
  const t = await ticket();
  const results = await Promise.all(Array.from({ length: 8 }, () => scan(t.ticket_code)));
  assert.equal(results.filter((r) => r.status === 200).length, 1);
  assert.ok(results.filter((r) => r.status !== 200).every((r) => r.body.error.code === "ALREADY_CHECKED_IN"));
});

test("forged, edited and wrong-event tickets are refused", async () => {
  const t = await ticket();
  const [, id, sig] = t.ticket_code.split("-");
  for (const fake of [`TIX-${id}-${"0".repeat(24)}`, `TIX-${Number(id) + 1}-${sig}`, "hello", `TIX-${id}-${sig}x`]) {
    const r = await scan(fake);
    assert.equal(r.status, 400);
    assert.equal(r.body.error.code, "INVALID_TICKET", fake);
  }
  const other = await ticket(priya, otherEventId);
  assert.equal((await scan(other.ticket_code)).body.error.code, "WRONG_EVENT");
});

test("cancelled bookings are not valid tickets", async () => {
  const t = await ticket(priya);
  await send("POST", `/bookings/${t.id}/cancel`, undefined, priya);
  assert.equal((await scan(t.ticket_code)).body.error.code, "TICKET_NOT_VALID");
});

test("only the event's organizer can scan", async () => {
  const t = await ticket();
  assert.equal((await scan(t.ticket_code, aarav)).status, 403); // attendees can't check themselves in
  const attendees = (await get(`/events/${eventId}/attendees`, rohan)).body.data;
  assert.ok(attendees.some((a) => a.checked_in_at)); // the list shows who is in
});
