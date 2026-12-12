import { expireHolds } from "../models/booking.model.js";

// Runs expireHolds() every `everyMs`, in the background of the API process.
// Returns a stop() function (used on shutdown, and by tests).
export function startExpireHoldsJob({ everyMs = 30_000, log = console } = {}) {
  let running = false;

  const tick = async () => {
    if (running) return; // a slow run is still going: skip this tick instead of piling up
    running = true;
    try {
      const expired = await expireHolds();
      if (expired) log.info(`[expire-holds] expired ${expired} unpaid hold(s)`);
    } catch (err) {
      // A failed run (e.g. database restarting) must not crash the API; the next tick tries again.
      log.error("[expire-holds] run failed:", err.message);
    } finally {
      running = false;
    }
  };

  const timer = setInterval(tick, everyMs);
  timer.unref(); // don't keep the process alive just for this timer
  return () => clearInterval(timer);
}
