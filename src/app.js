import { existsSync } from "node:fs";
import path from "node:path";
import express from "express";
import helmet from "helmet";
import swaggerUi from "swagger-ui-express";
import { openapi } from "./docs/openapi.js";
import eventRoutes from "./routes/event.routes.js";
import userRoutes from "./routes/user.routes.js";
import authRoutes from "./routes/auth.routes.js";
import bookingRoutes from "./routes/booking.routes.js";
import paymentRoutes from "./routes/payment.routes.js";
import { errorHandler, notFound } from "./middlewares/error.js";
import { pool } from "./config/db.js";
import { UPLOAD_DIR } from "./middlewares/upload.js";
import { apiLimiter } from "./middlewares/rate-limit.js";

// app.js builds the app; server.js starts it. Tests import the app without opening a port.
export const app = express();
app.disable("x-powered-by"); // don't advertise the framework to attackers
// Behind a hosting platform's load balancer every request comes from the balancer's IP.
// TRUST_PROXY=1 says "one proxy in front of us: take the client IP from X-Forwarded-For",
// so rate limits count real users. Unset locally, so nobody can fake their IP with that header.
app.set("trust proxy", Number(process.env.TRUST_PROXY) || false);

// Security headers on every response: nosniff (no guessing file types), a strict
// Content-Security-Policy, frame blocking (no clickjacking), HSTS (HTTPS only), and more.
// Cross-origin resource policy is relaxed so a frontend on another domain can show poster images.
// The CSP also allows Razorpay's checkout script and popup, and nothing else from outside.
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: "cross-origin" },
    contentSecurityPolicy: {
      directives: {
        "script-src": ["'self'", "https://checkout.razorpay.com"],
        "frame-src": ["'self'", "https://api.razorpay.com", "https://checkout.razorpay.com"],
        "connect-src": ["'self'", "https://api.razorpay.com", "https://lumberjack.razorpay.com"],
      },
    },
  })
);

// Before express.json: the webhook needs the raw bytes to check Razorpay's signature.
app.use("/api", apiLimiter, paymentRoutes);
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

// Interactive API docs. The raw spec is at /docs.json (import it into Postman etc.).
app.get("/docs.json", (req, res) => res.json(openapi));
app.use("/docs", swaggerUi.serve, swaggerUi.setup(openapi, { customSiteTitle: "TixCore API docs" }));

app.use("/api/events", eventRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/me", userRoutes);
app.use("/api/bookings", bookingRoutes);

// The website (web/, built with `npm run build:web`). Served by this same server, so the browser
// talks to one origin and the API never has to allow other sites (no CORS).
const WEB_DIST = path.resolve(process.env.WEB_DIST ?? "web/dist");
if (existsSync(WEB_DIST)) {
  // File names under /assets contain a content hash, so they can be cached forever.
  app.use("/assets", express.static(path.join(WEB_DIST, "assets"), { immutable: true, maxAge: "1y", index: false }));
  app.use(express.static(WEB_DIST, { index: false }));
  // Every other page (/events/3, /me…) is the single-page app; React Router picks the screen.
  // /api, /uploads and /docs keep their own answers, including JSON 404s.
  app.get(/^\/(?!api(\/|$)|uploads\/|docs).*/, (req, res) => res.sendFile(path.join(WEB_DIST, "index.html")));
}

app.use(notFound);
app.use(errorHandler);
