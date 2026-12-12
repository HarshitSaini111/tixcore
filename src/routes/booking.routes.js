import { Router } from "express";
import * as bookings from "../controllers/booking.controller.js";
import { requireAuth } from "../middlewares/auth.js";

const router = Router();

router.post("/:id/confirm", requireAuth, bookings.confirm); // POST /api/bookings/5/confirm  (pay)
router.post("/:id/cancel", requireAuth, bookings.cancel); //   POST /api/bookings/5/cancel

export default router;
