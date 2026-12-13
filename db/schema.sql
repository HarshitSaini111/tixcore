-- Level 10: confirmation emails go through an outbox table and a background sender.
-- Changing this file only affects a fresh database: run `npm run db:reset` after editing it.

-- users comes first: events and bookings point at it.
CREATE TABLE IF NOT EXISTS users (
  id             INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name           VARCHAR(100) NOT NULL,
  email          VARCHAR(255) NOT NULL UNIQUE, -- the database itself refuses a second account with the same email
  -- bcrypt output (60 chars) includes its own salt and cost; the real password is never stored.
  password_hash  VARCHAR(255) NOT NULL,
  role           ENUM('attendee', 'organizer') NOT NULL DEFAULT 'attendee',
  -- Goes up when the password is reset. Every login token carries the number it was issued with,
  -- so bumping it logs out every old session at once (e.g. one an attacker stole).
  token_version  INT UNSIGNED NOT NULL DEFAULT 0,
  created_at     TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Forgot password: one row per emailed link. Only the SHA-256 of the token is stored, so someone
-- who reads this table (a leaked backup) still can't use the links. A link works once, for 30 minutes.
CREATE TABLE IF NOT EXISTS password_resets (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id     INT UNSIGNED NOT NULL,
  token_hash  CHAR(64)     NOT NULL UNIQUE,
  expires_at  DATETIME     NOT NULL,
  used_at     DATETIME     NULL,
  created_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_password_resets_user (user_id, created_at),
  CONSTRAINT fk_password_resets_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS events (
  id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  organizer_id INT UNSIGNED  NOT NULL, -- who created it; only they can edit or delete it
  title        VARCHAR(150)  NOT NULL,
  description  TEXT          NULL,
  venue        VARCHAR(150)  NOT NULL,
  city         VARCHAR(80)   NOT NULL,
  starts_at    DATETIME      NOT NULL,
  total_seats  INT UNSIGNED  NOT NULL,
  -- DECIMAL, never FLOAT, for money: 0.1 + 0.2 must equal 0.3
  price        DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  -- Public path of the uploaded poster, e.g. /uploads/posters/<random>.jpg. NULL until one is uploaded.
  poster_url   VARCHAR(255)  NULL,
  created_at   TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at   TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  -- Indexes for GET /api/events. Without them MySQL reads every row to filter and sort.
  -- (city, starts_at) serves "?city=Delhi" sorted by date; city must come first because it's the = filter.
  INDEX idx_events_city_starts_at (city, starts_at),
  -- starts_at alone serves the default sort and "?from=…&to=…" date ranges.
  INDEX idx_events_starts_at (starts_at),
  -- No index helps "?q=": LIKE '%night%' starts with a wildcard, so MySQL can't jump into a sorted index.
  CONSTRAINT fk_events_organizer FOREIGN KEY (organizer_id) REFERENCES users(id)
);

-- One row per physical seat. Created together with the event.
CREATE TABLE IF NOT EXISTS seats (
  id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  event_id     INT UNSIGNED NOT NULL,
  seat_number  INT UNSIGNED NOT NULL,
  UNIQUE KEY uq_event_seat (event_id, seat_number), -- no event can have two "seat 7"s
  -- Deleting an event deletes its seats too, unless a booking still points at them (see booking_seats).
  CONSTRAINT fk_seats_event FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS bookings (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id       INT UNSIGNED NOT NULL,
  event_id      INT UNSIGNED NOT NULL,
  -- pending = seats held while the user pays; confirmed = paid; expired = hold ran out; cancelled = by the user.
  status        ENUM('pending', 'confirmed', 'cancelled', 'expired') NOT NULL DEFAULT 'pending',
  -- Level 9: when a pending hold stops counting. Set by MySQL's own clock (NOW() + 10 min), compared with NOW().
  hold_expires_at  DATETIME  NULL,
  -- When the ticket was scanned at the door. Set once; a second scan is refused.
  checked_in_at    DATETIME  NULL,
  -- What the user actually paid, frozen at booking time: a later price change must not rewrite history.
  total_amount  DECIMAL(10,2) NOT NULL,
  -- Level 8: the client's Idempotency-Key and a fingerprint of what was asked for.
  -- UNIQUE per user: a retried request can never create a second booking, even if retries race.
  -- (NULL for the sample data; UNIQUE allows any number of NULLs.)
  idempotency_key  VARCHAR(100) NULL,
  request_hash     CHAR(64)     NULL,
  created_at    TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_bookings_user_idempotency (user_id, idempotency_key),
  -- For the background job: "pending holds that have expired" is a quick index range, not a table scan.
  INDEX idx_bookings_status_hold (status, hold_expires_at),
  -- RESTRICT (the default): you can't delete a user or event that still has bookings.
  CONSTRAINT fk_bookings_user  FOREIGN KEY (user_id)  REFERENCES users(id),
  CONSTRAINT fk_bookings_event FOREIGN KEY (event_id) REFERENCES events(id)
);

-- Many-to-many: one booking has many seats, and over time one seat can appear in many
-- bookings (a cancelled one, then a new one). Level 7 makes sure only one is ever confirmed.
CREATE TABLE IF NOT EXISTS booking_seats (
  booking_id  INT UNSIGNED NOT NULL,
  seat_id     INT UNSIGNED NOT NULL,
  PRIMARY KEY (booking_id, seat_id),
  CONSTRAINT fk_bs_booking FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE,
  CONSTRAINT fk_bs_seat    FOREIGN KEY (seat_id)    REFERENCES seats(id)
);

-- Level 10: emails waiting to be sent (the "outbox").
-- A row is written in the SAME transaction that confirms the booking, so either both happen or
-- neither does: a confirmed booking can never lose its email, even if the server crashes right after.
-- A background job sends the pending rows and retries failures.
CREATE TABLE IF NOT EXISTS email_outbox (
  id               INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  booking_id       INT UNSIGNED NOT NULL,
  kind             ENUM('booking_confirmed') NOT NULL,
  to_email         VARCHAR(255) NOT NULL,
  subject          VARCHAR(255) NOT NULL,
  text_body        TEXT         NOT NULL,
  html_body        TEXT         NOT NULL,
  status           ENUM('pending', 'sent', 'failed') NOT NULL DEFAULT 'pending',
  attempts         TINYINT UNSIGNED NOT NULL DEFAULT 0,
  last_error       VARCHAR(500) NULL,
  next_attempt_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP, -- pushed later after each failure (backoff)
  sent_at          DATETIME     NULL,
  created_at       TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_outbox_booking_kind (booking_id, kind), -- one confirmation email per booking, ever
  INDEX idx_outbox_due (status, next_attempt_at),       -- "what's due now?" for the job
  CONSTRAINT fk_outbox_booking FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE
);

-- Payments. One gateway "order" per booking (the amount to pay), and one row per payment made
-- against it. A booking is paid when one of its payments is 'captured'. Extra payments (a double
-- click that charged twice, a payment that arrived after the hold ran out, a cancelled booking)
-- are refunded and kept here with the reason, so every rupee in and out can be traced.
CREATE TABLE IF NOT EXISTS payment_orders (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  booking_id    INT UNSIGNED NOT NULL,
  provider      ENUM('mock', 'razorpay') NOT NULL,
  order_id      VARCHAR(64)  NOT NULL,           -- the gateway's id, e.g. order_Nx1…
  amount_paise  INT UNSIGNED NOT NULL,           -- money as whole paise: no rounding, ever
  currency      CHAR(3)      NOT NULL DEFAULT 'INR',
  created_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_orders_booking (booking_id),
  UNIQUE KEY uq_orders_order (order_id),
  CONSTRAINT fk_orders_booking FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS payments (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  order_id    VARCHAR(64) NOT NULL,
  payment_id  VARCHAR(64) NOT NULL,              -- the gateway's id, e.g. pay_Nx1…
  status      ENUM('captured', 'refunded') NOT NULL,
  reason      ENUM('duplicate', 'hold_expired', 'cancelled') NULL, -- why it was refunded
  refund_id   VARCHAR(64) NULL,
  created_at  TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_payments_payment (payment_id),   -- the same payment can never be counted twice
  INDEX idx_payments_order (order_id, status),
  CONSTRAINT fk_payments_order FOREIGN KEY (order_id) REFERENCES payment_orders(order_id) ON DELETE CASCADE
);

-- ---------- Sample data ----------

-- Demo accounts for local development only. Every password is: password123
INSERT INTO users (name, email, password_hash, role) VALUES
  ('Aarav Mehta',  'aarav@example.com', '$2b$10$6mBeU2pCwH4x0M6sZQ06PehJWxjBdUU/S2JKHTcn1bln.42BNLNwm', 'attendee'),
  ('Priya Sharma', 'priya@example.com', '$2b$10$MYF/Py72nbX4Nm2ECASJdueLHc0s1B4cvfzybMZOZ0zMK6L6FnN7K', 'attendee'),
  ('Rohan Events', 'rohan@example.com', '$2b$10$Z1CwLEBrhrH7z5TwtdJfS.aoasImvVGCL8LsepI5EYV6qLTW3SHHC', 'organizer');

-- All three events belong to Rohan (user 3), the organizer.
INSERT INTO events (organizer_id, title, description, venue, city, starts_at, total_seats, price) VALUES
  (3, 'Arijit Singh Live', 'An evening of live music.', 'JLN Stadium', 'Delhi', '2027-02-14 19:00:00', 500, 1499.00),
  (3, 'Standup Night', 'Five comics, one mic.', 'Canvas Laugh Club', 'Noida', '2027-01-20 20:30:00', 120, 699.00),
  (3, 'Tech Meetup: Backend at Scale', 'Talks on queues, caching and databases.', 'Innov8', 'Gurugram', '2027-01-10 11:00:00', 80, 0.00);

-- Seats 1..total_seats for every event, generated by a recursive counter instead of 700 hand-written rows.
INSERT INTO seats (event_id, seat_number)
WITH RECURSIVE n (i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 500)
SELECT e.id, n.i FROM events e JOIN n ON n.i <= e.total_seats;

-- Aarav: seats 1 and 2 at Arijit Singh Live. Priya: seat 3 (later cancelled) and seat 10 at Standup Night.
INSERT INTO bookings (id, user_id, event_id, status, total_amount) VALUES
  (1, 1, 1, 'confirmed', 2998.00),
  (2, 2, 1, 'cancelled', 1499.00),
  (3, 2, 2, 'confirmed',  699.00);

INSERT INTO booking_seats (booking_id, seat_id)
SELECT 1, id FROM seats WHERE event_id = 1 AND seat_number IN (1, 2)
UNION ALL
SELECT 2, id FROM seats WHERE event_id = 1 AND seat_number = 3
UNION ALL
SELECT 3, id FROM seats WHERE event_id = 2 AND seat_number = 10;
