import { expireHolds } from "../models/booking.model.js";
import { every } from "./every.js";

export function startExpireHoldsJob({ everyMs = 30_000, log = console } = {}) {
  return every("expire-holds", everyMs, async () => {
    const expired = await expireHolds();
    if (expired) log.info(`[expire-holds] expired ${expired} unpaid hold(s)`);
  }, log);
}
