import * as Payment from "../models/payment.model.js";
import { provider } from "../payments/index.js";
import { parseId } from "../middlewares/validate.js";
import { AppError } from "../middlewares/error.js";

// POST /api/bookings/:id/payment → the order the browser opens the checkout with
export async function createOrder(req, res) {
  res.status(201).json({ data: await Payment.createOrder({ bookingId: parseId(req.params.id), userId: req.user.id }) });
}

// POST /api/bookings/:id/payment/verify { order_id, payment_id, signature }
export async function verify(req, res) {
  const { order_id: orderId, payment_id: paymentId, signature } = req.body;
  const booking = await Payment.capture({ bookingId: parseId(req.params.id), userId: req.user.id, orderId, paymentId, signature });
  res.json({ data: booking });
}

// POST /api/payments/razorpay/webhook (raw body: the signature is over the exact bytes Razorpay sent)
export async function razorpayWebhook(req, res) {
  if (provider.name !== "razorpay" || !provider.verifyWebhook(req.body, req.get("x-razorpay-signature"))) {
    throw new AppError(400, "Invalid webhook signature", undefined, "INVALID_SIGNATURE");
  }
  const event = JSON.parse(req.body.toString("utf8"));
  const payment = event.payload?.payment?.entity;
  if (event.event === "payment.captured" && payment?.order_id) {
    await Payment.captureFromWebhook({ orderId: payment.order_id, paymentId: payment.id });
  }
  res.json({ ok: true }); // 2xx, or Razorpay keeps retrying
}

// POST /api/mock-gateway/pay: the mock gateway's "card page"
export async function mockPay(req, res) {
  if (provider.name !== "mock") throw new AppError(404, "Not found");
  const { order_id: orderId, card_number: cardNumber, expiry, cvc } = req.body;
  res.json({ data: await Payment.mockPay({ orderId, cardNumber, expiry, cvc }) });
}
