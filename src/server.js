import { app } from "./app.js";
import { startExpireHoldsJob } from "./jobs/expire-holds.js";

const port = Number(process.env.PORT) || 4000;

app.listen(port, () => {
  console.log(`TixCore API running on http://localhost:${port}`);
});

// Background job lives here, not in app.js, so tests that import the app don't start it.
startExpireHoldsJob();
