import { createHash, randomBytes } from "node:crypto";
import bcrypt from "bcrypt";
import { pool, transaction } from "../config/db.js";
import { sendMail } from "../config/mailer.js";
import { AppError } from "../middlewares/error.js";
import { passwordResetEmail } from "../emails/password-reset.js";

const sha256 = (s) => createHash("sha256").update(s).digest("hex");

// The link points at the website from config, NEVER at the request's Host header: an attacker could
// send a fake Host and get a real reset email that points at their own site ("host header injection").
const APP_URL = (process.env.APP_URL ?? "http://localhost:5180").replace(/\/+$/, "");

// POST /api/auth/forgot-password. Runs AFTER the response is sent (see the controller), so the
// answer and its timing are the same whether or not the email has an account.
export async function requestReset(email, { send = sendMail } = {}) {
  const [[user]] = await pool.query("SELECT id, name, email FROM users WHERE email = ?", [email]);
  if (!user) return null;
  // Someone typing a victim's email over and over shouldn't flood their inbox: one email a minute.
  const [[recent]] = await pool.query(
    "SELECT id FROM password_resets WHERE user_id = ? AND created_at > NOW() - INTERVAL 1 MINUTE", [user.id]
  );
  if (recent) return null;

  const token = randomBytes(32).toString("base64url"); // 256 bits: can't be guessed
  await pool.query(
    "INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES (?, ?, NOW() + INTERVAL 30 MINUTE)",
    [user.id, sha256(token)]
  );
  // After # : browsers never send the fragment to a server, so the token stays out of access logs.
  const link = `${APP_URL}/reset-password#token=${token}`;
  // shortcut: sent directly, not through the outbox; if SMTP is down the user just asks again.
  await send({ to: user.email, ...passwordResetEmail({ name: user.name, link }) });
  return link;
}

// POST /api/auth/reset-password { token, password }
export async function resetPassword(token, password) {
  const passwordHash = await bcrypt.hash(password, 10); // before the transaction: no lock held for 50 ms
  await transaction(async (conn) => {
    // FOR UPDATE: two requests with the same link queue up; the second sees used_at set and fails.
    const [[reset]] = await conn.query(
      `SELECT id, user_id FROM password_resets
       WHERE token_hash = ? AND used_at IS NULL AND expires_at > NOW() FOR UPDATE`,
      [sha256(token)]
    );
    if (!reset) throw new AppError(400, "This reset link is invalid or has expired. Ask for a new one.", undefined, "INVALID_RESET_TOKEN");
    // token_version + 1 logs out every existing session of this user.
    await conn.query("UPDATE users SET password_hash = ?, token_version = token_version + 1 WHERE id = ?", [passwordHash, reset.user_id]);
    // This link and any other unused link for the account stop working.
    await conn.query("UPDATE password_resets SET used_at = NOW() WHERE user_id = ? AND used_at IS NULL", [reset.user_id]);
  });
}
