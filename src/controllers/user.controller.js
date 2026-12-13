import * as Booking from "../models/booking.model.js";
import * as Organizer from "../models/organizer.model.js";

// Both use req.user from the token, never an id from the URL,
// so nobody can read another person's profile or bookings (that was the IDOR hole in Level 2).
export function me(req, res) {
  res.json({ data: req.user });
}

export async function myBookings(req, res) {
  res.json({ data: await Booking.findForUser(req.user.id) });
}

// The organizer's own events with sales (dashboard). The id comes from the token, as above.
export async function myEvents(req, res) {
  res.json({ data: await Organizer.eventsWithSales(req.user.id) });
}
