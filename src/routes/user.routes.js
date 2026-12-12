import { Router } from "express";
import * as users from "../controllers/user.controller.js";

const router = Router();

router.get("/:id/bookings", users.bookings); // GET /api/users/1/bookings

export default router;
