import { rateLimit, ipKeyGenerator } from "express-rate-limit";
import { AppError } from "./error.js";

// Counts requests per key in a time window; past the limit the request gets a 429 in our usual
// error shape, plus RateLimit / Retry-After headers so a well-behaved client knows when to retry.
// shortcut: counters live in this process's memory, so they reset on restart and each server
// counts on its own; use a shared store (e.g. Redis) when running more than one instance.
// shortcut: req.ip is the direct caller; behind a proxy/load balancer set app.set("trust proxy", 1).
const limiter = ({ windowMs, limit, key, message, ...rest }) =>
  rateLimit({
    windowMs,
    limit,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    ...(key && { keyGenerator: key }),
    handler: (req, res, next) => next(new AppError(429, message, undefined, "RATE_LIMITED")),
    ...rest,
  });

const ip = (req) => ipKeyGenerator(req.ip); // groups an IPv6 /56 together, so one user can't rotate addresses

// Everything under /api: stops one client from flooding the server.
// API_RATE_LIMIT exists only so the load test (one machine sending thousands of requests) can
// raise it on its own private server; leave it unset everywhere else.
export const apiLimiter = limiter({
  windowMs: 60_000, limit: Number(process.env.API_RATE_LIMIT) || 300,
  message: "Too many requests; slow down and try again in a minute",
});

// Password guessing: only FAILED logins count, per IP + account. Five wrong passwords lock that
// account for 15 minutes from that IP; the real owner logging in elsewhere isn't affected.
// Runs after validation, so "A@x.com" and "a@x.com" share one counter.
export const loginLimiter = limiter({
  windowMs: 15 * 60_000, limit: 5, skipSuccessfulRequests: true,
  key: (req) => `${ip(req)}:${req.body.email}`,
  message: "Too many failed logins for this account; try again in 15 minutes",
});

// Signups and logins per IP: stops one machine from trying many accounts or creating hundreds.
export const authLimiter = limiter({
  windowMs: 15 * 60_000, limit: 50,
  message: "Too many sign-up or login attempts; try again later",
});

// New bookings per user: each one holds seats for 10 minutes, so a bot could otherwise hold a
// whole show and block real buyers. A person never needs 20 bookings a minute.
// Only bookings actually created count: a retry answered from its Idempotency-Key (201 with
// Idempotent-Replayed) or a refused request (seat taken, bad input) holds nothing new.
export const bookingLimiter = limiter({
  windowMs: 60_000, limit: 20,
  key: (req) => `user:${req.user.id}`,
  skipFailedRequests: true,
  requestWasSuccessful: (req, res) => res.statusCode === 201 && !res.get("Idempotent-Replayed"),
  message: "Too many bookings; try again in a minute",
});
