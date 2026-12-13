import { pool } from "../config/db.js";
import { AppError } from "../middlewares/error.js";
import { hmac, sameSignature } from "../payments/hmac.js";

// The QR code on a ticket is "TIX-<booking id>-<signature>". The signature is an HMAC of the id
// with a secret only the server has, so a ticket can't be made up or edited (changing the id
// breaks the signature). It's a pointer, not the ticket itself: the database still decides
// whether the booking is confirmed and not used yet.
// shortcut: secret derived from JWT_SECRET, so rotating JWT_SECRET voids printed tickets; give it its own TICKET_SECRET if that matters.
const SECRET = hmac(process.env.JWT_SECRET, "tixcore-ticket");
const sign = (bookingId) => hmac(SECRET, `ticket:${bookingId}`).slice(0, 24); // 96 bits: not guessable
const CODE = /^TIX-(\d{1,10})-([a-f0-9]{24})$/;

export const ticketCode = (bookingId) => `TIX-${bookingId}-${sign(bookingId)}`;

// POST /api/events/:id/check-in { code }: the organizer scans a ticket at the door.
export async function checkIn(eventId, rawCode) {
  const match = CODE.exec(rawCode.trim());
  if (!match || !sameSignature(sign(match[1]), match[2])) {
    throw new AppError(400, "This is not a valid TixCore ticket", undefined, "INVALID_TICKET");
  }
  const bookingId = Number(match[1]);

  // Check and mark in one statement: two scanners at two doors can't both let the same ticket in.
  const [result] = await pool.query(
    `UPDATE bookings SET checked_in_at = NOW()
     WHERE id = ? AND event_id = ? AND status = 'confirmed' AND checked_in_at IS NULL`,
    [bookingId, eventId]
  );

  const [[b]] = await pool.query(
    `SELECT b.id AS booking_id, b.event_id, b.status, b.checked_in_at, u.name,
            GROUP_CONCAT(s.seat_number ORDER BY s.seat_number) AS seat_numbers
     FROM bookings b
     JOIN users u          ON u.id = b.user_id
     JOIN booking_seats bs ON bs.booking_id = b.id
     JOIN seats s          ON s.id = bs.seat_id
     WHERE b.id = ? GROUP BY b.id`,
    [bookingId]
  );
  if (!b || b.event_id !== eventId) throw new AppError(409, "This ticket is for a different event", undefined, "WRONG_EVENT");
  if (b.status !== "confirmed") throw new AppError(409, `This booking is ${b.status}, not a valid ticket`, undefined, "TICKET_NOT_VALID");
  const attendee = { booking_id: b.booking_id, name: b.name, seat_numbers: b.seat_numbers.split(",").map(Number), checked_in_at: b.checked_in_at };
  if (result.affectedRows === 0) {
    throw new AppError(409, `Already checked in at ${b.checked_in_at}`, attendee, "ALREADY_CHECKED_IN");
  }
  return attendee;
}
