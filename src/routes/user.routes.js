import { Router } from "express";
import * as users from "../controllers/user.controller.js";
import { requireAuth } from "../middlewares/auth.js";

// Everything under /api/me belongs to the logged-in user.
const router = Router();
router.use(requireAuth);

router.get("/", users.me); //                GET /api/me
router.get("/bookings", users.myBookings); // GET /api/me/bookings

export default router;
