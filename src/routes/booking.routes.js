import { Router } from "express";
import * as bookings from "../controllers/booking.controller.js";
import * as payments from "../controllers/payment.controller.js";
import { requireAuth } from "../middlewares/auth.js";
import { validateBody } from "../middlewares/validate.js";
import { verifyPayment } from "../schemas/booking.schema.js";

const router = Router();

router.post("/:id/confirm", requireAuth, bookings.confirm); // POST /api/bookings/5/confirm  (free bookings)
router.post("/:id/payment", requireAuth, payments.createOrder); // start paying: get a gateway order
router.post("/:id/payment/verify", requireAuth, validateBody(verifyPayment), payments.verify); // finish paying
router.post("/:id/cancel", requireAuth, bookings.cancel); //   POST /api/bookings/5/cancel

export default router;
