import { string, integer, money, dateTime, forbidden } from "../middlewares/validate.js";

// Limits mirror the column types in db/schema.sql, so anything that passes here also fits in MySQL.
// Without them, bad input reaches the database and comes back as a 500 instead of a 400.
const fields = (required) => ({
  title: string({ max: 150, required }), // VARCHAR(150)
  description: string({ max: 5000, required: false, nullable: true }),
  venue: string({ max: 150, required }),
  city: string({ max: 80, required }),
  starts_at: dateTime({ future: true, required }),
  total_seats: integer({ min: 1, max: 100_000, required }),
  price: money({ max: 99_999_999.99, required: false }), // largest DECIMAL(10,2)
});

export const createEvent = fields(true);

// PATCH: every field optional, but total_seats is fixed because the seats already exist as rows.
export const updateEvent = {
  ...fields(false),
  total_seats: forbidden("can't be changed after the event is created"),
};
