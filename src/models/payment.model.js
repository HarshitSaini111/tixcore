import { pool, transaction } from "../config/db.js";
import { AppError } from "../middlewares/error.js";
import { provider } from "../payments/index.js";
import * as mockGateway from "../payments/mock.js";
import { findOwn, findById, closedError, confirmLocked } from "./booking.model.js";

// How a payment flows (same for Razorpay and the mock gateway):
//  1. createOrder: the server asks the gateway for an "order" with the amount from OUR database.
//     The browser never decides the price.
//  2. The browser pays on the gateway's checkout. The gateway returns payment_id + a signature.
//  3. capture: the server re-computes the signature with a secret only it and the gateway know.
//     A match proves the gateway really took this payment for this order; then the booking is confirmed.

const view = (order) => ({
  ...provider.publicConfig(),
  order_id: order.order_id,
  amount_paise: order.amount_paise,
  currency: order.currency,
});

// POST /api/bookings/:id/payment. Calling it again returns the same order (one order per booking).
export async function createOrder({ bookingId, userId }) {
  const booking = await findOwn(bookingId, userId);
  if (booking.status === "confirmed") throw new AppError(409, "This booking is already paid", undefined, "ALREADY_PAID");
  if (booking.status !== "pending") throw closedError(booking.status);
  // total_amount is DECIMAL(10,2) like "2998.50"; as whole paise there's nothing left to round.
  const amountPaise = Math.round(Number(booking.total_amount) * 100);
  if (amountPaise === 0) {
    throw new AppError(400, "This booking is free: confirm it with POST /api/bookings/:id/confirm", undefined, "NO_PAYMENT_NEEDED");
  }

  const [[existing]] = await pool.query("SELECT * FROM payment_orders WHERE booking_id = ?", [bookingId]);
  if (existing) return view(existing);
  const { order_id } = await provider.createOrder({ amountPaise, receipt: `booking_${bookingId}` });
  // Two clicks at once can both get here; the UNIQUE key keeps one order, the other is just unused.
  await pool.query(
    "INSERT IGNORE INTO payment_orders (booking_id, provider, order_id, amount_paise) VALUES (?, ?, ?, ?)",
    [bookingId, provider.name, order_id, amountPaise]
  );
  const [[order]] = await pool.query("SELECT * FROM payment_orders WHERE booking_id = ?", [bookingId]);
  return view(order);
}

// POST /api/bookings/:id/payment/verify { order_id, payment_id, signature }
export async function capture({ bookingId, userId, orderId, paymentId, signature }) {
  if (!provider.verifyPayment({ orderId, paymentId, signature })) {
    throw new AppError(400, "Payment signature is invalid", undefined, "INVALID_SIGNATURE");
  }
  await findOwn(bookingId, userId);
  const [[order]] = await pool.query("SELECT * FROM payment_orders WHERE order_id = ? AND booking_id = ?", [orderId, bookingId]);
  if (!order) throw new AppError(404, "Payment order not found");
  return settle(order, paymentId);
}

// Razorpay webhook: the same settlement, for when the browser closed before calling verify.
export async function captureFromWebhook({ orderId, paymentId }) {
  const [[order]] = await pool.query("SELECT * FROM payment_orders WHERE order_id = ?", [orderId]);
  if (!order) return null; // not one of ours (or already deleted): nothing to do
  return settle(order, paymentId).catch((err) => (err instanceof AppError ? null : Promise.reject(err)));
}

// The one place a payment turns into a confirmed booking, or into a refund.
async function settle(order, paymentId) {
  const outcome = await transaction(async (conn) => {
    // One settlement per order at a time: verify calls, webhooks and cancels all queue up here.
    await conn.query("SELECT id FROM payment_orders WHERE id = ? FOR UPDATE", [order.id]);

    // Seen this payment before (retried verify, or verify + webhook): same answer, no second effect.
    const [[seen]] = await conn.query("SELECT status, reason FROM payments WHERE payment_id = ?", [paymentId]);
    if (seen) return seen.reason ?? "confirmed";

    const [[already]] = await conn.query("SELECT id FROM payments WHERE order_id = ? AND status = 'captured'", [order.order_id]);
    const [[booking]] = await conn.query("SELECT user_id FROM bookings WHERE id = ?", [order.booking_id]);
    let reason = null;
    if (already) reason = "duplicate"; // paid twice (double click, two tabs): keep one, refund this one
    else if (!(await confirmLocked(conn, order.booking_id, booking.user_id))) {
      const [[now]] = await conn.query("SELECT status FROM bookings WHERE id = ?", [order.booking_id]);
      reason = now.status === "cancelled" ? "cancelled" : "hold_expired"; // money arrived too late
    }

    if (reason) {
      // shortcut: the gateway is called inside the transaction (simple, and a failed refund rolls
      // everything back so it can be retried); at high volume, queue refunds like emails instead.
      const { refund_id } = await provider.refund(paymentId, order.amount_paise);
      await conn.query(
        "INSERT INTO payments (order_id, payment_id, status, reason, refund_id) VALUES (?, ?, 'refunded', ?, ?)",
        [order.order_id, paymentId, reason, refund_id]
      );
      return reason;
    }
    await conn.query("INSERT INTO payments (order_id, payment_id, status) VALUES (?, ?, 'captured')", [order.order_id, paymentId]);
    return "confirmed";
  });

  if (outcome === "confirmed" || outcome === "duplicate") return findById(order.booking_id);
  throw new AppError(
    409,
    outcome === "cancelled"
      ? "This booking was cancelled, so your payment was refunded"
      : "The 10-minute hold ran out before the payment arrived, so it was refunded",
    { refunded: true },
    outcome === "cancelled" ? "ALREADY_CANCELLED" : "HOLD_EXPIRED"
  );
}

// Called by cancel() inside its transaction: give back every captured payment of the booking.
export async function refundCaptured(conn, bookingId, reason) {
  const [rows] = await conn.query(
    `SELECT p.id, p.payment_id, o.amount_paise FROM payment_orders o
     JOIN payments p ON p.order_id = o.order_id
     WHERE o.booking_id = ? AND p.status = 'captured'`,
    [bookingId]
  );
  for (const p of rows) {
    const { refund_id } = await provider.refund(p.payment_id, p.amount_paise);
    await conn.query("UPDATE payments SET status = 'refunded', reason = ?, refund_id = ? WHERE id = ?", [reason, refund_id, p.id]);
  }
}

// ---------- The mock gateway's card page ----------

// Published test cards, like real gateways have. Nothing here is stored or logged.
const DECLINED = "4000000000000002";
const luhn = (digits) =>
  [...digits].reverse().reduce((sum, ch, i) => {
    let d = Number(ch);
    if (i % 2) d = d * 2 > 9 ? d * 2 - 9 : d * 2;
    return sum + d;
  }, 0) % 10 === 0;

export async function mockPay({ orderId, cardNumber, expiry, cvc }) {
  const digits = cardNumber.replace(/[\s-]/g, "");
  const [mm, yy] = expiry.split("/").map(Number);
  const errors = [];
  if (!/^\d{12,19}$/.test(digits) || !luhn(digits)) errors.push({ field: "card_number", message: "is not a valid card number" });
  if (!(mm >= 1 && mm <= 12) || new Date(2000 + yy, mm) <= new Date()) errors.push({ field: "expiry", message: "must be a future MM/YY" });
  if (!/^\d{3,4}$/.test(cvc)) errors.push({ field: "cvc", message: "must be 3 or 4 digits" });
  if (errors.length) throw new AppError(400, "Check your card details", errors, "VALIDATION_FAILED");

  const [[order]] = await pool.query("SELECT order_id FROM payment_orders WHERE order_id = ? AND provider = 'mock'", [orderId]);
  if (!order) throw new AppError(404, "Payment order not found");
  const [[paid]] = await pool.query("SELECT id FROM payments WHERE order_id = ? AND status = 'captured'", [orderId]);
  if (paid) throw new AppError(409, "This order is already paid", undefined, "ORDER_ALREADY_PAID");
  if (digits === DECLINED) throw new AppError(402, "Your card was declined (test card)", undefined, "CARD_DECLINED");

  const paymentId = mockGateway.newPaymentId();
  return { order_id: orderId, payment_id: paymentId, signature: mockGateway.signPayment(orderId, paymentId) };
}
