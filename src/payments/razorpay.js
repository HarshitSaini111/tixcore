import { AppError } from "../middlewares/error.js";
import { hmac, sameSignature } from "./hmac.js";

// Razorpay (https://razorpay.com/docs/payments/server-integration/nodejs/). Used when RAZORPAY_KEY_ID
// and RAZORPAY_KEY_SECRET are set; with *test* keys no real money moves. Plain fetch, no SDK:
// the three calls we need are simple HTTPS requests.
const KEY_ID = process.env.RAZORPAY_KEY_ID;
const KEY_SECRET = process.env.RAZORPAY_KEY_SECRET;
const WEBHOOK_SECRET = process.env.RAZORPAY_WEBHOOK_SECRET;
const AUTH = `Basic ${Buffer.from(`${KEY_ID}:${KEY_SECRET}`).toString("base64")}`;

async function call(path, body) {
  let res;
  try {
    res = await fetch(`https://api.razorpay.com/v1${path}`, {
      method: "POST",
      headers: { Authorization: AUTH, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000), // never hang a request on a slow gateway
    });
  } catch (err) {
    throw new AppError(502, "Payment gateway is unreachable, try again", undefined, "PAYMENT_GATEWAY_ERROR");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    console.error("[razorpay]", res.status, data?.error?.description);
    throw new AppError(502, "Payment gateway refused the request", undefined, "PAYMENT_GATEWAY_ERROR");
  }
  return data;
}

export const name = "razorpay";
export const publicConfig = () => ({ provider: "razorpay", key_id: KEY_ID }); // the key id is public; the secret never leaves the server

export async function createOrder({ amountPaise, receipt }) {
  const order = await call("/orders", { amount: amountPaise, currency: "INR", receipt });
  return { order_id: order.id };
}

// Razorpay signs "order_id|payment_id" with our key secret. Only the real gateway can produce it.
export const verifyPayment = ({ orderId, paymentId, signature }) =>
  sameSignature(hmac(KEY_SECRET, `${orderId}|${paymentId}`), signature);

// Webhooks are signed over the exact raw request body with the webhook secret.
export const verifyWebhook = (rawBody, signature) =>
  Boolean(WEBHOOK_SECRET) && sameSignature(hmac(WEBHOOK_SECRET, rawBody), signature);

export async function refund(paymentId, amountPaise) {
  const r = await call(`/payments/${encodeURIComponent(paymentId)}/refund`, { amount: amountPaise });
  return { refund_id: r.id };
}
