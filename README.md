# TixCore

[![CI](https://github.com/HarshitSaini111/tixcore/actions/workflows/ci.yml/badge.svg)](https://github.com/HarshitSaini111/tixcore/actions/workflows/ci.yml)

A ticket-booking backend (think BookMyShow) built to answer one hard question:
**how do you sell the last seat to exactly one person when hundreds try at once?**

Built level by level, each level adding one backend concept on top of the last.

**Stack:** Node.js · Express 5 · MySQL 8.4 · Redis · Docker · GitHub Actions · JWT · bcrypt · multer · nodemailer · helmet · Swagger
**Website:** React 19 · Vite · Tailwind CSS 4 · Motion · React Router

## Run it

Needs Node 22+ and Docker.

```bash
cp .env.example .env     # then set real passwords in .env
npm install
npm run db               # starts MySQL (port 3307), Redis (cache, 6379) and Mailpit (emails: http://localhost:8025) in Docker
npm run db:reset         # wipes the dev database and rebuilds it from db/schema.sql
npm run dev              # API on http://localhost:4000, restarts on file save
npm test                 # resets the separate tixcore_test database, then runs the tests
npm run loadtest         # load test on its own server + the test database (dev data untouched)
npm run docker:up        # the API itself in Docker too (production image) on http://localhost:4001

npm --prefix web install # once: the website's packages
npm run web              # website on http://localhost:5180 (talks to the API on 4000)
```

**API docs (Swagger UI):** http://localhost:4000/docs. Log in, click *Authorize*, try any endpoint.
The raw OpenAPI spec is at `/docs.json`.

## Deploy

The production image is the [Dockerfile](Dockerfile) (Node 24, runs as a non-root user, health check
on `/health`, graceful shutdown on `SIGTERM`). Any platform that runs Docker images works; it needs
a MySQL 8 database (load `db/schema.sql` once) and a Redis. Set these environment variables:

| Variable | Value |
|---|---|
| `DB_HOST` `DB_PORT` `DB_USER` `DB_PASSWORD` `DB_NAME` | the managed MySQL |
| `DB_SSL` | `true` for a database reached over the internet |
| `JWT_SECRET` | a new random value: `openssl rand -hex 32` |
| `REDIS_URL` | the managed Redis (optional: without it the API reads MySQL) |
| `SMTP_HOST` `SMTP_PORT` `MAIL_FROM` | an email provider (Mailpit is only for development) |
| `TRUST_PROXY` | `1` behind the platform's load balancer, so rate limits see real client IPs |
| `PORT` | usually set by the platform |

CI ([.github/workflows/ci.yml](.github/workflows/ci.yml)) runs every test against real MySQL, Redis
and Mailpit, and builds the Docker image, on every push and pull request.

## Website

A dark, motion-heavy front end in [`web/`](web): live seat map, 10-minute hold countdown, ticket
stubs, organizer tools. Demo logins are one click on the sign-in page.

| Page | What it does |
|---|---|
| `/` | Hero with an animated "filling venue", upcoming events, load-test numbers |
| `/events` | Search, city filter, sort, pagination (filters live in the URL) |
| `/events/:id` | Banner, live seat map (refreshes every 5 s), pick up to 10 seats, hold them |
| `/bookings/:id` | Countdown ring, pay or release; confirmed ticket |
| `/me` | Your tickets: awaiting payment, confirmed, cancelled/expired |
| `/organizer` | Create an event with a poster (owners also get poster upload/delete on the event page) |

In development Vite forwards `/api` to Express; in production Express serves the built site
(`npm run build:web`, done inside the Docker image). Either way the browser sees one origin, so the
API needs no CORS at all. The JWT is kept in `localStorage`; React escapes everything it renders
and the CSP blocks inline scripts, which limits what an XSS could do.

## API

🔓 public · 🔑 needs `Authorization: Bearer <token>` · 🎟️ organizer only

| | Method | Endpoint | What it does |
|---|---|---|---|
| 🔓 | GET | `/health` | API and database are up |
| 🔓 | POST | `/api/auth/signup` | Create an account (`attendee` by default, or `organizer`), returns a token |
| 🔓 | POST | `/api/auth/login` | Returns a token, valid for 1 hour |
| 🔑 | GET | `/api/me` | The logged-in user |
| 🔑 | GET | `/api/me/bookings` | The logged-in user's bookings, with event details and seat numbers |
| 🔑 | POST | `/api/events/:id/bookings` | Book seats: `{ "seat_numbers": [12, 13] }` (1–10 seats) with an `Idempotency-Key` header; `409 SEAT_TAKEN` if any is gone |
| 🔑 | POST | `/api/bookings/:id/confirm` | Pay for a held booking (stands in for a payment callback); `409 HOLD_EXPIRED` if the 10 minutes ran out |
| 🔑 | POST | `/api/bookings/:id/cancel` | Cancel your hold or booking; its seats become free again |
| 🔓 | GET | `/api/events` | Search, filter, sort and page through events, with live `available_seats` |
| 🔓 | GET | `/api/events/:id` | One event |
| 🔓 | GET | `/api/events/:id/seats` | Seat map: every seat, `available` or `booked` |
| 🎟️ | POST | `/api/events` | Create an event and its seats |
| 🎟️ | PATCH | `/api/events/:id` | Update your own event (`total_seats` is fixed after creation) |
| 🎟️ | DELETE | `/api/events/:id` | Delete your own event (and its poster); `409` if it has bookings |
| 🎟️ | PUT | `/api/events/:id/poster` | Upload or replace your event's poster: `multipart/form-data`, field `poster`, JPEG/PNG/WebP, max 2 MB |
| 🔓 | GET | `/uploads/posters/<file>` | The poster image itself (the path is in the event's `poster_url`) |

Book seats. Make up one `Idempotency-Key` per booking attempt and send the same one on every retry:
a retry gets the original booking back (with `Idempotent-Replayed: true`) instead of booking again.
A new booking is a **hold** (`status: "pending"`, `hold_seconds_left: 600`): the seats are yours for
10 minutes. Confirm it to pay; if you don't, it expires and the seats go back on sale.

```
pending ──confirm──▶ confirmed ──cancel──▶ cancelled
   │  └────cancel────────────────────────▶ cancelled
   └──10 minutes pass──▶ expired
```

```bash
curl -X POST localhost:4000/api/events/1/bookings -H "Authorization: Bearer $TOKEN" \
  -H "Idempotency-Key: $(uuidgen)" -H 'Content-Type: application/json' -d '{"seat_numbers":[12,13]}'
```

Upload a poster:

```bash
curl -X PUT localhost:4000/api/events/1/poster -H "Authorization: Bearer $TOKEN" -F "poster=@poster.jpg"
```

`GET /api/events` query parameters (all optional):

| Parameter | Example | Meaning |
|---|---|---|
| `q` | `night` | Search title and venue |
| `city` | `delhi` | Exact city, any case |
| `from`, `to` | `2027-01-01`, `2027-01-31` | Events on or between these days (both included) |
| `min_price`, `max_price` | `0`, `999.50` | Price range (both included) |
| `sort` | `-price` | `starts_at` (default), `-starts_at`, `price`, `-price` (`-` = descending) |
| `page`, `limit` | `2`, `20` | Page number, and results per page (default 20, max 100) |

The response adds `meta: { page, limit, total, total_pages }`.

Demo accounts (local only, password `password123`): `aarav@example.com` and `priya@example.com` (attendees),
`rohan@example.com` (organizer, owns the sample events).

Example:

```bash
TOKEN=$(curl -s -X POST localhost:4000/api/auth/login -H 'Content-Type: application/json' \
  -d '{"email":"rohan@example.com","password":"password123"}' | node -pe 'JSON.parse(require("fs").readFileSync(0)).data.token')

curl -X POST localhost:4000/api/events -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"title":"Indie Night","venue":"Hard Rock Cafe","city":"Delhi","starts_at":"2027-03-01 19:00:00","total_seats":200,"price":799}'
```

Errors always look the same, so a frontend can handle them in one place:

```json
{ "error": { "code": "VALIDATION_FAILED", "message": "Validation failed",
             "details": [{ "field": "title", "message": "must not be empty" }] } }
```

`code` is stable (use it in `if`/`switch`): `VALIDATION_FAILED`, `INVALID_BODY`, `INVALID_JSON`, `INVALID_ID`,
`UNAUTHORIZED`, `FORBIDDEN`, `NOT_FOUND`, `ROUTE_NOT_FOUND`, `CONFLICT`, `PAYLOAD_TOO_LARGE`, `INTERNAL_ERROR`,
`PAYMENT_REQUIRED`, `INVALID_SIGNATURE`, `CARD_DECLINED`, `ALREADY_PAID`, `PAYMENT_GATEWAY_ERROR`.
`message` is for humans and may change.

## Payments

Paid bookings go through a payment gateway; free ones use `POST /api/bookings/:id/confirm`.

1. `POST /api/bookings/:id/payment` creates a gateway **order**. The amount comes from the database, never from the browser.
2. The buyer pays on the gateway's checkout and gets back `payment_id` + `signature`.
3. `POST /api/bookings/:id/payment/verify` recomputes the HMAC-SHA256 signature with a secret the browser never sees (constant-time compare). Only a match confirms the booking.

The gateway is **Razorpay** when `RAZORPAY_KEY_ID`/`RAZORPAY_KEY_SECRET` are set (test keys work), otherwise a built-in **mock gateway** that behaves the same way. Mock test cards: `4111 1111 1111 1111` succeeds, `4000 0000 0000 0002` is declined; any future expiry and CVC.

Money is never silently kept:
- a second payment for the same booking (double click, two tabs) is refunded (`reason: duplicate`);
- a payment that arrives after the 10-minute hold ran out is refunded (`HOLD_EXPIRED`, `details.refunded: true`);
- cancelling a paid booking refunds it in the same transaction.

Each settlement locks the booking's payment order row, so verify retries, the Razorpay webhook (`POST /api/payments/razorpay/webhook`, signed with `RAZORPAY_WEBHOOK_SECRET`) and cancels can't race. Amounts are stored as integer paise.

## Load test

`npm run loadtest` fills the test database (50,000 events, 2,000 users, events with 5,000 and
100,000 seats), starts its own server on port 4100, and runs each scenario for 10 s with 50
connections using [autocannon](https://github.com/mcollina/autocannon). Afterwards it checks that
no seat is held by two bookings. Results on a MacBook, everything local:

| Scenario | req/s | p50 | p99 | Result |
|---|---:|---:|---:|---|
| Search (cached) | 12,341 | 3 ms | 6 ms | all 200 |
| Search (no cache) | 118 | 413 ms | 540 ms | all 200 |
| Event detail (cached) | 16,924 | 2 ms | 5 ms | all 200 |
| Event detail (no cache) | 12,464 | 3 ms | 6 ms | all 200 |
| Book seats, everyone wants the same 5,000 | 3,361 | 14 ms | 27 ms | 2,342 booked, 34,625 refused (409) |
| Book seats, no conflicts | 2,061 | 23 ms | 41 ms | 22,582 booked, 90 hit the per-user limit (429) |

**0 errors, 0 server errors, 0 seats double-booked.** What it taught us:
- The **search cache is worth it** (~100× under load): `LIKE '%…%'` can't use an index and scans every event.
- The **event-detail cache barely matters** (+35%): a primary-key lookup is already fast.
- **Bookings were limited by the DB pool**, not by MySQL: going from 10 to 25 connections took
  uncontended bookings from 1,481 to 2,340/s, because each booking keeps a connection for its
  whole transaction. The pool is now 20 (`DB_POOL_SIZE`).

## Project structure

```
src/
  server.js           starts the HTTP server
  app.js              builds the Express app (tests import this)
  docs/openapi.js     API description behind /docs (a test checks every documented route exists)
  config/db.js        MySQL connection pool
  config/mailer.js    SMTP connection (nodemailer → Mailpit locally)
  config/cache.js     Redis cache helpers; fall back to MySQL when Redis is down
  emails/             email templates (text + escaped HTML)
  routes/             URL + method → controller function
  controllers/        reads the request, validates, sends the response
  models/             the only place that writes SQL
  middlewares/        error handling, auth (JWT + roles), validation, uploads, rate limits
  jobs/               background jobs (expire unpaid holds every 30 s, send queued emails every 5 s)
  schemas/            what each request body must look like (rules per field)
db/schema.sql         tables, foreign keys + sample data, loaded on first `npm run db`
db/test-db.sql        creates the separate test database
scripts/              reset-test-db.js (rebuilds tixcore_test before every test run), load-test.js
Dockerfile            production image
.github/workflows/    CI: tests + Docker build on every push
test/                 tests (node:test, no extra libraries)
web/                  the website (React + Vite): pages/, components/, lib/ (API client, auth)
uploads/              uploaded posters (git-ignored; tests use .test-uploads/)
```

## Roadmap

- [x] **Level 1:** Events CRUD, REST design, MVC structure, central error handling
- [x] **Level 2:** Users, seats and bookings tables, foreign keys, JOINs, transactions
- [x] **Level 3:** JWT login, bcrypt password hashing, organizer vs attendee roles
- [x] **Level 4:** Validation layer and consistent error responses
- [x] **Level 5:** Search, filters, pagination, database indexes
- [x] **Level 6:** Poster image upload
- [x] **Level 7:** Seat booking with transactions and row locking (no double-booking)
- [x] **Level 8:** Idempotent payments (a retry never books twice)
- [x] **Level 9:** 10-minute seat holds that expire in the background
- [x] **Level 10:** Booking confirmation emails sent asynchronously
- [x] **Level 11:** Rate limiting and security headers
- [x] **Level 12:** Caching popular events
- [x] **Level 13:** Concurrency load test: 50 users, 1 seat, exactly 1 booking
- [x] **Extra:** Payments (Razorpay + mock gateway, signature checks, automatic refunds)
- [x] **Extra:** Organizer dashboard (sales per event, edit events, attendee list with CSV export)
- [x] **Extra:** QR tickets (HMAC-signed codes) and door check-in that admits each ticket once
- [x] **Extra:** Forgot / reset password (hashed one-time tokens, no account discovery, signs out old sessions)
- [ ] **Level 14:** Dockerised app, GitHub Actions CI, live deploy, Swagger docs (Docker, CI, Swagger and a React website done; deploy next)

## Engineering decisions

- **`DECIMAL(10,2)` for price, never `FLOAT`:** floats can't store 0.1 exactly, and money must be exact.
- **Cache only what rarely changes (Redis, cache-aside):** event details (5 min) and which events a search found (1 min). Every organizer write clears the event's entry and bumps a "generation" number that is part of every search key, so all old search results become unreachable at once. **Free seats are never cached:** they change with every booking and when a hold quietly runs out, so they're counted live with one small query. Redis is optional: on any Redis error the code reads MySQL, and Redis runs without disk persistence so a restart can't bring back stale entries. Search on 200k events: **2.7 ms cached vs 89 ms from MySQL**.
- **Rate limits answer with 429 `RATE_LIMITED`** plus `RateLimit` and `Retry-After` headers:
  | What | Limit | Counted per |
  |---|---|---|
  | Any `/api` request | 300 / minute | IP |
  | Sign-up + login | 50 / 15 min | IP |
  | **Failed** logins | 5 / 15 min | IP + email (stops password guessing on one account) |
  | New bookings | 20 / minute | user (only bookings actually created count, so a bot can't hold a whole show) |
  Counters are in memory: fine for one server, a shared store (Redis) is needed for several.
- **Security headers via helmet:** `nosniff`, a strict Content-Security-Policy, `X-Frame-Options` (no clickjacking), HSTS and more on every response; the cross-origin resource policy is relaxed so a frontend on another domain can show posters.
- **SQL only in models, with `?` placeholders:** mysql2 escapes every value, which blocks SQL injection.
- **`PATCH` updates only whitelisted columns:** a client can't overwrite `id` or `created_at`.
- **No double booking, proven under load:** booking runs in a transaction that locks the requested seat rows with `SELECT … FOR UPDATE` (in seat order, so no deadlocks) and uses `READ COMMITTED`, so a request that waited for the lock sees the booking that just won. A test fires 30 requests for the same seat at once: exactly 1 succeeds. With the lock removed, 4–5 of them got the seat; with the default `REPEATABLE READ`, the same bug comes back.
- **Confirmation emails use an outbox table:** paying writes the email into `email_outbox` in the *same transaction* that confirms the booking, so a booking can't be confirmed without its email (or the other way round), and a slow mail server never slows down the payment request. A job every 5 s picks due rows with `FOR UPDATE SKIP LOCKED` (two senders never take the same row), retries failures after 30 s, 1 m, 2 m, 4 m, and marks a row `failed` after 5 attempts. Organizer-typed text is HTML-escaped and line breaks are removed from the subject. Delivery is at-least-once: a crash between sending and marking `sent` can resend, so every retry carries the same `Message-ID`.
- **Holds expire on time, not when a job gets around to it:** a hold counts only while `hold_expires_at > NOW()`, checked inside every "is this seat free?" query with MySQL's own clock. The 30-second background job just tidies the status to `expired`; correctness never depends on it running. Paying locks the hold's seats in the same order as booking, so a hold can't be paid and re-sold at the last instant.
- **A retry never books twice:** bookings store the client's `Idempotency-Key` with a fingerprint of the request, under `UNIQUE (user_id, idempotency_key)`. Same key + same request returns the first booking; same key + different request is a `422`. When copies of one request race, the loser re-checks the key and answers with the winner's booking. Tests fire 10 identical requests at once and get one booking; without the `UNIQUE` key, 5 bookings shared one key.
- **Passwords are bcrypt hashes (cost 10):** the password itself is never stored, logged or returned; passwords over 72 bytes are refused because bcrypt would silently cut them.
- **JWT holds only the user id, expires in 1 hour, and the algorithm is pinned to HS256:** forged, `alg: none` and expired tokens are rejected. The user is reloaded on every request, so a deleted account stops working at once.
- **Login never reveals which emails exist:** same `401` message for both mistakes, and a dummy bcrypt check keeps the timing the same.
- **The owner comes from the token, never the request body:** `/api/me/*` replaced `/api/users/:id/*`, which let anyone read anyone's bookings (IDOR).
- **`available_seats` is computed, never stored:** counted from confirmed bookings on every read, so it can't drift out of sync.
- **Event + seats are created in one transaction:** if the seats insert fails, `ROLLBACK` removes the event too.
- **Foreign keys guard history:** an event or user with bookings can't be deleted (`409`), and `total_amount` is frozen at booking time.
- **Indexes match the queries:** `(city, starts_at)` serves "events in a city, by date" straight from the index (on 200k events: 0.5 ms with it, 33 ms without). A `LIKE '%…%'` search can't use an index, and that's stated, not hidden.
- **Sorting and paging are safe and stable:** the sort comes from a fixed whitelist (column names can't be `?` placeholders), `id` breaks ties so pages never overlap, `limit` is capped at 100, and `%`/`_` in a search are escaped.
- **Uploads trust the file's bytes, not the client:** the type is read from the file's first bytes (JPEG/PNG/WebP only, no SVG since it can run JavaScript), size is capped at 2 MB, and files get random names so nobody can choose a path or overwrite another file. Posters are served with `nosniff`, and old files are deleted when replaced or when the event is deleted.
- **Validation is a middleware with a schema per route:** it reports every problem at once, trims strings, and drops unknown fields, so a client can't sneak in `id`, `organizer_id` or `created_at` (mass assignment). Built in ~100 lines instead of adding a library.
- **Validation limits mirror the column types:** a 151-character title or a price above `DECIMAL(10,2)` is a 400 from the API, never a 500 from MySQL.
- **Tests run on their own database:** `tixcore_test` is wiped and rebuilt before each run; the reset script refuses any name not ending in `_test`.
- **MySQL in Docker on port 3307:** one command to set up, and it never clashes with a MySQL already on the laptop.
