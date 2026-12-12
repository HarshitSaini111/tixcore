import { Router } from "express";
import * as auth from "../controllers/auth.controller.js";

const router = Router();

router.post("/signup", auth.signup); // POST /api/auth/signup
router.post("/login", auth.login); //   POST /api/auth/login

export default router;
