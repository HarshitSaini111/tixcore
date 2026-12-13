import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams, useLocation } from "react-router";
import { AnimatePresence, motion } from "motion/react";
import { api } from "../lib/api.js";
import { useAuth } from "../lib/auth.jsx";
import { useToast } from "../lib/toast.jsx";
import { useConfirm } from "../lib/confirm.jsx";
import { formatDate, formatTime, rupees } from "../lib/format.js";
import { Button, Spinner, Empty } from "../components/ui.jsx";
import EventArt from "../components/EventArt.jsx";
import SeatMap from "../components/SeatMap.jsx";
import { useTitle } from "../lib/title.js";

const MAX_SEATS = 10; // the API allows at most 10 seats per booking

export default function EventDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const navigate = useNavigate();
  const location = useLocation();
  const [event, setEvent] = useState(null);
  useTitle(event?.title);
  const [seats, setSeats] = useState(null);
  const [error, setError] = useState(null);
  const [selected, setSelected] = useState(new Set());
  const [busy, setBusy] = useState(false);
  // One Idempotency-Key per selection: a double click or a retry after a network error
  // returns the same hold instead of booking twice. A new selection gets a new key.
  const key = useRef(crypto.randomUUID());

  const loadSeats = useCallback(
    () => api(`/events/${id}/seats`).then(({ data }) => setSeats(data)),
    [id]
  );

  useEffect(() => {
    api(`/events/${id}`).then(({ data }) => setEvent(data)).catch(setError);
    loadSeats().catch(() => {});
    // Live map: other people's holds and bookings show up within a few seconds.
    const t = setInterval(() => loadSeats().catch(() => {}), 5000);
    return () => clearInterval(t);
  }, [id, loadSeats]);

  // If someone else takes a seat you picked, drop it from your selection.
  useEffect(() => {
    if (!seats) return;
    const free = new Set(seats.seats.filter((s) => s.status === "available").map((s) => s.seat_number));
    setSelected((sel) => {
      const kept = [...sel].filter((n) => free.has(n));
      return kept.length === sel.size ? sel : new Set(kept);
    });
  }, [seats]);

  const toggle = useCallback(
    (n) => {
      key.current = crypto.randomUUID();
      setSelected((sel) => {
        const next = new Set(sel);
        if (next.has(n)) next.delete(n);
        else if (next.size >= MAX_SEATS) {
          toast(`At most ${MAX_SEATS} seats per booking`);
          return sel;
        } else next.add(n);
        return next;
      });
    },
    [toast]
  );

  const picked = useMemo(() => [...selected].sort((a, b) => a - b), [selected]);
  const total = event ? Number(event.price) * picked.length : 0;

  async function hold() {
    if (!user) return navigate("/login", { state: { from: location.pathname } });
    setBusy(true);
    try {
      const { data } = await api(`/events/${id}/bookings`, {
        method: "POST",
        body: { seat_numbers: picked },
        headers: { "Idempotency-Key": key.current },
      });
      navigate(`/bookings/${data.id}`);
    } catch (err) {
      toast(err.code === "SEAT_TAKEN" ? `Just taken: seat ${err.details.seat_numbers.join(", ")}. Pick another.` : err.message, "error");
      if (err.code === "SEAT_TAKEN") loadSeats();
    } finally {
      setBusy(false);
    }
  }

  async function uploadPoster(file) {
    const form = new FormData();
    form.append("poster", file);
    try {
      const { data } = await api(`/events/${id}/poster`, { method: "PUT", form });
      setEvent(data);
      toast("Poster updated", "success");
    } catch (err) {
      toast(err.message, "error");
    }
  }

  async function remove() {
    const ok = await confirm({
      title: "Delete event?",
      body: `"${event.title}" and its seat map will be removed for good. Events that already have bookings can't be deleted.`,
      action: "Delete event",
      danger: true,
    });
    if (!ok) return;
    try {
      await api(`/events/${id}`, { method: "DELETE" });
      toast("Event deleted", "success");
      navigate("/events");
    } catch (err) {
      toast(err.message, "error");
    }
  }

  if (error) return <main className="mx-auto max-w-3xl px-5 pt-40"><Empty title="Event not found">{error.message}</Empty></main>;
  if (!event) return <div className="pt-40"><Spinner /></div>;

  const isOwner = user?.id === event.organizer_id;
  const started = new Date(event.starts_at.replace(" ", "T")) <= new Date();

  return (
    <>
      {/* Banner */}
      <section className="relative h-[70svh] min-h-[480px] overflow-hidden">
        <motion.div initial={{ scale: 1.15 }} animate={{ scale: 1 }} transition={{ duration: 1.4, ease: [0.22, 1, 0.36, 1] }} className="absolute inset-0">
          <EventArt event={event} big />
        </motion.div>
        <div className="absolute inset-0 bg-gradient-to-t from-ink via-ink/40 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 mx-auto max-w-7xl px-5 pb-12 sm:px-8">
          <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.3 }} className="text-sm font-semibold uppercase tracking-[0.25em] text-amber">
            {formatDate(event.starts_at)} · {formatTime(event.starts_at)}
          </motion.p>
          <motion.h1
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.2, duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
            className="mt-3 max-w-5xl font-display text-6xl uppercase leading-[0.88] sm:text-8xl"
          >
            {event.title}
          </motion.h1>
          <p className="mt-4 text-lg text-zinc-300">{event.venue}, {event.city}</p>
        </div>
      </section>

      <main className="mx-auto max-w-7xl px-5 pb-40 sm:px-8">
        <div className="grid gap-6 py-10 md:grid-cols-[2fr_1fr]">
          <div>
            <h2 className="text-xs font-semibold uppercase tracking-[0.2em] text-mute">About</h2>
            <p className="mt-3 max-w-2xl whitespace-pre-line text-lg leading-relaxed text-zinc-300">
              {event.description || "No description yet."}
            </p>
          </div>
          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-3xl border border-line bg-line self-start">
            <div className="bg-panel p-5">
              <p className="text-xs uppercase tracking-[0.15em] text-mute">Price</p>
              <p className="mt-1 font-display text-3xl">{Number(event.price) ? rupees(event.price) : "FREE"}</p>
            </div>
            <div className="bg-panel p-5">
              <p className="text-xs uppercase tracking-[0.15em] text-mute">Seats left</p>
              <p className="mt-1 font-display text-3xl">{(seats?.available_seats ?? event.available_seats).toLocaleString("en-IN")}</p>
            </div>
          </div>
        </div>

        {isOwner && (
          <div className="mb-10 flex flex-wrap items-center gap-3 rounded-3xl border border-amber/30 bg-amber/5 p-5">
            <p className="mr-auto text-sm text-amber">You're the organizer of this event.</p>
            <Button to={`/organizer/events/${event.id}/edit`} variant="ghost" className="py-2.5">Edit</Button>
            <Button to={`/organizer/events/${event.id}/attendees`} variant="ghost" className="py-2.5">Attendees</Button>
            <label className="cursor-pointer rounded-full border border-line bg-white/5 px-5 py-2.5 text-sm font-semibold hover:bg-white/10">
              Upload poster
              <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => e.target.files[0] && uploadPoster(e.target.files[0])} />
            </label>
            <Button variant="danger" onClick={remove}>Delete event</Button>
          </div>
        )}

        <section className="rounded-[32px] border border-line bg-panel/60 p-5 sm:p-10">
          <div className="mb-10 flex flex-wrap items-end justify-between gap-4">
            <h2 className="font-display text-5xl uppercase">Pick your <span className="font-serif italic normal-case text-stage">seats</span></h2>
            <p className="text-sm text-mute">Live · refreshes every 5 s · up to {MAX_SEATS} seats</p>
          </div>
          {started ? (
            <Empty title="This event has started">Bookings are closed.</Empty>
          ) : seats ? (
            <SeatMap seats={seats.seats} selected={selected} onToggle={toggle} />
          ) : (
            <Spinner />
          )}
        </section>
      </main>

      {/* Checkout bar slides up once seats are picked */}
      <AnimatePresence>
        {picked.length > 0 && (
          <motion.div
            initial={{ y: 120, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 120, opacity: 0 }}
            transition={{ type: "spring", stiffness: 260, damping: 28 }}
            className="fixed inset-x-0 bottom-4 z-40 px-4"
          >
            <div className="mx-auto flex max-w-3xl items-center gap-4 rounded-full border border-white/15 bg-ink/85 py-2 pl-6 pr-2 shadow-[0_20px_80px_-10px_rgba(255,92,138,0.5)] backdrop-blur-xl">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">
                  {picked.length} seat{picked.length > 1 ? "s" : ""} · <span className="text-mute">#{picked.join(", #")}</span>
                </p>
                <p className="font-display text-2xl tracking-wide">{rupees(total)}</p>
              </div>
              <Button variant="stage" onClick={hold} disabled={busy} className="px-7 py-4">
                {busy ? "Holding…" : user ? "Hold for 10 min →" : "Sign in to book →"}
              </Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
