import { pool } from "../config/db.js";
import { AppError } from "../middlewares/error.js";

// ---------- Reading ----------

// One row per booking, with its event and seat numbers.
// The JOINs fan out to one row per seat; GROUP BY folds them back into one row per booking.
async function select(where, params) {
  const [rows] = await pool.query(
    `SELECT b.id, b.user_id, b.status, b.total_amount, b.created_at,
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
  }));
}

export const findForUser = (userId) => select("b.user_id = ?", [userId]);
export const findById = async (id) => (await select("b.id = ?", [id]))[0] ?? null;

// starts_at is stored as local time, like the validation that checked it, so compare in JS.
const hasStarted = (startsAt) => new Date(startsAt.replace(" ", "T")) <= new Date();

// ---------- Booking seats: the part that must be safe when many people click at once ----------

export async function create({ userId, eventId, seatNumbers }) {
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
       WHERE b.status = 'confirmed' AND bs.seat_id IN (?)
       ORDER BY s.seat_number`,
      [seatIds]
    );
    if (taken.length) {
      throw new AppError(409, "Some seats are already booked", { seat_numbers: taken.map((t) => t.seat_number) }, "SEAT_TAKEN");
    }

    // The price is multiplied inside MySQL, so DECIMAL stays exact (no JS floating point).
    const [result] = await conn.query(
      "INSERT INTO bookings (user_id, event_id, status, total_amount) SELECT ?, id, 'confirmed', price * ? FROM events WHERE id = ?",
      [userId, seats.length, eventId]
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

// One UPDATE does check-and-change atomically: two cancels at once can't both succeed.
export async function cancel({ bookingId, userId }) {
  const booking = await findById(bookingId);
  // Someone else's booking looks exactly like a missing one, so ids can't be probed.
  if (!booking || booking.user_id !== userId) throw new AppError(404, "Booking not found");
  if (hasStarted(booking.event.starts_at)) throw new AppError(400, "This event has already started", undefined, "EVENT_STARTED");

  const [result] = await pool.query(
    "UPDATE bookings SET status = 'cancelled' WHERE id = ? AND user_id = ? AND status = 'confirmed'",
    [bookingId, userId]
  );
  if (result.affectedRows === 0) throw new AppError(409, "Booking is already cancelled", undefined, "ALREADY_CANCELLED");
  return findById(bookingId);
}
