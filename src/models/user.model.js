import { pool } from "../config/db.js";

// Columns that are safe to send to the client. password_hash is never in this list.
const PUBLIC_COLUMNS = "id, name, email, role, created_at";

export async function findById(id) {
  const [rows] = await pool.query(`SELECT ${PUBLIC_COLUMNS} FROM users WHERE id = ?`, [id]);
  return rows[0] ?? null;
}

// The only query that reads password_hash; used by login and nowhere else.
export async function findByEmailWithHash(email) {
  const [rows] = await pool.query(`SELECT ${PUBLIC_COLUMNS}, password_hash FROM users WHERE email = ?`, [email]);
  return rows[0] ?? null;
}

export async function create({ name, email, passwordHash, role }) {
  const [result] = await pool.query(
    "INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)",
    [name, email, passwordHash, role]
  );
  return findById(result.insertId);
}

// One row per booking, with its event and seat numbers.
// The JOINs fan out to one row per seat; GROUP BY folds them back into one row per booking.
export async function findBookings(userId) {
  const [rows] = await pool.query(
    `SELECT b.id, b.status, b.total_amount, b.created_at,
            e.id AS event_id, e.title AS event_title, e.venue, e.city, e.starts_at,
            GROUP_CONCAT(s.seat_number ORDER BY s.seat_number) AS seat_numbers
     FROM bookings b
     JOIN events e         ON e.id = b.event_id
     JOIN booking_seats bs ON bs.booking_id = b.id
     JOIN seats s          ON s.id = bs.seat_id
     WHERE b.user_id = ?
     GROUP BY b.id
     ORDER BY b.created_at DESC, b.id DESC`,
    [userId]
  );
  // GROUP_CONCAT returns "1,2"; send a real array of numbers instead.
  return rows.map(({ event_id, event_title, venue, city, starts_at, seat_numbers, ...booking }) => ({
    ...booking,
    event: { id: event_id, title: event_title, venue, city, starts_at },
    seat_numbers: seat_numbers.split(",").map(Number),
  }));
}
