import * as Booking from "../models/booking.model.js";

// Both use req.user from the token, never an id from the URL,
// so nobody can read another person's profile or bookings (that was the IDOR hole in Level 2).
export function me(req, res) {
  res.json({ data: req.user });
}

export async function myBookings(req, res) {
  res.json({ data: await Booking.findForUser(req.user.id) });
}
