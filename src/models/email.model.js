import { pool } from "../config/db.js";
import { sendMail } from "../config/mailer.js";
import { bookingConfirmedEmail } from "../emails/booking-confirmed.js";

// ---------- Queueing (the "outbox") ----------

// Called INSIDE the confirm transaction, on its connection: the email row is saved together with
// the confirmed status, or not at all. Nothing is sent here, so a slow or broken mail server
// can never slow down or fail the payment request.
export async function enqueueBookingConfirmed(conn, bookingId) {
  const [[b]] = await conn.query(
    `SELECT u.email, u.name, e.title, e.venue, e.city, e.starts_at, b.total_amount,
            GROUP_CONCAT(s.seat_number ORDER BY s.seat_number) AS seat_numbers
     FROM bookings b
     JOIN users u          ON u.id = b.user_id
     JOIN events e         ON e.id = b.event_id
     JOIN booking_seats bs ON bs.booking_id = b.id
     JOIN seats s          ON s.id = bs.seat_id
     WHERE b.id = ? GROUP BY b.id`,
    [bookingId]
  );
  const mail = bookingConfirmedEmail({
    bookingId, name: b.name, title: b.title, venue: b.venue, city: b.city,
    startsAt: b.starts_at, seatNumbers: b.seat_numbers.split(","), totalAmount: b.total_amount,
  });
  await conn.query(
    `INSERT INTO email_outbox (booking_id, kind, to_email, subject, text_body, html_body)
     VALUES (?, 'booking_confirmed', ?, ?, ?, ?)`,
    [bookingId, b.email, mail.subject, mail.text, mail.html]
  );
}

// ---------- Sending (background job) ----------

// Sends up to `batchSize` due emails. A failure is retried later with growing gaps
// (30s, 1m, 2m, 4m…); after `maxAttempts` the row is marked 'failed' for a human to look at.
// Returns { sent, failed } for this run.
export async function processOutbox({ send = sendMail, batchSize = 10, maxAttempts = 5 } = {}) {
  const conn = await pool.getConnection();
  let sent = 0, failed = 0;
  try {
    await conn.beginTransaction();
    // SKIP LOCKED: if two senders run at once (two servers, or a slow run overlapping the next),
    // each one takes rows the other hasn't locked, so the same email isn't picked up twice.
    // shortcut: locks are held while SMTP talks (fine for small batches); for big volumes,
    // mark rows 'sending' and commit first, then send outside the transaction.
    const [rows] = await conn.query(
      `SELECT id, booking_id, to_email, subject, text_body, html_body FROM email_outbox
       WHERE status = 'pending' AND next_attempt_at <= NOW()
       ORDER BY id LIMIT ? FOR UPDATE SKIP LOCKED`,
      [batchSize]
    );
    for (const row of rows) {
      try {
        await send({
          to: row.to_email, subject: row.subject, text: row.text_body, html: row.html_body,
          // Same id on every retry, so a mail client can drop a duplicate if one ever gets through.
          messageId: `<booking-${row.booking_id}-confirmed@tixcore.local>`,
        });
        await conn.query("UPDATE email_outbox SET status = 'sent', attempts = attempts + 1, sent_at = NOW(), last_error = NULL WHERE id = ?", [row.id]);
        sent++;
      } catch (err) {
        // MySQL applies SET left to right, so after `attempts = attempts + 1` the later
        // expressions already see the new count.
        await conn.query(
          `UPDATE email_outbox SET attempts = attempts + 1, last_error = ?,
             status = IF(attempts >= ?, 'failed', 'pending'),
             next_attempt_at = NOW() + INTERVAL 30 * POW(2, attempts - 1) SECOND
           WHERE id = ?`,
          [String(err.message).slice(0, 500), maxAttempts, row.id]
        );
        failed++;
      }
    }
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
  return { sent, failed };
}
