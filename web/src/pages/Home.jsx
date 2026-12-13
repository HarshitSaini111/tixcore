import { useEffect, useMemo, useRef, useState } from "react";
import { motion, useMotionValue, useSpring, useInView, animate, useScroll, useTransform } from "motion/react";
import { api } from "../lib/api.js";
import { Button, Reveal, Eyebrow } from "../components/ui.jsx";
import EventCard from "../components/EventCard.jsx";
import { useTitle } from "../lib/title.js";

// Hero background: a venue's worth of seats, lighting up one after another.
function SeatField() {
  const seats = useMemo(
    () =>
      Array.from({ length: 36 * 16 }, (_, i) => {
        const r = (Math.sin(i * 12.9898) * 43758.5453) % 1; // fixed pseudo-random, same every render
        const x = Math.abs(r);
        return { delay: `${(x * 14).toFixed(2)}s`, d: `${(6 + x * 8).toFixed(2)}s` };
      }),
    []
  );
  return (
    <div
      className="absolute inset-0 grid gap-2 p-6 opacity-70 [mask-image:radial-gradient(ellipse_at_center,black_10%,transparent_70%)]"
      style={{ gridTemplateColumns: "repeat(36, minmax(0, 1fr))", perspective: "800px" }}
      aria-hidden="true"
    >
      {seats.map((s, i) => (
        <span key={i} className="seat-glow aspect-square rounded-[4px]" style={{ "--delay": s.delay, "--d": s.d }} />
      ))}
    </div>
  );
}

const WORDS = [
  { t: "The", cls: "" },
  { t: "last", cls: "" },
  { t: "seat", cls: "" },
  { t: "is", cls: "" },
  { t: "yours.", cls: "font-serif italic normal-case text-stage pr-2" },
];

function Hero() {
  // A soft spotlight that follows the mouse.
  const mx = useMotionValue(-1000);
  const my = useMotionValue(-1000);
  const x = useSpring(mx, { stiffness: 120, damping: 20 });
  const y = useSpring(my, { stiffness: 120, damping: 20 });
  const ref = useRef(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end start"] });
  const fade = useTransform(scrollYProgress, [0, 0.8], [1, 0]);
  const lift = useTransform(scrollYProgress, [0, 1], [0, -120]);

  return (
    <section
      ref={ref}
      onMouseMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        mx.set(e.clientX - r.left);
        my.set(e.clientY - r.top);
      }}
      className="relative flex min-h-[100svh] items-center justify-center overflow-hidden"
    >
      <SeatField />
      <motion.div
        className="pointer-events-none absolute h-[520px] w-[520px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-rose/20 blur-[120px]"
        style={{ left: x, top: y }}
      />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-48 bg-gradient-to-t from-ink to-transparent" />

      <motion.div style={{ opacity: fade, y: lift }} className="relative z-10 mx-auto max-w-6xl px-5 text-center">
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }}>
          <Eyebrow>● Live seat maps · 10-minute holds</Eyebrow>
        </motion.div>
        <h1 className="mt-8 font-display text-[clamp(3.5rem,13vw,11rem)] uppercase leading-[0.86] tracking-tight">
          {WORDS.map((w, i) => (
            <span key={i} className="inline-block overflow-hidden align-bottom">
              <motion.span
                className={`inline-block ${w.cls}`}
                initial={{ y: "110%" }}
                animate={{ y: 0 }}
                transition={{ duration: 0.9, delay: 0.3 + i * 0.09, ease: [0.22, 1, 0.36, 1] }}
              >
                {w.t}&nbsp;
              </motion.span>
            </span>
          ))}
        </h1>
        <motion.p
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.9, duration: 0.7 }}
          className="mx-auto mt-8 max-w-xl text-base text-mute sm:text-lg"
        >
          Concerts, comedy and meetups. Pick your seats on a live map, hold them for 10 minutes, pay. Even
          when thousands click at once, every seat is sold exactly once.
        </motion.p>
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 1.05, duration: 0.7 }}
          className="mt-10 flex flex-wrap items-center justify-center gap-3"
        >
          <Button to="/events" className="px-8 py-4 text-base">Find events →</Button>
          <Button to="/#how" variant="ghost" className="px-8 py-4 text-base">How it works</Button>
        </motion.div>
      </motion.div>
    </section>
  );
}

function Marquee({ items }) {
  const row = [...items, ...items];
  return (
    <div className="relative overflow-hidden border-y border-line py-6 [mask-image:linear-gradient(90deg,transparent,black_10%,black_90%,transparent)]">
      <div className="marquee flex w-max gap-10">
        {row.map((t, i) => (
          <span key={i} className="flex items-center gap-10 font-display text-4xl uppercase tracking-wide text-zinc-200 sm:text-6xl">
            {t}
            <span className="text-stage text-3xl">✦</span>
          </span>
        ))}
      </div>
    </div>
  );
}

function CountUp({ to, suffix = "", decimals = 0 }) {
  const ref = useRef(null);
  const inView = useInView(ref, { once: true });
  const [v, setV] = useState(0);
  useEffect(() => {
    if (!inView) return;
    const c = animate(0, to, { duration: 1.8, ease: [0.22, 1, 0.36, 1], onUpdate: setV });
    return () => c.stop();
  }, [inView, to]);
  return (
    <span ref={ref}>
      {v.toLocaleString("en-IN", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}
      {suffix}
    </span>
  );
}

// Real numbers from the project's load test (README → Load test).
const STATS = [
  { to: 0, suffix: "", label: "seats ever sold twice", note: "across 24,949 bookings under load" },
  { to: 3361, suffix: "/s", label: "booking requests", note: "everyone fighting for the same 5,000 seats" },
  { to: 2.7, suffix: " ms", decimals: 1, label: "cached search", note: "vs 89 ms straight from MySQL" },
  { to: 10, suffix: " min", label: "seat holds", note: "unpaid holds free themselves" },
];

const STEPS = [
  ["Pick", "Choose seats on the live map. Seats held by others show up striped, and the map refreshes every few seconds."],
  ["Hold", "Your seats are locked for you for 10 minutes. Nobody else can take them, even in a rush of thousands."],
  ["Pay", "Confirm before the timer ends and your ticket is yours. The confirmation lands in your inbox."],
];

export default function Home() {
  useTitle(null);
  const [events, setEvents] = useState([]);
  useEffect(() => {
    api("/events?limit=6").then(({ data }) => setEvents(data)).catch(() => {});
  }, []);
  const ticker = events.length ? events.map((e) => e.title) : ["Live music", "Stand-up", "Meetups", "Festivals"];

  return (
    <>
      <Hero />
      <Marquee items={ticker} />

      <section className="mx-auto max-w-7xl px-5 py-28 sm:px-8">
        <Reveal className="flex flex-wrap items-end justify-between gap-6">
          <div>
            <Eyebrow>On sale now</Eyebrow>
            <h2 className="mt-5 font-display text-6xl uppercase leading-[0.9] sm:text-8xl">
              Coming <span className="font-serif italic normal-case text-stage">up</span>
            </h2>
          </div>
          <Button to="/events" variant="ghost">All events →</Button>
        </Reveal>
        <div className="mt-14 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {events.map((e, i) => <EventCard key={e.id} event={e} index={i} />)}
        </div>
      </section>

      <section id="how" className="relative overflow-hidden border-y border-line bg-panel/50 py-28">
        <div className="pointer-events-none absolute -left-40 top-10 h-96 w-96 rounded-full bg-violet/20 blur-[140px]" />
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <Reveal>
            <h2 className="max-w-4xl font-display text-6xl uppercase leading-[0.9] sm:text-8xl">
              Three taps. <span className="font-serif italic normal-case text-stage">Zero</span> double bookings.
            </h2>
          </Reveal>
          <div className="mt-16 grid gap-6 md:grid-cols-3">
            {STEPS.map(([title, text], i) => (
              <Reveal key={title} delay={i * 0.1}>
                <div className="group h-full rounded-[28px] border border-line bg-ink/60 p-8 transition duration-500 hover:border-rose/40">
                  <p className="font-display text-7xl text-white/10 transition group-hover:text-stage">0{i + 1}</p>
                  <h3 className="mt-6 font-display text-4xl uppercase tracking-wide">{title}</h3>
                  <p className="mt-3 text-mute">{text}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-5 py-28 sm:px-8">
        <Reveal>
          <Eyebrow>Built for the rush</Eyebrow>
          <h2 className="mt-5 max-w-4xl font-display text-6xl uppercase leading-[0.9] sm:text-8xl">
            When the gates open, it <span className="font-serif italic normal-case text-stage">holds</span>.
          </h2>
        </Reveal>
        <div className="mt-16 grid gap-px overflow-hidden rounded-[28px] border border-line bg-line sm:grid-cols-2 lg:grid-cols-4">
          {STATS.map((s) => (
            <div key={s.label} className="bg-ink p-8">
              <p className="font-display text-6xl tracking-wide"><CountUp {...s} /></p>
              <p className="mt-3 font-semibold">{s.label}</p>
              <p className="mt-1 text-sm text-mute">{s.note}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="relative overflow-hidden px-5 pb-28">
        <Reveal className="relative mx-auto max-w-7xl overflow-hidden rounded-[40px] border border-line p-12 text-center sm:p-20">
          <div className="stage-gradient absolute inset-0 opacity-20" />
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_120%,rgba(255,92,138,0.4),transparent_60%)]" />
          <h2 className="relative font-display text-6xl uppercase leading-[0.9] sm:text-9xl">Grab a seat</h2>
          <p className="relative mx-auto mt-5 max-w-md text-zinc-300">The best ones go first. Your 10 minutes start when you pick.</p>
          <Button to="/events" className="relative mt-10 px-10 py-4 text-base">Browse events →</Button>
        </Reveal>
      </section>
    </>
  );
}
