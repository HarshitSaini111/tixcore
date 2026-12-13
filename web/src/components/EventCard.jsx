import { Link } from "react-router";
import { motion } from "motion/react";
import EventArt from "./EventArt.jsx";
import { day, month, formatTime, rupees } from "../lib/format.js";

export default function EventCard({ event, index = 0 }) {
  const left = event.available_seats;
  const soldPct = Math.round(((event.total_seats - left) / event.total_seats) * 100);
  return (
    <motion.div
      initial={{ opacity: 0, y: 30 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-40px" }}
      transition={{ duration: 0.6, delay: (index % 3) * 0.08, ease: [0.22, 1, 0.36, 1] }}
    >
      <Link
        to={`/events/${event.id}`}
        className="group block overflow-hidden rounded-[28px] border border-line bg-panel transition duration-500 hover:-translate-y-1 hover:border-white/20 hover:shadow-[0_30px_80px_-20px_rgba(255,92,138,0.35)]"
      >
        <div className="relative aspect-[4/3] overflow-hidden">
          <div className="h-full w-full transition duration-700 group-hover:scale-105">
            <EventArt event={event} />
          </div>
          <div className="absolute left-4 top-4 rounded-2xl border border-white/15 bg-ink/60 px-3 py-2 text-center backdrop-blur-md">
            <p className="font-display text-2xl leading-none">{day(event.starts_at)}</p>
            <p className="mt-1 text-[10px] font-bold tracking-[0.2em] text-amber">{month(event.starts_at)}</p>
          </div>
          {left === 0 && (
            <span className="absolute right-4 top-4 rounded-full bg-rose px-3 py-1 text-xs font-bold uppercase text-ink">Sold out</span>
          )}
        </div>
        <div className="p-5">
          <div className="flex items-start justify-between gap-4">
            <h3 className="text-lg font-semibold leading-snug">{event.title}</h3>
            <p className="shrink-0 font-display text-xl tracking-wide">{Number(event.price) ? rupees(event.price) : "FREE"}</p>
          </div>
          <p className="mt-1 text-sm text-mute">
            {event.venue}, {event.city} · {formatTime(event.starts_at)}
          </p>
          <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-white/5">
            <div className="stage-gradient h-full rounded-full" style={{ width: `${Math.max(soldPct, 2)}%` }} />
          </div>
          <p className="mt-2 text-xs text-mute">
            <span className="text-zinc-200">{left.toLocaleString("en-IN")}</span> of {event.total_seats.toLocaleString("en-IN")} seats left
          </p>
        </div>
      </Link>
    </motion.div>
  );
}
