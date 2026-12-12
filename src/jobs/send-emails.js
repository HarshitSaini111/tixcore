import { processOutbox } from "../models/email.model.js";
import { every } from "./every.js";

export function startSendEmailsJob({ everyMs = 5_000, log = console } = {}) {
  return every("send-emails", everyMs, async () => {
    const { sent, failed } = await processOutbox();
    if (sent || failed) log.info(`[send-emails] sent ${sent}, failed ${failed}`);
  }, log);
}
