import { Router } from "express";
import * as auth from "../controllers/auth.controller.js";
import { validateBody } from "../middlewares/validate.js";
import { signup, login, forgotPassword, resetPassword } from "../schemas/auth.schema.js";
import { authLimiter, loginLimiter } from "../middlewares/rate-limit.js";

const router = Router();

router.post("/signup", authLimiter, validateBody(signup), auth.signup); // POST /api/auth/signup
router.post("/login", authLimiter, validateBody(login), loginLimiter, auth.login); // POST /api/auth/login
router.post("/forgot-password", authLimiter, validateBody(forgotPassword), auth.forgotPassword);
router.post("/reset-password", authLimiter, validateBody(resetPassword), auth.resetPassword);

export default router;
