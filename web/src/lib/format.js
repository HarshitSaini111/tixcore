// The API sends times as "2027-01-20 19:00:00" in local time.
export const toDate = (s) => new Date(s.replace(" ", "T"));

export const formatDate = (s) =>
  toDate(s).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
export const formatTime = (s) => toDate(s).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
export const day = (s) => toDate(s).getDate();
export const month = (s) => toDate(s).toLocaleDateString("en-IN", { month: "short" }).toUpperCase();

export const rupees = (n) =>
  Number(n).toLocaleString("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: Number(n) % 1 ? 2 : 0 });

// "2027-01-20T19:00" (datetime-local input) → "2027-01-20 19:00:00" (API format).
export const fromInput = (v) => `${v.replace("T", " ")}:00`;

export const mmss = (sec) => `${String(Math.floor(sec / 60)).padStart(2, "0")}:${String(sec % 60).padStart(2, "0")}`;
