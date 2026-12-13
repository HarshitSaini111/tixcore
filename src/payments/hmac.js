import { createHmac, timingSafeEqual } from "node:crypto";

export const hmac = (secret, data) => createHmac("sha256", secret).update(data).digest("hex");

// Compares in constant time: a normal === stops at the first different character, and the time it
// takes leaks how much of a forged signature was right.
export function sameSignature(expected, given) {
  const a = Buffer.from(expected);
  const b = Buffer.from(String(given ?? ""));
  return a.length === b.length && timingSafeEqual(a, b);
}
