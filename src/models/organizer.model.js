import { pool } from "../config/db.js";

// The organizer dashboard: read-only reports over events and bookings. Always live (not cached),
// because sales change with every booking.

// GET /api/me/events: the organizer's own events, each with its sales.
//   sold     = seats in paid/confirmed bookings
//   held     = seats in holds still running (someone is paying right now)
//   revenue  = money from confirmed bookings (cancelled ones were refunded, so they don't count)
export async function eventsWithSales(organizerId) {
  const [rows] = await pool.query(
    `SELECT e.id, e.title, e.venue, e.city, e.starts_at, e.total_seats, e.price, e.poster_url,
            CAST(COALESCE(SUM(IF(b.status = 'confirmed', b.seats, 0)), 0) AS UNSIGNED) AS sold,
            CAST(COALESCE(SUM(IF(b.status = 'pending' AND b.hold_expires_at > NOW(), b.seats, 0)), 0) AS UNSIGNED) AS held,
            CAST(COALESCE(SUM(b.status = 'confirmed'), 0) AS UNSIGNED) AS bookings,
            COALESCE(SUM(IF(b.status = 'confirmed', b.total_amount, 0)), 0) AS revenue
     FROM events e
     LEFT JOIN (
       SELECT b.event_id, b.status, b.hold_expires_at, b.total_amount, COUNT(*) AS seats
       FROM bookings b JOIN booking_seats bs ON bs.booking_id = b.id
       GROUP BY b.id
     ) b ON b.event_id = e.id
     WHERE e.organizer_id = ?
     GROUP BY e.id
     -- upcoming first (soonest on top), then past ones
     ORDER BY e.starts_at < NOW(), e.starts_at, e.id`,
    [organizerId]
  );
  return rows.map((r) => ({ ...r, revenue: Number(r.revenue).toFixed(2) })); // "1498.50", like other money fields
}

// GET /api/events/:id/attendees (owner only): who is coming. Only confirmed bookings; holds and
// cancellations aren't attendees. Contains names and emails, so the route checks ownership first.
export async function attendees(eventId) {
  const [rows] = await pool.query(
    `SELECT b.id AS booking_id, u.name, u.email, b.total_amount, b.created_at, b.checked_in_at,
            GROUP_CONCAT(s.seat_number ORDER BY s.seat_number) AS seat_numbers
     FROM bookings b
     JOIN users u          ON u.id = b.user_id
     JOIN booking_seats bs ON bs.booking_id = b.id
     JOIN seats s          ON s.id = bs.seat_id
     WHERE b.event_id = ? AND b.status = 'confirmed'
     GROUP BY b.id
     ORDER BY b.created_at, b.id`,
    [eventId]
  );
  return rows.map((r) => ({ ...r, seat_numbers: r.seat_numbers.split(",").map(Number) }));
}
