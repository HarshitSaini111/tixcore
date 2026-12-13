import { useEffect, useState } from "react";
import { mmss } from "../lib/format.js";

// Ring timer for a seat hold. Counts down locally from the server's hold_seconds_left.
export default function Countdown({ seconds, total = 600, onEnd }) {
  const [left, setLeft] = useState(seconds);
  useEffect(() => setLeft(seconds), [seconds]);
  useEffect(() => {
    if (left <= 0) {
      onEnd?.();
      return;
    }
    const t = setTimeout(() => setLeft((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [left, onEnd]);

  const r = 70;
  const c = 2 * Math.PI * r;
  const urgent = left <= 60;
  return (
    <div className="relative mx-auto h-44 w-44" role="timer" aria-label={`${mmss(Math.max(left, 0))} left to pay`}>
      <svg viewBox="0 0 160 160" className="h-full w-full -rotate-90">
        <defs>
          <linearGradient id="ring" x1="0" x2="1">
            <stop offset="0" stopColor="#ffb86b" />
            <stop offset=".5" stopColor="#ff5c8a" />
            <stop offset="1" stopColor="#8b5cf6" />
          </linearGradient>
        </defs>
        <circle cx="80" cy="80" r={r} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="8" />
        <circle
          cx="80" cy="80" r={r} fill="none" stroke="url(#ring)" strokeWidth="8" strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - Math.max(left, 0) / total)}
          style={{ transition: "stroke-dashoffset 1s linear" }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className={`font-display text-5xl tabular-nums tracking-wide ${urgent ? "text-rose" : ""}`}>{mmss(Math.max(left, 0))}</span>
        <span className="mt-1 text-[10px] font-semibold uppercase tracking-[0.3em] text-mute">to pay</span>
      </div>
    </div>
  );
}
