import { pool } from "../config/db.js";

// Model = the only place that talks SQL. Controllers never write queries.
// Always use ? placeholders: mysql2 escapes the values, which blocks SQL injection.

export const EVENT_FIELDS = ["title", "description", "venue", "city", "starts_at", "total_seats", "price"];

// Seats held by a confirmed booking. Cancelled bookings don't count, so their seats are free again.
const TAKEN_SEATS = `
  SELECT bs.seat_id, b.event_id
  FROM booking_seats bs
  JOIN bookings b ON b.id = bs.booking_id
  WHERE b.status = 'confirmed'`;

// Every event row plus a live count of free seats, worked out from the bookings, never stored.
const EVENT_WITH_AVAILABILITY = `
  SELECT e.*, e.total_seats - COUNT(taken.seat_id) AS available_seats
  FROM events e
  LEFT JOIN (${TAKEN_SEATS}) taken ON taken.event_id = e.id`;

export async function findAll() {
  const [rows] = await pool.query(`${EVENT_WITH_AVAILABILITY} GROUP BY e.id ORDER BY e.starts_at ASC`);
  return rows;
}

export async function findById(id) {
  const [rows] = await pool.query(`${EVENT_WITH_AVAILABILITY} WHERE e.id = ? GROUP BY e.id`, [id]);
  return rows[0] ?? null;
}

// The seat map: every seat of the event, marked available or booked.
// LEFT JOIN keeps seats that have no booking; for those, taken.seat_id is NULL.
export async function findSeats(eventId) {
  const [rows] = await pool.query(
    `SELECT s.id, s.seat_number,
            IF(taken.seat_id IS NULL, 'available', 'booked') AS status
     FROM seats s
     LEFT JOIN (${TAKEN_SEATS}) taken ON taken.seat_id = s.id
     WHERE s.event_id = ?
     ORDER BY s.seat_number`,
    [eventId]
  );
  return rows;
}

// The event and its seats are saved together or not at all. If the seats insert fails halfway,
// ROLLBACK removes the event too, so we never end up with an event that has missing seats.
export async function create(data, organizerId) {
  const conn = await pool.getConnection(); // a transaction must run on one connection, not the pool
  try {
    await conn.beginTransaction();
    const [result] = await conn.query(
      `INSERT INTO events (organizer_id, title, description, venue, city, starts_at, total_seats, price)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [organizerId, data.title, data.description ?? null, data.venue, data.city, data.starts_at, data.total_seats, data.price ?? 0]
    );
    const seats = Array.from({ length: data.total_seats }, (_, i) => [result.insertId, i + 1]);
    await conn.query("INSERT INTO seats (event_id, seat_number) VALUES ?", [seats]); // one bulk insert
    await conn.commit();
    return findById(result.insertId);
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release(); // always hand the connection back, or the pool slowly runs dry
  }
}

// total_seats is left out: the seats already exist as rows, so it is fixed after creation.
const UPDATABLE_FIELDS = EVENT_FIELDS.filter((f) => f !== "total_seats");

export async function update(id, data) {
  // Only whitelisted columns end up in the SQL, so the client can't set id or created_at.
  const fields = UPDATABLE_FIELDS.filter((f) => data[f] !== undefined);
  if (fields.length === 0) return findById(id);
  const setClause = fields.map((f) => `${f} = ?`).join(", ");
  const [result] = await pool.query(`UPDATE events SET ${setClause} WHERE id = ?`, [
    ...fields.map((f) => data[f]),
    id,
  ]);
  return result.affectedRows ? findById(id) : null;
}

export async function remove(id) {
  const [result] = await pool.query("DELETE FROM events WHERE id = ?", [id]);
  return result.affectedRows > 0;
}
