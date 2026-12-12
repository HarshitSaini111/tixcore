import express from "express";
import eventRoutes from "./routes/event.routes.js";
import userRoutes from "./routes/user.routes.js";
import authRoutes from "./routes/auth.routes.js";
import { errorHandler, notFound } from "./middlewares/error.js";
import { pool } from "./config/db.js";

// app.js builds the app; server.js starts it. Tests import the app without opening a port.
export const app = express();
app.disable("x-powered-by"); // don't advertise the framework to attackers

app.use(express.json({ limit: "100kb" }));

app.get("/health", async (req, res) => {
  await pool.query("SELECT 1"); // proves the database is reachable too
  res.json({ status: "ok" });
});

app.use("/api/events", eventRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/me", userRoutes);

app.use(notFound);
app.use(errorHandler);
