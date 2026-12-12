import { Router } from "express";
import * as events from "../controllers/event.controller.js";

// Routes = which URL + HTTP method runs which controller function.
const router = Router();

router.get("/", events.list); //         GET    /api/events
router.get("/:id", events.getOne); //    GET    /api/events/1
router.get("/:id/seats", events.seats); // GET   /api/events/1/seats  (seat map)
router.post("/", events.create); //      POST   /api/events
router.patch("/:id", events.update); //  PATCH  /api/events/1  (partial update)
router.delete("/:id", events.remove); // DELETE /api/events/1

export default router;
