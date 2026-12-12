import bcrypt from "bcrypt";
import * as User from "../models/user.model.js";
import { AppError } from "../middlewares/error.js";
import { signToken } from "../middlewares/auth.js";

// Cost 10 = 2^10 rounds: about 50 ms per hash. Fast enough for a login, slow enough to make guessing expensive.
const BCRYPT_ROUNDS = 10;
const ROLES = ["attendee", "organizer"];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Used when the email doesn't exist, so a wrong email takes as long as a wrong password.
// Otherwise the response time would reveal which emails have accounts.
const DUMMY_HASH = await bcrypt.hash("not-a-real-password", BCRYPT_ROUNDS);

const normalizeEmail = (email) => (typeof email === "string" ? email.trim().toLowerCase() : email);

export async function signup(req, res) {
  const { name, password, role = "attendee" } = req.body ?? {};
  const email = normalizeEmail(req.body?.email);
  const errors = [];

  if (typeof name !== "string" || !name.trim() || name.length > 100) errors.push("name must be 1 to 100 characters");
  if (typeof email !== "string" || !EMAIL.test(email) || email.length > 255) errors.push("email must be a valid email address");
  // bcrypt only looks at the first 72 bytes; anything longer would be silently cut off.
  if (typeof password !== "string" || password.length < 8 || Buffer.byteLength(password) > 72) {
    errors.push("password must be 8 to 72 characters");
  }
  if (!ROLES.includes(role)) errors.push(`role must be one of: ${ROLES.join(", ")}`);
  if (errors.length) throw new AppError(400, "Validation failed", errors);

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  let user;
  try {
    user = await User.create({ name: name.trim(), email, passwordHash, role });
  } catch (err) {
    // The UNIQUE index on email catches duplicates, even two signups racing at the same moment.
    if (err.code === "ER_DUP_ENTRY") throw new AppError(409, "An account with this email already exists");
    throw err;
  }
  res.status(201).json({ data: { user, token: signToken(user) } });
}

export async function login(req, res) {
  const email = normalizeEmail(req.body?.email);
  const { password } = req.body ?? {};
  if (typeof email !== "string" || typeof password !== "string") {
    throw new AppError(400, "Validation failed", ["email and password are required"]);
  }

  const found = await User.findByEmailWithHash(email);
  const ok = await bcrypt.compare(password, found?.password_hash ?? DUMMY_HASH);
  // Same message for "no such email" and "wrong password", so attackers can't discover accounts.
  if (!found || !ok) throw new AppError(401, "Invalid email or password");

  const { password_hash, ...user } = found; // eslint-disable-line no-unused-vars
  res.json({ data: { user, token: signToken(user) } });
}
