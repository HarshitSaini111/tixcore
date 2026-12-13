import express, { Router } from "express";
import * as payments from "../controllers/payment.controller.js";
import { requireAuth } from "../middlewares/auth.js";
import { validateBody } from "../middlewares/validate.js";
import { mockPay } from "../schemas/booking.schema.js";

const router = Router();

// Razorpay calls this server-to-server, so no login: the HMAC signature is the authentication.
router.post("/payments/razorpay/webhook", express.raw({ type: "application/json", limit: "100kb" }), payments.razorpayWebhook);
router.post("/mock-gateway/pay", requireAuth, express.json({ limit: "10kb" }), validateBody(mockPay), payments.mockPay);

export default router;
