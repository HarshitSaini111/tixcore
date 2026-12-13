import { Router } from "express";
import * as events from "../controllers/event.controller.js";
import { requireAuth, requireRole } from "../middlewares/auth.js";
import { validateBody, validateQuery } from "../middlewares/validate.js";
import { createEvent, updateEvent, listEvents, checkIn } from "../schemas/event.schema.js";
import { posterUpload } from "../middlewares/upload.js";
import * as bookings from "../controllers/booking.controller.js";
import { createBooking } from "../schemas/booking.schema.js";
import { bookingLimiter } from "../middlewares/rate-limit.js";

// Routes = which URL + HTTP method runs which controller function.
const router = Router();

router.get("/", validateQuery(listEvents), events.list); // GET /api/events?city=Delhi&page=2
router.get("/:id", events.getOne); //    GET    /api/events/1
router.get("/:id/seats", events.seats); // GET   /api/events/1/seats  (seat map)
// Reading is public. Writing needs a logged-in organizer (and, for PATCH/DELETE, the event's owner).
const organizer = [requireAuth, requireRole("organizer")];

// Middlewares run left to right: who are you → are you allowed → is the body valid → do it.
router.post("/", organizer, validateBody(createEvent), events.create); //      POST  /api/events
router.patch("/:id", organizer, validateBody(updateEvent), events.update); //  PATCH /api/events/1
router.delete("/:id", organizer, events.remove); // DELETE /api/events/1
router.get("/:id/attendees", organizer, events.attendees); //   GET /api/events/1/attendees (owner only)
router.post("/:id/check-in", organizer, validateBody(checkIn), events.checkIn); // POST /api/events/1/check-in { code }
router.put("/:id/poster", organizer, posterUpload, events.uploadPoster); // PUT /api/events/1/poster (multipart)

// Any logged-in user can book seats.
router.post("/:id/bookings", requireAuth, bookingLimiter, validateBody(createBooking), bookings.create); // POST /api/events/1/bookings

export default router;
