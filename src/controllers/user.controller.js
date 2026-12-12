import * as User from "../models/user.model.js";
import { AppError } from "../middlewares/error.js";

function parseId(raw) {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) throw new AppError(400, "User id must be a positive integer");
  return id;
}

// Level 3 replaces the :id in the URL with the logged-in user, so nobody can read someone else's bookings.
export async function bookings(req, res) {
  const id = parseId(req.params.id);
  const user = await User.findById(id);
  if (!user) throw new AppError(404, "User not found");
  res.json({ data: { user, bookings: await User.findBookings(id) } });
}
