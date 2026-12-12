import express from "express";
import helmet from "helmet";
import eventRoutes from "./routes/event.routes.js";
import userRoutes from "./routes/user.routes.js";
import authRoutes from "./routes/auth.routes.js";
import bookingRoutes from "./routes/booking.routes.js";
import { errorHandler, notFound } from "./middlewares/error.js";
import { pool } from "./config/db.js";
import { UPLOAD_DIR } from "./middlewares/upload.js";
import { apiLimiter } from "./middlewares/rate-limit.js";

// app.js builds the app; server.js starts it. Tests import the app without opening a port.
export const app = express();
app.disable("x-powered-by"); // don't advertise the framework to attackers

// Security headers on every response: nosniff (no guessing file types), a strict
// Content-Security-Policy, frame blocking (no clickjacking), HSTS (HTTPS only), and more.
// Cross-origin resource policy is relaxed so a frontend on another domain can show poster images.
app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));

app.use(express.json({ limit: "100kb" }));

app.get("/health", async (req, res) => {
  await pool.query("SELECT 1"); // proves the database is reachable too
  res.json({ status: "ok" });
});

// Uploaded posters. Files have random names and never change, so browsers may cache them for a year.
app.use(
  "/uploads",
  express.static(UPLOAD_DIR, {
    index: false,
    dotfiles: "ignore",
    immutable: true,
    maxAge: "1y", // nosniff comes from helmet above
  })
);

app.use("/api", apiLimiter);
app.use("/api/events", eventRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/me", userRoutes);
app.use("/api/bookings", bookingRoutes);

app.use(notFound);
app.use(errorHandler);
