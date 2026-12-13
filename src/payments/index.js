import * as mock from "./mock.js";
import * as razorpay from "./razorpay.js";

// Razorpay when its keys are configured, otherwise the built-in mock gateway.
export const provider = process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET ? razorpay : mock;
