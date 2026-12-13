// Level 10: confirming a booking queues an email in the same transaction; a background job sends it.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { send, login } from "./helpers.js";
import { pool } from "../src/config/db.js";
import { processOutbox } from "../src/models/email.model.js";
import { bookingConfirmedEmail } from "../src/emails/booking-confirmed.js";

let rohan, aarav, eventId;
let nextSeat = 1;
before(async () => {
  [rohan, aarav] = await Promise.all(["rohan", "aarav"].map((u) => login(`${u}@example.com`)));
  const { body } = await send("POST", "/events", {
    title: `<script>alert(1)</script> & "Friends"`, venue: "Hall", city: "Mailpur", total_seats: 50, price: 0, // free, so /confirm works
    starts_at: `${new Date().getFullYear() + 1}-12-01 19:00:00`,
  }, rohan);
  eventId = body.data.id;
});

// Book one fresh seat and pay for it; returns the booking id.
async function bookAndPay() {
  const { body } = await send("POST", `/events/${eventId}/bookings`, { seat_numbers: [nextSeat++] }, aarav, { "Idempotency-Key": randomUUID() });
  await send("POST", `/bookings/${body.data.id}/confirm`, undefined, aarav);
  return body.data.id;
}
const outbox = async (bookingId) =>
  (await pool.query("SELECT * FROM email_outbox WHERE booking_id = ?", [bookingId]))[0];
// Other test files also confirm bookings, so fake senders only act on this test's rows.
const mine = (ids) => (msg) => ids.some((id) => msg.messageId === `<booking-${id}-confirmed@tixcore.local>`);

test("paying queues exactly one email, even when paid many times at once", async () => {
  const { body } = await send("POST", `/events/${eventId}/bookings`, { seat_numbers: [nextSeat++] }, aarav, { "Idempotency-Key": randomUUID() });
  const id = body.data.id;
  assert.equal((await outbox(id)).length, 0); // a hold sends nothing
  const paid = await Promise.all(Array.from({ length: 5 }, () => send("POST", `/bookings/${id}/confirm`, undefined, aarav)));
  assert.deepEqual(paid.map((r) => r.status), Array(5).fill(200));
  const rows = await outbox(id);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].status, "pending");
  assert.equal(rows[0].to_email, "aarav@example.com");
});

test("the HTML is escaped, and the subject has no line breaks", async () => {
  const [row] = await outbox(await bookAndPay());
  assert.ok(!row.html_body.includes("<script>"));
  assert.ok(row.html_body.includes("&lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;Friends&quot;"));
  const { subject } = bookingConfirmedEmail({
    bookingId: 1, name: "A", title: "Show\r\nBcc: victim@example.com", venue: "V", city: "C",
    startsAt: "2030-01-01 10:00:00", seatNumbers: [1], totalAmount: "1.00",
  });
  assert.equal(subject, "Booking confirmed: Show Bcc: victim@example.com");
});

test("the job sends due emails and marks them sent", async () => {
  const id = await bookAndPay();
  const got = [];
  const isMine = mine([id]);
  await processOutbox({ send: async (m) => { if (isMine(m)) got.push(m); }, batchSize: 100 });
  assert.equal(got.length, 1);
  assert.equal(got[0].to, "aarav@example.com");
  const [row] = await outbox(id);
  assert.equal(row.status, "sent");
  assert.ok(row.sent_at);
});

test("a failed send is retried later with backoff, then marked failed", async () => {
  const id = await bookAndPay();
  const isMine = mine([id]);
  const failing = async (m) => { if (isMine(m)) throw new Error("SMTP down"); };

  assert.deepEqual(await processOutbox({ send: failing, batchSize: 100 }).then((r) => r.failed >= 1), true);
  let [row] = await outbox(id);
  assert.equal(row.status, "pending");
  assert.equal(row.attempts, 1);
  assert.equal(row.last_error, "SMTP down");
  const [[{ wait }]] = await pool.query("SELECT TIMESTAMPDIFF(SECOND, NOW(), next_attempt_at) AS wait FROM email_outbox WHERE id = ?", [row.id]);
  assert.ok(wait >= 28 && wait <= 30, `waits ~30s, got ${wait}`);

  await processOutbox({ send: failing, batchSize: 100 }); // not due yet: untouched
  assert.equal((await outbox(id))[0].attempts, 1);

  // Jump to the last attempt and make it due.
  await pool.query("UPDATE email_outbox SET attempts = 4, next_attempt_at = NOW() WHERE id = ?", [row.id]);
  await processOutbox({ send: failing, batchSize: 100 });
  [row] = await outbox(id);
  assert.equal(row.status, "failed");
  assert.equal(row.attempts, 5);
});

test("two senders at once never send the same email twice (SKIP LOCKED)", async () => {
  const ids = [];
  for (let i = 0; i < 6; i++) ids.push(await bookAndPay());
  const isMine = mine(ids);
  const calls = [];
  const slow = async (m) => { if (isMine(m)) { calls.push(m.messageId); await sleep(30); } };
  await Promise.all([processOutbox({ send: slow, batchSize: 100 }), processOutbox({ send: slow, batchSize: 100 })]);
  assert.equal(calls.length, 6);
  assert.equal(new Set(calls).size, 6);
  for (const id of ids) assert.equal((await outbox(id))[0].status, "sent");
});

test("real SMTP: the email arrives in Mailpit", async () => {
  const id = await bookAndPay();
  const messageId = `booking-${id}-confirmed@tixcore.local`;
  const search = `http://localhost:8025/api/v1/search?query=${encodeURIComponent(`message-id:${messageId}`)}`;
  await fetch(search, { method: "DELETE" }); // booking ids restart after each DB reset: clear old runs' mail
  // Send only this row through the real mailer; leave other files' rows for their own runs.
  await pool.query("UPDATE email_outbox SET next_attempt_at = NOW() + INTERVAL 1 HOUR WHERE status = 'pending' AND booking_id <> ?", [id]);
  const { sent } = await processOutbox();
  assert.equal(sent, 1);

  const res = await fetch(search);
  const { messages } = await res.json();
  assert.equal(messages.length, 1);
  assert.equal(messages[0].To[0].Address, "aarav@example.com");
  assert.match(messages[0].Subject, /^Booking confirmed: /);
});
