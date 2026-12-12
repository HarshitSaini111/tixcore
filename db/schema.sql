-- Level 1: one table. Level 2 adds users, seats and bookings with foreign keys.

CREATE TABLE IF NOT EXISTS events (
  id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  title        VARCHAR(150)  NOT NULL,
  description  TEXT          NULL,
  venue        VARCHAR(150)  NOT NULL,
  city         VARCHAR(80)   NOT NULL,
  starts_at    DATETIME      NOT NULL,
  total_seats  INT UNSIGNED  NOT NULL,
  -- DECIMAL, never FLOAT, for money: 0.1 + 0.2 must equal 0.3
  price        DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  created_at   TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at   TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

INSERT INTO events (title, description, venue, city, starts_at, total_seats, price) VALUES
  ('Arijit Singh Live', 'An evening of live music.', 'JLN Stadium', 'Delhi', '2027-02-14 19:00:00', 500, 1499.00),
  ('Standup Night', 'Five comics, one mic.', 'Canvas Laugh Club', 'Noida', '2027-01-20 20:30:00', 120, 699.00),
  ('Tech Meetup: Backend at Scale', 'Talks on queues, caching and databases.', 'Innov8', 'Gurugram', '2027-01-10 11:00:00', 80, 0.00);
