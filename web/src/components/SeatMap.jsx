import { memo } from "react";
import { motion } from "motion/react";

// Seat grid, with the stage at the top. Each seat is a real <button> with a label, so it works with
// keyboard and screen readers. Held seats are striped, so status isn't told by color alone.
const Seat = memo(function Seat({ seat, selected, onToggle }) {
  const free = seat.status === "available";
  const style = selected
    ? "stage-gradient shadow-[0_0_14px_rgba(255,92,138,0.7)] scale-110"
    : free
      ? "bg-white/15 hover:bg-white/40 hover:scale-125"
      : seat.status === "held"
        ? "stripes"
        : "bg-white/[0.04]";
  return (
    <button
      type="button"
      disabled={!free && !selected}
      onClick={() => onToggle(seat.seat_number)}
      aria-pressed={selected}
      aria-label={`Seat ${seat.seat_number}, ${selected ? "selected" : seat.status}`}
      title={`Seat ${seat.seat_number}`}
      className={`aspect-square w-full rounded-[4px] transition-all duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose disabled:cursor-not-allowed ${style}`}
    />
  );
});

export default function SeatMap({ seats, selected, onToggle }) {
  // Wider than tall, like a real hall; seats stay a fixed small size however many there are.
  const cols = Math.min(40, Math.max(8, Math.ceil(Math.sqrt(seats.length * 2.5))));
  return (
    <div>
      {/* The stage */}
      <div className="mx-auto mb-10 max-w-xl">
        <div className="h-2 rounded-full stage-gradient opacity-80 shadow-[0_0_50px_rgba(255,92,138,0.6)]" />
        <p className="mt-3 text-center text-[11px] font-semibold uppercase tracking-[0.4em] text-mute">Stage</p>
      </div>
      <motion.div
        initial={{ opacity: 0, scale: 0.97 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.6 }}
        className="grid justify-center gap-1 overflow-x-auto pb-2 sm:gap-1.5"
        style={{ gridTemplateColumns: `repeat(${cols}, minmax(10px, 22px))` }}
      >
        {seats.map((s) => (
          <Seat key={s.id} seat={s} selected={selected.has(s.seat_number)} onToggle={onToggle} />
        ))}
      </motion.div>
      <div className="mt-8 flex flex-wrap justify-center gap-5 text-xs text-mute">
        {[
          ["bg-white/15", "Available"],
          ["stage-gradient", "Your pick"],
          ["stripes", "On hold"],
          ["bg-white/[0.04] border border-line", "Booked"],
        ].map(([cls, label]) => (
          <span key={label} className="flex items-center gap-2">
            <span className={`h-3.5 w-3.5 rounded-[4px] ${cls}`} /> {label}
          </span>
        ))}
      </div>
    </div>
  );
}
