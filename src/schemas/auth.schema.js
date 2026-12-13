import { string, oneOf } from "../middlewares/validate.js";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Trimmed and lower-cased, so "Neha@Example.com " and "neha@example.com" are the same account.
const email = string({ max: 255, lowercase: true, pattern: EMAIL, patternMessage: "must be a valid email address" });

// bcrypt only looks at the first 72 bytes; anything longer would be silently cut off.
function password(value) {
  if (typeof value !== "string") return { error: value === undefined ? "is required" : "must be a string" };
  if (value.length < 8 || Buffer.byteLength(value) > 72) return { error: "must be 8 to 72 characters" };
  return { value }; // never trimmed: spaces are part of the password
}

export const signup = {
  name: string({ max: 100 }),
  email,
  password,
  role: oneOf({ values: ["attendee", "organizer"], default: "attendee" }),
};

export const forgotPassword = { email };
export const resetPassword = {
  token: string({ max: 100, pattern: /^[A-Za-z0-9_-]+$/, patternMessage: "is not a valid reset token" }),
  password,
};

// Login only checks the shape. Length rules here would tell attackers the password policy for free.
export const login = {
  email: string({ lowercase: true }),
  password: (value) => (typeof value === "string" ? { value } : { error: "is required" }),
};
