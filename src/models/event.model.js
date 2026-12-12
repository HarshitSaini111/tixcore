import { pool } from "../config/db.js";
import { HOLDS_SEATS } from "./booking.model.js";

// Model = the only place that talks SQL. Controllers never write queries.
// Always use ? placeholders: mysql2 escapes the values, which blocks SQL injection.

export const EVENT_FIELDS = ["title", "description", "venue", "city", "starts_at", "total_seats", "price"];

// Seats held by a paid booking or a hold that hasn't run out. Cancelled and expired bookings
// don't count, so their seats are free again.
const TAKEN_SEATS = `
  SELECT bs.seat_id, b.event_id, b.status
  FROM booking_seats bs
  JOIN bookings b ON b.id = bs.booking_id
  WHERE ${HOLDS_SEATS}`;

// Every event row plus a live count of free seats, worked out from the bookings, never stored.
const EVENT_WITH_AVAILABILITY = `
  -- DISTINCT: a seat counts once, so this can never go below zero (an unsigned underflow would be a 500).
  SELECT e.*, e.total_seats - COUNT(DISTINCT taken.seat_id) AS available_seats
  FROM events e
  LEFT JOIN (${TAKEN_SEATS}) taken ON taken.event_id = e.id`;

// Column names can't be sent as ? placeholders, so the sort comes from this fixed map, never from user text.
// e.id is the tie-breaker: without it, events with the same date could swap places between pages.
const ORDER_BY = {
  starts_at: "e.starts_at ASC, e.id ASC",
  "-starts_at": "e.starts_at DESC, e.id DESC",
  price: "e.price ASC, e.id ASC",
  "-price": "e.price DESC, e.id DESC",
};

// In LIKE, % and _ are wildcards. Escape them so searching "100%" finds "100%", not everything.
const escapeLike = (text) => text.replace(/[\\%_]/g, "\\$&");

// Search + filters + sort + one page of results, plus the total count for the page numbers.
export async function search({ q, city, from, to, min_price, max_price, sort, page, limit }) {
  const where = [];
  const params = [];
  if (q !== undefined) {
    where.push("(e.title LIKE ? OR e.venue LIKE ?)");
    const like = `%${escapeLike(q)}%`;
    params.push(like, like);
  }
  if (city !== undefined) {
    where.push("e.city = ?"); // the column's collation makes this case-insensitive: "delhi" = "Delhi"
    params.push(city);
  }
  if (from !== undefined) {
    where.push("e.starts_at >= ?");
    params.push(from);
  }
  if (to !== undefined) {
    where.push("e.starts_at < ? + INTERVAL 1 DAY"); // the whole "to" day is included
    params.push(to);
  }
  if (min_price !== undefined) {
    where.push("e.price >= ?");
    params.push(min_price);
  }
  if (max_price !== undefined) {
    where.push("e.price <= ?");
    params.push(max_price);
  }
  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";

  const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM events e ${whereSql}`, params);
  const [rows] = await pool.query(
    `${EVENT_WITH_AVAILABILITY} ${whereSql} GROUP BY e.id ORDER BY ${ORDER_BY[sort]} LIMIT ? OFFSET ?`,
    [...params, limit, (page - 1) * limit]
  );
  return { rows, total };
}

export async function findById(id) {
  const [rows] = await pool.query(`${EVENT_WITH_AVAILABILITY} WHERE e.id = ? GROUP BY e.id`, [id]);
  return rows[0] ?? null;
}

// The seat map: every seat of the event, marked available, held (someone is paying) or booked.
// LEFT JOIN keeps seats that have no booking; for those, taken.seat_id is NULL.
export async function findSeats(eventId) {
  const [rows] = await pool.query(
    `SELECT s.id, s.seat_number,
            CASE taken.status WHEN 'confirmed' THEN 'booked' WHEN 'pending' THEN 'held' ELSE 'available' END AS status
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

export async function setPoster(id, url) {
  await pool.query("UPDATE events SET poster_url = ? WHERE id = ?", [url, id]);
}
