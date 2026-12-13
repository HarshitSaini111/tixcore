import * as Event from "../models/event.model.js";
import * as Organizer from "../models/organizer.model.js";
import * as CheckIn from "../models/checkin.model.js";
import { AppError } from "../middlewares/error.js";
import { parseId } from "../middlewares/validate.js";
import { detectImage, savePoster, deletePoster } from "../middlewares/upload.js";

// Controller = reads the request, calls the model, sends the response.
// The body is already checked and cleaned by validateBody (see src/schemas/event.schema.js).

export async function list(req, res) {
  const filters = req.validQuery; // checked and defaulted by validateQuery(listEvents)
  const { rows, total } = await Event.search(filters);
  res.json({
    data: rows,
    meta: { page: filters.page, limit: filters.limit, total, total_pages: Math.ceil(total / filters.limit) },
  });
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
  if (event.organizer_id !== req.user.id) throw new AppError(403, "This is not your event");
  return event;
}

export async function create(req, res) {
  // The owner comes from the token, never from the body, so nobody can create events in someone else's name.
  const event = await Event.create(req.body, req.user.id);
  res.status(201).json({ data: event });
}

export async function update(req, res) {
  const { id } = await findOwnEvent(req);
  const event = await Event.update(id, req.body);
  if (!event) throw new AppError(404, "Event not found");
  res.json({ data: event });
}

export async function remove(req, res) {
  const { id, poster_url } = await findOwnEvent(req);
  let deleted;
  try {
    deleted = await Event.remove(id);
  } catch (err) {
    // The foreign keys from bookings block the delete; that's a conflict, not a server crash.
    if (err.code === "ER_ROW_IS_REFERENCED_2") throw new AppError(409, "Event has bookings and can't be deleted");
    throw err;
  }
  if (!deleted) throw new AppError(404, "Event not found");
  await deletePoster(poster_url); // the row is gone, so the file is too
  res.status(204).end();
}

// GET /api/events/:id/attendees: names and emails, so only the event's own organizer may see them.
export async function attendees(req, res) {
  const event = await findOwnEvent(req);
  res.json({ data: await Organizer.attendees(event.id) });
}

// POST /api/events/:id/check-in { code }: scan a ticket at the door (the event's organizer only).
export async function checkIn(req, res) {
  const event = await findOwnEvent(req);
  res.json({ data: await CheckIn.checkIn(event.id, req.body.code) });
}

// PUT /api/events/:id/poster with multipart field "poster". Uploading again replaces the old one.
export async function uploadPoster(req, res) {
  const event = await findOwnEvent(req);
  if (!req.file) {
    throw new AppError(400, 'Send the image as multipart/form-data in a field named "poster"', undefined, "INVALID_UPLOAD");
  }
  const image = detectImage(req.file.buffer);
  if (!image) throw new AppError(400, "Poster must be a JPEG, PNG or WebP image", undefined, "INVALID_UPLOAD");

  // New file first, then the database, then remove the old file. If the DB update fails,
  // the new file is removed, so a failure never leaves a broken link or an orphan file.
  const url = await savePoster(req.file.buffer, image.ext);
  try {
    await Event.setPoster(event.id, url);
  } catch (err) {
    await deletePoster(url);
    throw err;
  }
  await deletePoster(event.poster_url);
  res.json({ data: await Event.findById(event.id) });
}
