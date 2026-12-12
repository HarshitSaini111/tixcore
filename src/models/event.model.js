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

export async function create(data) {
  const [result] = await pool.query(
    `INSERT INTO events (title, description, venue, city, starts_at, total_seats, price)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [data.title, data.description ?? null, data.venue, data.city, data.starts_at, data.total_seats, data.price ?? 0]
  );
  return findById(result.insertId);
}

export async function update(id, data) {
  // Only whitelisted columns end up in the SQL, so the client can't set id or created_at.
  const fields = EVENT_FIELDS.filter((f) => data[f] !== undefined);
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
