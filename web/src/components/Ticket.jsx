import { Link } from "react-router";
import { formatDate, formatTime, rupees } from "../lib/format.js";

const BADGE = {
  confirmed: "bg-mint/15 text-mint border-mint/30",
  pending: "bg-amber/15 text-amber border-amber/30",
  cancelled: "bg-white/5 text-mute border-line",
  expired: "bg-white/5 text-mute border-line",
};
const LABEL = { confirmed: "Confirmed", pending: "Awaiting payment", cancelled: "Cancelled", expired: "Hold expired" };

// A ticket stub: event on the left, a perforated tear line, seats and status on the right.
export default function Ticket({ booking, link = true }) {
  const inner = (
    <div className={`relative flex overflow-hidden rounded-[28px] border border-line bg-panel transition ${link ? "hover:border-white/20" : ""} ${booking.status === "cancelled" || booking.status === "expired" ? "opacity-60" : ""}`}>
      <div className="flex-1 p-6">
        <span className={`inline-block rounded-full border px-3 py-1 text-[11px] font-semibold uppercase tracking-wider ${BADGE[booking.status]}`}>
          {LABEL[booking.status]}
        </span>
        {booking.payment_status && (
          <span className={`ml-2 inline-block rounded-full border px-3 py-1 text-[11px] font-semibold uppercase tracking-wider ${booking.payment_status === "paid" ? "border-mint/30 text-mint" : "border-amber/30 text-amber"}`}>
            {booking.payment_status === "paid" ? "Paid" : "Refunded"}
          </span>
        )}
        {booking.checked_in_at && (
          <span className="ml-2 inline-block rounded-full border border-violet/40 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-violet">Checked in</span>
        )}
        <h3 className="mt-4 font-display text-3xl uppercase leading-none tracking-wide">{booking.event.title}</h3>
        <p className="mt-2 text-sm text-mute">
          {formatDate(booking.event.starts_at)} · {formatTime(booking.event.starts_at)}
          <br />
          {booking.event.venue}, {booking.event.city}
        </p>
      </div>
      {/* Perforation: two notches and a dashed line */}
      <div className="relative w-0 border-l-2 border-dashed border-line">
        <span className="absolute -left-3 -top-3 h-6 w-6 rounded-full bg-ink" />
        <span className="absolute -bottom-3 -left-3 h-6 w-6 rounded-full bg-ink" />
      </div>
      <div className="flex w-36 flex-col justify-between p-6 sm:w-44">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-mute">Seats</p>
          <p className="mt-1 font-display text-2xl leading-tight">{booking.seat_numbers.join(" · ")}</p>
        </div>
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-mute">#{String(booking.id).padStart(5, "0")}</p>
          <p className="font-display text-xl">{rupees(booking.total_amount)}</p>
        </div>
      </div>
    </div>
  );
  return link ? <Link to={`/bookings/${booking.id}`} className="block">{inner}</Link> : inner;
}
