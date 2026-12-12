import { AppError } from "./error.js";

// A tiny validation layer, no library needed.
// A schema is { field: rule }. A rule takes the raw value and returns { value } (cleaned) or { error }.
// validateBody(schema) checks req.body, collects every problem at once, and replaces req.body
// with only the fields the schema knows: anything extra (id, organizer_id, role tricks…) is dropped.

export function validateBody(schema) {
  return (req, res, next) => {
    const body = req.body;
    if (body === null || typeof body !== "object" || Array.isArray(body)) {
      throw new AppError(400, "Request body must be a JSON object", undefined, "INVALID_BODY");
    }
    const clean = {};
    const errors = [];
    for (const [field, rule] of Object.entries(schema)) {
      const result = rule(body[field]);
      if (result.error) errors.push({ field, message: result.error });
      else if (result.value !== undefined) clean[field] = result.value;
    }
    if (errors.length) throw new AppError(400, "Validation failed", errors, "VALIDATION_FAILED");
    req.body = clean;
    next();
  };
}

// Route ids: "12" → 12; "abc", "0", "1.5" → 400.
export function parseId(raw) {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) throw new AppError(400, "id must be a positive integer", undefined, "INVALID_ID");
  return id;
}

// ---------- Rules ----------
// Every rule accepts { required = true, nullable = false, default }.

function rule(check) {
  return (opts = {}) =>
    (value) => {
      if (value === undefined) {
        if (opts.default !== undefined) return { value: opts.default };
        return opts.required === false ? {} : { error: "is required" };
      }
      if (value === null && opts.nullable) return { value: null };
      return check(value, opts);
    };
}

// Strings are trimmed first, so "   " counts as empty.
export const string = rule((v, { min = 1, max, lowercase = false, pattern, patternMessage }) => {
  if (typeof v !== "string") return { error: "must be a string" };
  let value = v.trim();
  if (lowercase) value = value.toLowerCase();
  if (value.length < min) return { error: min === 1 ? "must not be empty" : `must be at least ${min} characters` };
  if (max && value.length > max) return { error: `must be at most ${max} characters` };
  if (pattern && !pattern.test(value)) return { error: patternMessage ?? "has an invalid format" };
  return { value };
});

export const integer = rule((v, { min, max }) => {
  if (!Number.isInteger(v) || v < min || v > max) return { error: `must be a whole number between ${min} and ${max}` };
  return { value: v };
});

// Money: a JSON number, 0..max, at most 2 decimals (9.999 would be silently rounded by MySQL).
export const money = rule((v, { max }) => {
  const twoDecimals = typeof v === "number" && Math.abs(v * 100 - Math.round(v * 100)) < 1e-6;
  if (!(typeof v === "number" && v >= 0 && v <= max && twoDecimals)) {
    return { error: `must be a number between 0 and ${max} with at most 2 decimals` };
  }
  return { value: v };
});

export const oneOf = rule((v, { values }) =>
  values.includes(v) ? { value: v } : { error: `must be one of: ${values.join(", ")}` }
);

// "2027-01-20 19:00", "2027-01-20 19:00:00" or the same with a "T".
const DATETIME = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/;
export const dateTime = rule((v, { future = false }) => {
  const m = typeof v === "string" && DATETIME.exec(v);
  const [y, mo, d, h, mi, s] = m ? m.slice(1).map((part) => Number(part ?? 0)) : [];
  const date = m && new Date(y, mo - 1, d, h, mi, s);
  // JS quietly turns Feb 30 into Mar 2; if the parts changed, the date doesn't exist.
  const real =
    date && date.getFullYear() === y && date.getMonth() === mo - 1 && date.getDate() === d &&
    date.getHours() === h && date.getMinutes() === mi && date.getSeconds() === s;
  if (!real) return { error: "must be a real date like 2027-01-20 19:00:00" };
  if (future && date <= new Date()) return { error: "must be in the future" };
  return { value: v };
});

// For fields a client must not send on this route (e.g. total_seats on PATCH).
export const forbidden = (message) => (value) => (value === undefined ? {} : { error: message });
