import bcrypt from "bcrypt";
import * as User from "../models/user.model.js";
import { AppError } from "../middlewares/error.js";
import { signToken } from "../middlewares/auth.js";
import * as PasswordReset from "../models/password-reset.model.js";

// Bodies are already checked and cleaned by validateBody (see src/schemas/auth.schema.js):
// email is trimmed + lower-cased, role defaults to "attendee", unknown fields are dropped.

// Cost 10 = 2^10 rounds: about 50 ms per hash. Fast enough for a login, slow enough to make guessing expensive.
const BCRYPT_ROUNDS = 10;

// Used when the email doesn't exist, so a wrong email takes as long as a wrong password.
// Otherwise the response time would reveal which emails have accounts.
const DUMMY_HASH = await bcrypt.hash("not-a-real-password", BCRYPT_ROUNDS);

export async function signup(req, res) {
  const { name, email, password, role } = req.body;
  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  let user;
  try {
    user = await User.create({ name, email, passwordHash, role });
  } catch (err) {
    // The UNIQUE index on email catches duplicates, even two signups racing at the same moment.
    if (err.code === "ER_DUP_ENTRY") throw new AppError(409, "An account with this email already exists");
    throw err;
  }
  res.status(201).json({ data: { user, token: signToken(user) } });
}

export async function login(req, res) {
  const { email, password } = req.body;
  const found = await User.findByEmailWithHash(email);
  const ok = await bcrypt.compare(password, found?.password_hash ?? DUMMY_HASH);
  // Same message for "no such email" and "wrong password", so attackers can't discover accounts.
  if (!found || !ok) throw new AppError(401, "Invalid email or password");

  const { password_hash, token_version, ...user } = found; // eslint-disable-line no-unused-vars
  res.json({ data: { user, token: signToken(found) } });
}

// POST /api/auth/forgot-password { email }: always the same answer, so it can't be used to find out
// who has an account. The lookup and email happen after the response, so timing gives nothing away too.
export function forgotPassword(req, res) {
  res.json({ data: { message: "If an account exists for that email, a reset link is on its way." } });
  PasswordReset.requestReset(req.body.email).catch((err) => console.error("password reset email failed:", err.message));
}

// POST /api/auth/reset-password { token, password }
export async function resetPassword(req, res) {
  await PasswordReset.resetPassword(req.body.token, req.body.password);
  res.json({ data: { message: "Password changed. Sign in with your new password." } });
}
