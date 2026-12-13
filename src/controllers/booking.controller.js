import * as Booking from "../models/booking.model.js";
import { parseId } from "../middlewares/validate.js";
import { AppError } from "../middlewares/error.js";

// A unique id the client makes up once per booking attempt (a UUID is ideal) and re-sends on every retry.
const KEY = /^[A-Za-z0-9_-]{8,100}$/;

// POST /api/events/:id/bookings  { "seat_numbers": [12, 13] }  + header Idempotency-Key: <uuid>
export async function create(req, res) {
  const idempotencyKey = req.get("idempotency-key");
  if (!idempotencyKey || !KEY.test(idempotencyKey)) {
    throw new AppError(
      400,
      "Send an Idempotency-Key header (8–100 letters, digits, - or _; a UUID works) and reuse it when retrying",
      undefined,
      "IDEMPOTENCY_KEY_REQUIRED"
    );
  }
  const { bookingId, replayed } = await Booking.create({
    userId: req.user.id, // from the token: you can only book for yourself
    eventId: parseId(req.params.id),
    seatNumbers: req.body.seat_numbers,
    idempotencyKey,
  });
  // A replay answers exactly like the first time, plus a header so the client can tell.
  if (replayed) res.set("Idempotent-Replayed", "true");
  res.status(201).json({ data: await Booking.findById(bookingId) });
}

// POST /api/bookings/:id/cancel
export async function cancel(req, res) {
  res.json({ data: await Booking.cancel({ bookingId: parseId(req.params.id), userId: req.user.id }) });
}

// POST /api/bookings/:id/confirm — free bookings only (paid ones go through payment.controller.js).
export async function confirm(req, res) {
  res.json({ data: await Booking.confirm({ bookingId: parseId(req.params.id), userId: req.user.id }) });
}
