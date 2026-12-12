import { Router } from "express";
import * as auth from "../controllers/auth.controller.js";
import { validateBody } from "../middlewares/validate.js";
import { signup, login } from "../schemas/auth.schema.js";

const router = Router();

router.post("/signup", validateBody(signup), auth.signup); // POST /api/auth/signup
router.post("/login", validateBody(login), auth.login); //    POST /api/auth/login

export default router;
