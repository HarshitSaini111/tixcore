import * as Event from "../models/event.model.js";
import { AppError } from "../middlewares/error.js";

// Controller = reads the request, checks it, calls the model, sends the response.

function parseId(raw) {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) throw new AppError(400, "Event id must be a positive integer");
  return id;
}

// Limits mirror the column types in db/schema.sql, so anything that passes here also fits in MySQL.
// Without them, bad input reaches the database and comes back as a 500 instead of a 400.
const TEXT_LIMITS = { title: 150, venue: 150, city: 80 }; // VARCHAR sizes
const MAX_DESCRIPTION = 5000;
const MAX_SEATS = 100_000;
const MAX_PRICE = 99_999_999.99; // largest value DECIMAL(10,2) can hold

// Accepts "2027-01-20 19:00", "2027-01-20 19:00:00" or the same with a "T". Returns a Date or null.
const DATETIME = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/;
function parseDateTime(value) {
  const m = typeof value === "string" && DATETIME.exec(value);
  if (!m) return null;
  const [y, mo, d, h, mi, s] = m.slice(1).map((part) => Number(part ?? 0));
  const date = new Date(y, mo - 1, d, h, mi, s);
  // JS quietly turns Feb 30 into Mar 2; if the parts changed, the date doesn't exist.
  const same =
    date.getFullYear() === y && date.getMonth() === mo - 1 && date.getDate() === d &&
    date.getHours() === h && date.getMinutes() === mi && date.getSeconds() === s;
  return same ? date : null;
}

// Basic checks for now. Level 4 replaces this with a proper validation layer.
function validate(body, { partial }) {
  const errors = [];
  const has = (f) => body[f] !== undefined;
  const required = ["title", "venue", "city", "starts_at", "total_seats"];

  if (!partial) for (const f of required) if (!has(f)) errors.push(`${f} is required`);
  if (partial && has("total_seats")) errors.push("total_seats can't be changed after the event is created");

  for (const [f, max] of Object.entries(TEXT_LIMITS)) {
    if (!has(f)) continue;
    if (typeof body[f] !== "string" || !body[f].trim()) errors.push(`${f} must be a non-empty string`);
    else if (body[f].length > max) errors.push(`${f} must be at most ${max} characters`);
  }
  if (has("description") && body.description !== null) {
    if (typeof body.description !== "string") errors.push("description must be a string or null");
    else if (body.description.length > MAX_DESCRIPTION) {
      errors.push(`description must be at most ${MAX_DESCRIPTION} characters`);
    }
  }
  if (has("starts_at")) {
    const date = parseDateTime(body.starts_at);
    if (!date) errors.push("starts_at must be a real date like 2027-01-20 19:00:00");
    else if (date <= new Date()) errors.push("starts_at must be in the future");
  }
  if (has("total_seats")) {
    const n = body.total_seats;
    if (!(Number.isInteger(n) && n > 0 && n <= MAX_SEATS)) {
      errors.push(`total_seats must be a whole number between 1 and ${MAX_SEATS}`);
    }
  }
  if (has("price")) {
    const p = body.price;
    const twoDecimals = typeof p === "number" && Math.abs(p * 100 - Math.round(p * 100)) < 1e-6;
    if (!(typeof p === "number" && p >= 0 && p <= MAX_PRICE && twoDecimals)) {
      errors.push(`price must be a number between 0 and ${MAX_PRICE} with at most 2 decimals`);
    }
  }

  if (errors.length) throw new AppError(400, "Validation failed", errors);
}

export async function list(req, res) {
  res.json({ data: await Event.findAll() });
}

export async function getOne(req, res) {
  const event = await Event.findById(parseId(req.params.id));
  if (!event) throw new AppError(404, "Event not found");
  res.json({ data: event });
}

export async function seats(req, res) {
  const id = parseId(req.params.id);
  const event = await Event.findById(id);
  if (!event) throw new AppError(404, "Event not found");
  const seats = await Event.findSeats(id);
  res.json({
    data: { event_id: id, total_seats: event.total_seats, available_seats: event.available_seats, seats },
  });
}

// Loads the event and checks the logged-in organizer owns it: 404 if it doesn't exist, 403 if it isn't theirs.
async function findOwnEvent(req) {
  const event = await Event.findById(parseId(req.params.id));
  if (!event) throw new AppError(404, "Event not found");
  if (event.organizer_id !== req.user.id) throw new AppError(403, "You can only change your own events");
  return event;
}

export async function create(req, res) {
  const body = req.body ?? {};
  validate(body, { partial: false });
  // The owner comes from the token, never from the body, so nobody can create events in someone else's name.
  const event = await Event.create(body, req.user.id);
  res.status(201).json({ data: event });
}

export async function update(req, res) {
  const { id } = await findOwnEvent(req);
  const body = req.body ?? {};
  validate(body, { partial: true });
  const event = await Event.update(id, body);
  if (!event) throw new AppError(404, "Event not found");
  res.json({ data: event });
}

export async function remove(req, res) {
  const { id } = await findOwnEvent(req);
  let deleted;
  try {
    deleted = await Event.remove(id);
  } catch (err) {
    // The foreign keys from bookings block the delete; that's a conflict, not a server crash.
    if (err.code === "ER_ROW_IS_REFERENCED_2") throw new AppError(409, "Event has bookings and can't be deleted");
    throw err;
  }
  if (!deleted) throw new AppError(404, "Event not found");
  res.status(204).end();
}
