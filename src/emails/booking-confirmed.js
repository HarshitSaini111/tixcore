// The "your booking is confirmed" email, as plain text and HTML.
// Event titles and venues are typed by organizers, so every value is escaped before it goes
// into the HTML: a title like <script>…</script> shows up as text instead of running.
const escapeHtml = (v) =>
  String(v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export function bookingConfirmedEmail({ bookingId, name, title, venue, city, startsAt, seatNumbers, totalAmount }) {
  const seats = seatNumbers.join(", ");
  const rows = [
    ["Booking", `#${bookingId}`],
    ["Event", title],
    ["When", startsAt],
    ["Where", `${venue}, ${city}`],
    ["Seats", seats],
    ["Total", `₹${totalAmount}`],
  ];
  return {
    // No line breaks in a header: they could be used to sneak in extra headers.
    subject: `Booking confirmed: ${title}`.replace(/[\r\n]+/g, " ").slice(0, 255),
    text: [`Hi ${name},`, "", "Your booking is confirmed.", "", ...rows.map(([k, v]) => `${k}: ${v}`), "", "See you there!", "TixCore"].join("\n"),
    html: `<p>Hi ${escapeHtml(name)},</p>
<p>Your booking is confirmed.</p>
<table cellpadding="4">${rows.map(([k, v]) => `<tr><th align="left">${k}</th><td>${escapeHtml(v)}</td></tr>`).join("")}</table>
<p>See you there!<br>TixCore</p>`,
  };
}
