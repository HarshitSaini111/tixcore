import { randomBytes } from "node:crypto";
import { hmac, sameSignature } from "./hmac.js";

// A pretend payment gateway that behaves like Razorpay: orders, payments signed with a secret the
// browser never sees, and refunds. Lets the whole payment flow run (and be tested) with no account.
// Its "card page" is POST /api/mock-gateway/pay (src/routes/mock-gateway.routes.js).

const SECRET = hmac(process.env.JWT_SECRET, "tixcore-mock-gateway"); // derived, so no extra setting
const id = (prefix) => `${prefix}_mock_${randomBytes(10).toString("base64url")}`;

export const name = "mock";
export const publicConfig = () => ({ provider: "mock" });

export async function createOrder() {
  return { order_id: id("order") };
}

// What the gateway hands the browser after a successful card payment.
export const signPayment = (orderId, paymentId) => hmac(SECRET, `${orderId}|${paymentId}`);
export const newPaymentId = () => id("pay");

export const verifyPayment = ({ orderId, paymentId, signature }) =>
  sameSignature(signPayment(orderId, paymentId), signature);

export async function refund() {
  return { refund_id: id("rfnd") };
}
