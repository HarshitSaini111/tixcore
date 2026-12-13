import { arrayOf, integer, string } from "../middlewares/validate.js";

// POST /api/events/:id/bookings  { "seat_numbers": [12, 13] }
export const createBooking = {
  // At most 10 seats per booking, so one person can't lock a whole hall in one request.
  seat_numbers: arrayOf({ item: integer({ min: 1, max: 100_000 }), max: 10, unique: true }),
};

// POST /api/bookings/:id/payment/verify: what the gateway's checkout handed the browser.
const gatewayId = string({ max: 64, pattern: /^[A-Za-z0-9_-]+$/, patternMessage: "is not a valid id" });
export const verifyPayment = {
  order_id: gatewayId,
  payment_id: gatewayId,
  signature: string({ max: 128, pattern: /^[a-f0-9]+$/, patternMessage: "must be hex" }),
};

// POST /api/mock-gateway/pay (test gateway only)
export const mockPay = {
  order_id: gatewayId,
  card_number: string({ max: 23 }),
  expiry: string({ max: 5, pattern: /^\d{2}\/\d{2}$/, patternMessage: "must be MM/YY" }),
  cvc: string({ max: 4 }),
};
