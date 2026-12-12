import { app } from "./app.js";
import { startExpireHoldsJob } from "./jobs/expire-holds.js";
import { startSendEmailsJob } from "./jobs/send-emails.js";

const port = Number(process.env.PORT) || 4000;

app.listen(port, () => {
  console.log(`TixCore API running on http://localhost:${port}`);
});

// Background jobs live here, not in app.js, so tests that import the app don't start them.
startExpireHoldsJob();
startSendEmailsJob();
