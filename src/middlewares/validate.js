import { AppError } from "./error.js";

// A tiny validation layer, no library needed.
// A schema is { field: rule }. A rule takes the raw value and returns { value } (cleaned) or { error }.
// Every problem is collected at once, and only the fields the schema knows are kept:
// anything extra (id, organizer_id, role tricks…) is dropped.

function check(schema, input) {
  const clean = {};
  const errors = [];
  for (const [field, rule] of Object.entries(schema)) {
    const result = rule(input[field]);
    if (result.error) errors.push({ field, message: result.error });
    else if (result.value !== undefined) clean[field] = result.value;
  }
  if (errors.length) throw new AppError(400, "Validation failed", errors, "VALIDATION_FAILED");
  return clean;
}

// Checks req.body and replaces it with the cleaned copy.
export function validateBody(schema) {
  return (req, res, next) => {
    const body = req.body;
    if (body === null || typeof body !== "object" || Array.isArray(body)) {
      throw new AppError(400, "Request body must be a JSON object", undefined, "INVALID_BODY");
    }
    req.body = check(schema, body);
    next();
  };
}

// Checks the URL query (?city=Delhi&page=2) and puts the cleaned copy on req.validQuery.
// (Express 5 makes req.query read-only, so it can't be replaced.)
export function validateQuery(schema) {
  return (req, res, next) => {
    // "?city=" usually means "no filter", so empty values count as not sent.
    const input = Object.fromEntries(Object.entries(req.query).filter(([, v]) => v !== ""));
    req.validQuery = check(schema, input);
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

// Query strings are always text, so { coerce: true } accepts "20" as 20 (but not "20abc" or "2e1").
const coerceNumber = (v, coerce) => (coerce && typeof v === "string" && /^\d+(\.\d+)?$/.test(v) ? Number(v) : v);

export const integer = rule((raw, { min, max, coerce }) => {
  const v = coerceNumber(raw, coerce);
  if (!Number.isInteger(v) || v < min || v > max) return { error: `must be a whole number between ${min} and ${max}` };
  return { value: v };
});

// Money: a JSON number, 0..max, at most 2 decimals (9.999 would be silently rounded by MySQL).
export const money = rule((raw, { max, coerce }) => {
  const v = coerceNumber(raw, coerce);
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

// A calendar date "2027-01-20" (checked to really exist).
export const date = rule((v) => {
  const m = typeof v === "string" && /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  const d = m && new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const real = d && d.getFullYear() === Number(m[1]) && d.getMonth() === Number(m[2]) - 1 && d.getDate() === Number(m[3]);
  return real ? { value: v } : { error: "must be a real date like 2027-01-20" };
});

// A list where every item passes `item`, e.g. arrayOf({ item: integer({ min: 1, max: 9 }), max: 10, unique: true }).
export const arrayOf = rule((v, { item, min = 1, max, unique = false }) => {
  if (!Array.isArray(v)) return { error: "must be a list" };
  if (v.length < min || v.length > max) return { error: `must have ${min} to ${max} items` };
  const value = [];
  for (const [i, raw] of v.entries()) {
    const result = item(raw);
    if (result.error) return { error: `item ${i + 1} ${result.error}` };
    value.push(result.value);
  }
  if (unique && new Set(value).size !== value.length) return { error: "must not contain duplicates" };
  return { value };
});

// For fields a client must not send on this route (e.g. total_seats on PATCH).
export const forbidden = (message) => (value) => (value === undefined ? {} : { error: message });
