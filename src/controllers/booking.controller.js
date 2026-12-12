import * as Booking from "../models/booking.model.js";
import { parseId } from "../middlewares/validate.js";

// POST /api/events/:id/bookings  { "seat_numbers": [12, 13] }
export async function create(req, res) {
  const bookingId = await Booking.create({
    userId: req.user.id, // from the token: you can only book for yourself
    eventId: parseId(req.params.id),
    seatNumbers: req.body.seat_numbers,
  });
  res.status(201).json({ data: await Booking.findById(bookingId) });
}

// POST /api/bookings/:id/cancel
export async function cancel(req, res) {
  res.json({ data: await Booking.cancel({ bookingId: parseId(req.params.id), userId: req.user.id }) });
}
