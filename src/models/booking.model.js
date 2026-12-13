import { createHash } from "node:crypto";
import { pool, transaction } from "../config/db.js";
import { AppError } from "../middlewares/error.js";
import { enqueueBookingConfirmed } from "./email.model.js";
import { refundCaptured } from "./payment.model.js";
import { ticketCode } from "./checkin.model.js";

// How long seats stay held while the user pays.
export const HOLD_MINUTES = Number(process.env.HOLD_MINUTES ?? 10);

// THE rule for "this booking is holding its seats": paid, or a hold whose time hasn't run out.
// Every query that asks "is this seat free?" uses it. Checking the time right here means an
// expired hold frees its seats at that very second, without waiting for the background job.
// Both sides use MySQL's clock (NOW()), so the app server's time zone can't skew it.
export const HOLDS_SEATS = "(b.status = 'confirmed' OR (b.status = 'pending' AND b.hold_expires_at > NOW()))";

// ---------- Reading ----------

// One row per booking, with its event and seat numbers.
// The JOINs fan out to one row per seat; GROUP BY folds them back into one row per booking.
async function select(where, params) {
  const [rows] = await pool.query(
    // A pending hold whose time is up is shown as "expired" even before the job has updated the row.
    `SELECT b.id, b.user_id,
            IF(b.status = 'pending' AND b.hold_expires_at <= NOW(), 'expired', b.status) AS status,
            IF(b.status = 'pending', GREATEST(TIMESTAMPDIFF(SECOND, NOW(), b.hold_expires_at), 0), NULL)
              AS hold_seconds_left,
            b.total_amount, b.created_at, b.checked_in_at,
            -- 'paid' if a payment is captured, 'refunded' if it was paid back, NULL if never paid
            (SELECT IF(SUM(p.status = 'captured') > 0, 'paid', IF(COUNT(*) > 0, 'refunded', NULL))
             FROM payment_orders o JOIN payments p ON p.order_id = o.order_id
             WHERE o.booking_id = b.id) AS payment_status,
            e.id AS event_id, e.title AS event_title, e.venue, e.city, e.starts_at,
            GROUP_CONCAT(s.seat_number ORDER BY s.seat_number) AS seat_numbers
     FROM bookings b
     JOIN events e         ON e.id = b.event_id
     JOIN booking_seats bs ON bs.booking_id = b.id
     JOIN seats s          ON s.id = bs.seat_id
     WHERE ${where}
     GROUP BY b.id
     ORDER BY b.created_at DESC, b.id DESC`,
    params
  );
  // GROUP_CONCAT returns "1,2"; send a real array of numbers instead.
  return rows.map(({ event_id, event_title, venue, city, starts_at, seat_numbers, ...booking }) => ({
    ...booking,
    event: { id: event_id, title: event_title, venue, city, starts_at },
    seat_numbers: seat_numbers.split(",").map(Number),
    // Only for paid/confirmed bookings, and only ever sent to the booking's owner (all readers here are).
    ticket_code: booking.status === "confirmed" ? ticketCode(booking.id) : null,
  }));
}

export const findForUser = (userId) => select("b.user_id = ?", [userId]);
export const findById = async (id) => (await select("b.id = ?", [id]))[0] ?? null;

// starts_at is stored as local time, like the validation that checked it, so compare in JS.
const hasStarted = (startsAt) => new Date(startsAt.replace(" ", "T")) <= new Date();

// ---------- Idempotency: a retried request returns the first result instead of booking again ----------

// Fingerprint of what was asked for. Seats are sorted: [6, 5] and [5, 6] are the same request.
const fingerprint = (eventId, seatNumbers) =>
  createHash("sha256").update(JSON.stringify([eventId, [...seatNumbers].sort((a, b) => a - b)])).digest("hex");

// If this user already used this key: same request → the original booking (replayed); different → 422.
async function replay(userId, key, hash) {
  const [[row]] = await pool.query(
    "SELECT id, request_hash FROM bookings WHERE user_id = ? AND idempotency_key = ?",
    [userId, key]
  );
  if (!row) return null;
  if (row.request_hash !== hash) {
    throw new AppError(422, "This Idempotency-Key was already used for a different booking", undefined, "IDEMPOTENCY_KEY_REUSED");
  }
  return row.id;
}

// Returns { bookingId, replayed }.
export async function create({ userId, eventId, seatNumbers, idempotencyKey }) {
  const hash = fingerprint(eventId, seatNumbers);
  const earlier = await replay(userId, idempotencyKey, hash);
  if (earlier) return { bookingId: earlier, replayed: true };

  try {
    return { bookingId: await book({ userId, eventId, seatNumbers, idempotencyKey, hash }), replayed: false };
  } catch (err) {
    // Two copies of the same request can race past the check above. The loser fails here, either on
    // the UNIQUE key (ER_DUP_ENTRY) or because the winner just took the seats (SEAT_TAKEN).
    // Look again: if the winner was the same request, answer with its booking instead of an error.
    if (err.code === "ER_DUP_ENTRY" || err.code === "SEAT_TAKEN") {
      const winner = await replay(userId, idempotencyKey, hash);
      if (winner) return { bookingId: winner, replayed: true };
    }
    throw err;
  }
}

// ---------- Booking seats: the part that must be safe when many people click at once ----------

async function book({ userId, eventId, seatNumbers, idempotencyKey, hash }) {
  const conn = await pool.getConnection(); // a transaction must run on one connection
  try {
    // READ COMMITTED: each plain SELECT sees the latest committed data. Under MySQL's default
    // (REPEATABLE READ) a request that waited for a lock would still see the database as it was
    // *before* it waited, miss the booking that was just committed, and book the seat twice.
    await conn.query("SET TRANSACTION ISOLATION LEVEL READ COMMITTED"); // applies to the next transaction only
    await conn.beginTransaction();

    const [[event]] = await conn.query("SELECT id, price, starts_at FROM events WHERE id = ?", [eventId]);
    if (!event) throw new AppError(404, "Event not found");
    if (hasStarted(event.starts_at)) throw new AppError(400, "This event has already started", undefined, "EVENT_STARTED");

    // THE LOCK. FOR UPDATE locks these seat rows until COMMIT/ROLLBACK. A second request for any
    // of the same seats stops right here and waits, so only one request at a time can decide
    // whether a seat is free. ORDER BY gives every request the same locking order (no deadlocks).
    const [seats] = await conn.query(
      "SELECT id, seat_number FROM seats WHERE event_id = ? AND seat_number IN (?) ORDER BY seat_number FOR UPDATE",
      [eventId, seatNumbers]
    );
    if (seats.length !== seatNumbers.length) {
      const found = new Set(seats.map((s) => s.seat_number));
      const missing = seatNumbers.filter((n) => !found.has(n));
      throw new AppError(400, "Some seats don't exist for this event", { seat_numbers: missing }, "SEAT_NOT_FOUND");
    }

    // Safe now: we hold the locks, and READ COMMITTED shows every booking committed before we got them.
    const seatIds = seats.map((s) => s.id);
    const [taken] = await conn.query(
      `SELECT s.seat_number FROM booking_seats bs
       JOIN bookings b ON b.id = bs.booking_id
       JOIN seats s    ON s.id = bs.seat_id
       WHERE ${HOLDS_SEATS} AND bs.seat_id IN (?)
       ORDER BY s.seat_number`,
      [seatIds]
    );
    if (taken.length) {
      throw new AppError(409, "Some seats are already booked", { seat_numbers: taken.map((t) => t.seat_number) }, "SEAT_TAKEN");
    }

    // A new booking is a *hold*: the seats are the user's for HOLD_MINUTES while they pay.
    // The price is multiplied inside MySQL, so DECIMAL stays exact (no JS floating point).
    const [result] = await conn.query(
      `INSERT INTO bookings (user_id, event_id, status, hold_expires_at, total_amount, idempotency_key, request_hash)
       SELECT ?, id, 'pending', NOW() + INTERVAL ? MINUTE, price * ?, ?, ? FROM events WHERE id = ?`,
      [userId, HOLD_MINUTES, seats.length, idempotencyKey, hash, eventId]
    );
    await conn.query("INSERT INTO booking_seats (booking_id, seat_id) VALUES ?", [
      seatIds.map((seatId) => [result.insertId, seatId]),
    ]);

    await conn.commit(); // releases the locks; waiting requests continue and see these seats as taken
    return result.insertId;
  } catch (err) {
    await conn.rollback(); // also releases the locks
    throw err;
  } finally {
    conn.release();
  }
}

// Loads the user's own booking. Someone else's booking looks exactly like a missing one,
// so ids can't be probed.
export async function findOwn(bookingId, userId) {
  const booking = await findById(bookingId);
  if (!booking || booking.user_id !== userId) throw new AppError(404, "Booking not found");
  return booking;
}

// Why an UPDATE matched nothing: turn the booking's current status into the right error.
export function closedError(status) {
  if (status === "cancelled") return new AppError(409, "Booking is already cancelled", undefined, "ALREADY_CANCELLED");
  return new AppError(409, "The 10-minute hold ran out; book the seats again", undefined, "HOLD_EXPIRED");
}

// ---------- Paying: pending → confirmed ----------

// Inside an open transaction: confirm the hold if it's still running, and queue the email.
// Used by free bookings (confirm below) and by payments (payment.model.js). Returns true if it confirmed.
export async function confirmLocked(conn, bookingId, userId) {
  // Lock the same seat rows, in the same order, as a new booking would. While we hold them,
  // nobody can grab these seats in the last instant before the hold ends.
  await conn.query(
    `SELECT s.id FROM seats s JOIN booking_seats bs ON bs.seat_id = s.id
     WHERE bs.booking_id = ? ORDER BY s.seat_number FOR UPDATE`,
    [bookingId]
  );
  // Only a hold that is still running can be confirmed. One statement checks and changes it.
  const [result] = await conn.query(
    `UPDATE bookings SET status = 'confirmed', hold_expires_at = NULL
     WHERE id = ? AND user_id = ? AND status = 'pending' AND hold_expires_at > NOW()`,
    [bookingId, userId]
  );
  // Only the request that actually confirmed it queues the email (never twice).
  if (result.affectedRows === 1) await enqueueBookingConfirmed(conn, bookingId);
  return result.affectedRows === 1;
}

// POST /api/bookings/:id/confirm: free bookings only. Anything that costs money goes through a
// payment (payment.model.js), so nobody can get a paid ticket by calling this directly.
export async function confirm({ bookingId, userId }) {
  const booking = await findOwn(bookingId, userId);
  if (booking.status === "confirmed") return booking; // confirming twice changes nothing (idempotent)
  if (Number(booking.total_amount) > 0) {
    throw new AppError(402, "This booking costs money: pay with POST /api/bookings/:id/payment", undefined, "PAYMENT_REQUIRED");
  }
  const confirmed = await transaction((conn) => confirmLocked(conn, bookingId, userId));
  if (!confirmed) {
    const now = await findById(bookingId);
    if (now.status !== "confirmed") throw closedError(now.status); // else a parallel confirm won; same result
  }
  return findById(bookingId);
}

// ---------- Cancelling: frees the seats ----------

// One UPDATE does check-and-change atomically: two cancels at once can't both succeed.
// A paid booking gets its money back in the same transaction: if the refund fails, the booking
// stays confirmed (rollback) and the user can try again, so it's never "cancelled but not refunded".
export async function cancel({ bookingId, userId }) {
  const booking = await findOwn(bookingId, userId);
  if (hasStarted(booking.event.starts_at)) throw new AppError(400, "This event has already started", undefined, "EVENT_STARTED");
  if (booking.checked_in_at) throw new AppError(409, "This ticket was already used at the door", undefined, "ALREADY_CHECKED_IN");

  const cancelled = await transaction(async (conn) => {
    // Payment first, booking second: the same lock order as paying, so the two can't deadlock.
    await conn.query("SELECT id FROM payment_orders WHERE booking_id = ? FOR UPDATE", [bookingId]);
    const [result] = await conn.query(
      `UPDATE bookings b SET b.status = 'cancelled'
       WHERE b.id = ? AND b.user_id = ? AND b.checked_in_at IS NULL AND ${HOLDS_SEATS}`,
      [bookingId, userId]
    );
    if (result.affectedRows === 0) return false;
    await refundCaptured(conn, bookingId, "cancelled");
    return true;
  });
  if (!cancelled) throw closedError((await findById(bookingId)).status);
  return findById(bookingId);
}

// ---------- Background clean-up ----------

// Marks holds whose time ran out as expired. Seats are already free the moment a hold ends
// (see HOLDS_SEATS), so this only keeps the status column honest. Safe to run anywhere, any
// number of times: running it twice changes nothing the second time.
export async function expireHolds() {
  const [result] = await pool.query(
    "UPDATE bookings SET status = 'expired' WHERE status = 'pending' AND hold_expires_at <= NOW()"
  );
  return result.affectedRows;
}
