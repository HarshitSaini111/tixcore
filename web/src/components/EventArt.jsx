// Poster for an event: the uploaded image, or generated art (a gradient picked from the event id)
// so every event looks distinct even without a poster.
const PALETTES = [
  ["#ff5c8a", "#8b5cf6", "#1b1033"],
  ["#ffb86b", "#ff5c8a", "#2a0f1a"],
  ["#5eead4", "#8b5cf6", "#0c1a24"],
  ["#8b5cf6", "#ff5c8a", "#0d0a1f"],
  ["#ffb86b", "#5eead4", "#10181a"],
  ["#ff5c8a", "#ffb86b", "#1f0d10"],
];

export default function EventArt({ event, className = "", big = false }) {
  if (event.poster_url) {
    return <img src={event.poster_url} alt={`${event.title} poster`} className={`h-full w-full object-cover ${className}`} />;
  }
  const [a, b, bg] = PALETTES[event.id % PALETTES.length];
  return (
    <div
      className={`relative h-full w-full overflow-hidden ${className}`}
      style={{ background: `radial-gradient(120% 90% at 15% 10%, ${a} 0%, transparent 55%), radial-gradient(90% 80% at 90% 100%, ${b} 0%, transparent 60%), ${bg}` }}
      aria-hidden="true"
    >
      {/* Stage light beams */}
      <div className="absolute -top-10 left-1/4 h-[140%] w-24 rotate-[20deg] bg-white/10 blur-2xl" />
      <div className="absolute -top-10 right-1/4 h-[140%] w-16 -rotate-[18deg] bg-white/10 blur-2xl" />
      <p className={`absolute inset-x-4 bottom-3 font-display uppercase leading-[0.85] text-white/90 mix-blend-overlay ${big ? "text-7xl sm:text-9xl" : "text-5xl"}`}>
        {event.title.split(" ").slice(0, 3).join(" ")}
      </p>
    </div>
  );
}
