import { Router } from "express";
import * as events from "../controllers/event.controller.js";
import { requireAuth, requireRole } from "../middlewares/auth.js";

// Routes = which URL + HTTP method runs which controller function.
const router = Router();

router.get("/", events.list); //         GET    /api/events
router.get("/:id", events.getOne); //    GET    /api/events/1
router.get("/:id/seats", events.seats); // GET   /api/events/1/seats  (seat map)
// Reading is public. Writing needs a logged-in organizer (and, for PATCH/DELETE, the event's owner).
const organizer = [requireAuth, requireRole("organizer")];

router.post("/", organizer, events.create); //      POST   /api/events
router.patch("/:id", organizer, events.update); //  PATCH  /api/events/1  (partial update)
router.delete("/:id", organizer, events.remove); // DELETE /api/events/1

export default router;
