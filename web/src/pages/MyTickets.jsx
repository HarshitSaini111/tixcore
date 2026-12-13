import { useEffect, useState } from "react";
import { api } from "../lib/api.js";
import { Page, Empty, Button, Reveal, SkeletonList } from "../components/ui.jsx";
import Ticket from "../components/Ticket.jsx";
import { useTitle } from "../lib/title.js";

const GROUPS = [
  ["pending", "Awaiting payment"],
  ["confirmed", "Your tickets"],
  ["past", "Cancelled & expired"],
];

export default function MyTickets() {
  useTitle("My tickets");
  const [bookings, setBookings] = useState(null);
  useEffect(() => {
    api("/me/bookings").then(({ data }) => setBookings(data)).catch(() => setBookings([]));
  }, []);

  const group = (g) => (bookings ?? []).filter((b) => (g === "past" ? ["cancelled", "expired"].includes(b.status) : b.status === g));

  return (
    <Page className="max-w-4xl">
      <h1 className="font-display text-7xl uppercase leading-[0.85] sm:text-8xl">
        My <span className="font-serif italic normal-case text-stage">tickets</span>
      </h1>
      {!bookings ? (
        <SkeletonList count={3} className="mt-14 space-y-4" item="h-40 rounded-[28px]" />
      ) : bookings.length === 0 ? (
        <div className="mt-12">
          <Empty title="No tickets yet">
            <Button to="/events" className="mt-4">Find something to see →</Button>
          </Empty>
        </div>
      ) : (
        GROUPS.map(([g, title]) =>
          group(g).length ? (
            <section key={g} className="mt-14">
              <h2 className="text-xs font-semibold uppercase tracking-[0.2em] text-mute">{title}</h2>
              <div className="mt-4 space-y-4">
                {group(g).map((b, i) => (
                  <Reveal key={b.id} delay={Math.min(i, 5) * 0.05}><Ticket booking={b} /></Reveal>
                ))}
              </div>
            </section>
          ) : null
        )
      )}
    </Page>
  );
}
