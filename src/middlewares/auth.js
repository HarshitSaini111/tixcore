import jwt from "jsonwebtoken";
import * as User from "../models/user.model.js";
import { AppError } from "./error.js";

// Anyone with this secret can mint a valid token for any user, so it must be long, random and only in .env.
const SECRET = process.env.JWT_SECRET;
if (!SECRET || SECRET.length < 32) {
  throw new Error("JWT_SECRET must be set in .env and be at least 32 characters");
}
const ALGORITHM = "HS256";

export function signToken(user) {
  // Only the user id goes in: a JWT is signed, not encrypted, so anyone can read what's inside.
  // ver = the user's token_version now; a password reset bumps it and this token stops working.
  return jwt.sign({ ver: user.token_version ?? 0 }, SECRET, { subject: String(user.id), expiresIn: "1h", algorithm: ALGORITHM });
}

// Reads "Authorization: Bearer <token>", checks it, and puts the user on req.user.
export async function requireAuth(req, res, next) {
  const [scheme, token] = (req.get("authorization") ?? "").split(" ");
  if (scheme !== "Bearer" || !token) throw new AppError(401, "Login required");

  let payload;
  try {
    // Pinning the algorithm blocks tokens that claim "alg: none" or another algorithm.
    payload = jwt.verify(token, SECRET, { algorithms: [ALGORITHM] });
  } catch {
    throw new AppError(401, "Invalid or expired token");
  }

  // Look the user up on every request, so a deleted user or a changed role takes effect immediately.
  const found = await User.findForAuth(Number(payload.sub));
  // Wrong version = issued before the last password reset (logged out everywhere).
  if (!found || (payload.ver ?? 0) !== found.token_version) throw new AppError(401, "Invalid or expired token");
  const { token_version, ...user } = found; // eslint-disable-line no-unused-vars
  req.user = user;
  next();
}

// Use after requireAuth: requireRole("organizer")
export function requireRole(role) {
  return (req, res, next) => {
    if (req.user.role !== role) throw new AppError(403, `Only ${role}s can do this`);
    next();
  };
}
