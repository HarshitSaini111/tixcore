import { app } from "./app.js";
import { pool } from "./config/db.js";
import { redis } from "./config/cache.js";
import { startExpireHoldsJob } from "./jobs/expire-holds.js";
import { startSendEmailsJob } from "./jobs/send-emails.js";

const port = Number(process.env.PORT) || 4000;

const server = app.listen(port, () => {
  console.log(`TixCore API running on http://localhost:${port}`);
});

// Background jobs live here, not in app.js, so tests that import the app don't start them.
const stopJobs = [startExpireHoldsJob(), startSendEmailsJob()];

// Graceful shutdown. Docker and hosting platforms send SIGTERM before replacing the container
// (every deploy). Stop taking new requests, let the running ones finish (a booking mid-transaction
// commits instead of being cut off), then close the database and Redis connections.
let stopping = false;
async function shutdown(signal) {
  if (stopping) return;
  stopping = true;
  console.log(`${signal} received, shutting down…`);
  stopJobs.forEach((stop) => stop());
  setTimeout(() => process.exit(1), 10_000).unref(); // a stuck request can't block the deploy forever
  server.close(async () => {
    await pool.end();
    if (redis.isOpen) await redis.close();
    else redis.destroy();
    console.log("Shut down cleanly");
    process.exit(0);
  });
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
