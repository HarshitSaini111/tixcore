// Runs `fn` every `everyMs` in the background of the API process. Returns stop().
export function every(name, everyMs, fn, log = console) {
  let running = false;

  const tick = async () => {
    if (running) return; // a slow run is still going: skip this tick instead of piling up
    running = true;
    try {
      await fn();
    } catch (err) {
      // A failed run (e.g. database restarting) must not crash the API; the next tick tries again.
      log.error(`[${name}] run failed:`, err.message);
    } finally {
      running = false;
    }
  };

  const timer = setInterval(tick, everyMs);
  timer.unref(); // don't keep the process alive just for this timer
  return () => clearInterval(timer);
}
