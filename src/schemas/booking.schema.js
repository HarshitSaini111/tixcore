import { arrayOf, integer } from "../middlewares/validate.js";

// POST /api/events/:id/bookings  { "seat_numbers": [12, 13] }
export const createBooking = {
  // At most 10 seats per booking, so one person can't lock a whole hall in one request.
  seat_numbers: arrayOf({ item: integer({ min: 1, max: 100_000 }), max: 10, unique: true }),
};
