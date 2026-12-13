import { useEffect, useState } from "react";
import { Link } from "react-router";
import { api } from "../lib/api.js";
import { useAuth } from "../lib/auth.jsx";
import { formatDate, formatTime, rupees, toDate } from "../lib/format.js";
import { Page, Button, Empty, Reveal, SkeletonList } from "../components/ui.jsx";
import EventArt from "../components/EventArt.jsx";
import { useTitle } from "../lib/title.js";

function Stat({ label, value, accent }) {
  return (
    <div className="rounded-[24px] border border-line bg-panel p-6">
      <p className="text-xs font-semibold uppercase tracking-[0.15em] text-mute">{label}</p>
      <p className={`mt-3 font-display text-5xl leading-none ${accent ? "text-stage" : ""}`}>{value}</p>
    </div>
  );
}

// Sold (solid) and held (striped) as parts of one bar.
function SalesBar({ sold, held, total }) {
  const pct = (n) => `${Math.min(100, (n / total) * 100)}%`;
  return (
    <div>
      <div className="flex h-2 overflow-hidden rounded-full bg-white/5" role="img" aria-label={`${sold} of ${total} sold, ${held} held`}>
        <div className="stage-gradient" style={{ width: pct(sold) }} />
        <div className="stripes bg-amber/40" style={{ width: pct(held) }} />
      </div>
      <p className="mt-2 text-xs text-mute">
        <span className="font-semibold text-zinc-200">{sold}</span> / {total} sold
        {held > 0 && <span className="text-amber"> · {held} being paid for</span>}
      </p>
    </div>
  );
}

// /organizer: the organizer's events with sales, and links to edit them or see attendees.
export default function Organizer() {
  useTitle("Dashboard");
  const { user } = useAuth();
  const [events, setEvents] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (user?.role !== "organizer") return;
    api("/me/events").then(({ data }) => setEvents(data)).catch((err) => setError(err.message));
  }, [user?.role]);

  if (user?.role !== "organizer") {
    return <Page className="max-w-3xl"><Empty title="Organizers only">Create an organizer account to host events.</Empty></Page>;
  }
  if (error) return <Page className="max-w-3xl"><Empty title="Couldn't load your events">{error}</Empty></Page>;
  if (!events) {
    return (
      <Page>
        <h1 className="font-display text-7xl uppercase leading-[0.85] sm:text-8xl">Your <span className="font-serif italic normal-case text-stage">stage</span></h1>
        <SkeletonList count={3} className="mt-10 grid gap-4 sm:grid-cols-3" item="h-32 rounded-[24px]" />
        <SkeletonList count={3} className="mt-12 space-y-4" item="h-36 rounded-[28px]" />
      </Page>
    );
  }

  const totals = events.reduce(
    (t, e) => ({ revenue: t.revenue + Number(e.revenue), sold: t.sold + e.sold, upcoming: t.upcoming + (toDate(e.starts_at) > new Date()) }),
    { revenue: 0, sold: 0, upcoming: 0 }
  );

  return (
    <Page>
      <div className="flex flex-wrap items-end justify-between gap-6">
        <h1 className="font-display text-7xl uppercase leading-[0.85] sm:text-8xl">
          Your <span className="font-serif italic normal-case text-stage">stage</span>
        </h1>
        <Button to="/organizer/new" variant="stage">+ New event</Button>
      </div>

      <div className="mt-10 grid gap-4 sm:grid-cols-3">
        <Stat label="Revenue" value={rupees(totals.revenue)} accent />
        <Stat label="Tickets sold" value={totals.sold.toLocaleString("en-IN")} />
        <Stat label="Upcoming events" value={totals.upcoming} />
      </div>

      {events.length === 0 ? (
        <div className="mt-12">
          <Empty title="No events yet">
            <Button to="/organizer/new" className="mt-4">Host your first event →</Button>
          </Empty>
        </div>
      ) : (
        <ul className="mt-12 space-y-4">
          {events.map((e, i) => {
            const past = toDate(e.starts_at) <= new Date();
            return (
              <Reveal key={e.id} delay={Math.min(i, 6) * 0.04}>
                <li className={`grid items-center gap-5 rounded-[28px] border border-line bg-panel p-4 sm:grid-cols-[120px_1fr_200px_auto] ${past ? "opacity-60" : ""}`}>
                  <Link to={`/events/${e.id}`} className="block aspect-[4/3] overflow-hidden rounded-2xl sm:aspect-square">
                    <EventArt event={e} />
                  </Link>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold uppercase tracking-[0.15em] text-amber">
                      {past ? "Ended" : `${formatDate(e.starts_at)} · ${formatTime(e.starts_at)}`}
                    </p>
                    <h2 className="mt-1 truncate font-display text-3xl uppercase leading-none">{e.title}</h2>
                    <p className="mt-1 truncate text-sm text-mute">{e.venue}, {e.city} · {Number(e.price) ? rupees(e.price) : "Free"}</p>
                  </div>
                  <div>
                    <SalesBar sold={e.sold} held={e.held} total={e.total_seats} />
                    <p className="mt-1 font-display text-2xl">{rupees(e.revenue)}</p>
                  </div>
                  <div className="flex gap-2 sm:flex-col">
                    <Button to={`/organizer/events/${e.id}/attendees`} variant="ghost" className="px-4 py-2 text-xs">Attendees ({e.bookings})</Button>
                    {!past && <Button to={`/organizer/events/${e.id}/check-in`} variant="ghost" className="px-4 py-2 text-xs">Check-in</Button>}
                    {!past && <Button to={`/organizer/events/${e.id}/edit`} variant="ghost" className="px-4 py-2 text-xs">Edit</Button>}
                  </div>
                </li>
              </Reveal>
            );
          })}
        </ul>
      )}
    </Page>
  );
}
