# TixCore

A ticket-booking backend (think BookMyShow) built to answer one hard question:
**how do you sell the last seat to exactly one person when hundreds try at once?**

Built level by level, each level adding one backend concept on top of the last.

**Stack:** Node.js · Express 5 · MySQL 8.4 · Docker

## Run it

Needs Node 22+ and Docker.

```bash
cp .env.example .env     # then set real passwords in .env
npm install
npm run db               # starts MySQL in Docker on port 3307 and creates the tables
npm run db:reset         # wipes the dev database and rebuilds it from db/schema.sql
npm run dev              # API on http://localhost:4000, restarts on file save
npm test                 # resets the separate tixcore_test database, then runs the tests
```

## API

| Method | Endpoint | What it does |
|---|---|---|
| GET | `/health` | API and database are up |
| GET | `/api/events` | List all events |
| GET | `/api/events/:id` | One event, with live `available_seats` |
| GET | `/api/events/:id/seats` | Seat map: every seat, `available` or `booked` |
| POST | `/api/events` | Create an event |
| PATCH | `/api/events/:id` | Update some fields (`total_seats` is fixed after creation) |
| DELETE | `/api/events/:id` | Delete an event; `409` if it has bookings |
| GET | `/api/users/:id/bookings` | A user's bookings with event details and seat numbers |

Example:

```bash
curl -X POST localhost:4000/api/events -H 'Content-Type: application/json' \
  -d '{"title":"Indie Night","venue":"Hard Rock Cafe","city":"Delhi","starts_at":"2027-03-01 19:00:00","total_seats":200,"price":799}'
```

Errors always look the same: `{ "error": { "message": "...", "details": [...] } }`.

## Project structure

```
src/
  server.js           starts the HTTP server
  app.js              builds the Express app (tests import this)
  config/db.js        MySQL connection pool
  routes/             URL + method → controller function
  controllers/        reads the request, validates, sends the response
  models/             the only place that writes SQL
  middlewares/        error handling (and later: auth, rate limiting)
db/schema.sql         tables, foreign keys + sample data, loaded on first `npm run db`
db/test-db.sql        creates the separate test database
scripts/              reset-test-db.js: rebuilds tixcore_test before every test run
test/                 tests (node:test, no extra libraries)
```

## Roadmap

- [x] **Level 1:** Events CRUD, REST design, MVC structure, central error handling
- [x] **Level 2:** Users, seats and bookings tables, foreign keys, JOINs, transactions
- [ ] **Level 3:** JWT login, bcrypt password hashing, organizer vs attendee roles
- [ ] **Level 4:** Validation layer and consistent error responses
- [ ] **Level 5:** Search, filters, pagination, database indexes
- [ ] **Level 6:** Poster image upload
- [ ] **Level 7:** Seat booking with transactions and row locking (no double-booking)
- [ ] **Level 8:** Idempotent payments (a retry never books twice)
- [ ] **Level 9:** 10-minute seat holds that expire in the background
- [ ] **Level 10:** Booking confirmation emails sent asynchronously
- [ ] **Level 11:** Rate limiting and security headers
- [ ] **Level 12:** Caching popular events
- [ ] **Level 13:** Concurrency load test: 50 users, 1 seat, exactly 1 booking
- [ ] **Level 14:** Dockerised app, GitHub Actions CI, live deploy, Swagger docs

## Engineering decisions

- **`DECIMAL(10,2)` for price, never `FLOAT`:** floats can't store 0.1 exactly, and money must be exact.
- **SQL only in models, with `?` placeholders:** mysql2 escapes every value, which blocks SQL injection.
- **`PATCH` updates only whitelisted columns:** a client can't overwrite `id` or `created_at`.
- **`available_seats` is computed, never stored:** counted from confirmed bookings on every read, so it can't drift out of sync.
- **Event + seats are created in one transaction:** if the seats insert fails, `ROLLBACK` removes the event too.
- **Foreign keys guard history:** an event or user with bookings can't be deleted (`409`), and `total_amount` is frozen at booking time.
- **Validation limits mirror the column types:** a 151-character title or a price above `DECIMAL(10,2)` is a 400 from the API, never a 500 from MySQL.
- **Tests run on their own database:** `tixcore_test` is wiped and rebuilt before each run; the reset script refuses any name not ending in `_test`.
- **MySQL in Docker on port 3307:** one command to set up, and it never clashes with a MySQL already on the laptop.
