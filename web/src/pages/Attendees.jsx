import { useEffect, useMemo, useState } from "react";
import { useParams } from "react-router";
import { api } from "../lib/api.js";
import { formatDate, formatTime, rupees } from "../lib/format.js";
import { Page, Button, Empty, Spinner, inputCls } from "../components/ui.jsx";
import { useTitle } from "../lib/title.js";

// A spreadsheet cell can start with = + - @ and run as a formula ("CSV injection"); a leading '
// makes Excel/Sheets show it as plain text. Quotes are doubled so commas and quotes stay inside the cell.
const cell = (v) => {
  const s = String(v);
  return `"${(/^[=+\-@]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
};

function downloadCsv(event, rows) {
  const lines = [["Booking", "Name", "Email", "Seats", "Amount", "Booked at", "Checked in at"], ...rows.map((a) => [a.booking_id, a.name, a.email, a.seat_numbers.join(" "), a.total_amount, a.created_at, a.checked_in_at ?? ""])];
  const blob = new Blob([lines.map((l) => l.map(cell).join(",")).join("\n")], { type: "text/csv" });
  const link = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: `attendees-event-${event.id}.csv` });
  link.click();
  URL.revokeObjectURL(link.href);
}

// /organizer/events/:id/attendees: who is coming (confirmed bookings only).
export default function Attendees() {
  const { id } = useParams();
  const [event, setEvent] = useState(null);
  useTitle(event && `Attendees · ${event.title}`);
  const [rows, setRows] = useState(null);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");

  useEffect(() => {
    Promise.all([api(`/events/${id}`), api(`/events/${id}/attendees`)])
      .then(([e, a]) => { setEvent(e.data); setRows(a.data); })
      .catch((err) => setError(err.status === 403 ? "This event belongs to another organizer." : err.message));
  }, [id]);

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return rows?.filter((a) => !needle || `${a.name} ${a.email} ${a.booking_id}`.toLowerCase().includes(needle));
  }, [rows, q]);

  if (error) return <Page className="max-w-3xl"><Empty title="Can't show attendees">{error}</Empty></Page>;
  if (!rows) return <div className="pt-40"><Spinner /></div>;
  const seats = rows.reduce((n, a) => n + a.seat_numbers.length, 0);
  const inside = rows.filter((a) => a.checked_in_at).length;

  return (
    <Page className="max-w-5xl">
      <Button to="/organizer" variant="ghost" className="mb-8 px-4 py-2 text-xs">← Dashboard</Button>
      <p className="text-xs font-semibold uppercase tracking-[0.15em] text-amber">{formatDate(event.starts_at)} · {formatTime(event.starts_at)}</p>
      <h1 className="mt-2 font-display text-6xl uppercase leading-[0.9] sm:text-7xl">{event.title}</h1>
      <p className="mt-3 text-mute">{rows.length} bookings · {seats} of {event.total_seats} seats · <span className="text-mint">{inside} checked in</span></p>

      <div className="mt-10 flex flex-col gap-3 sm:flex-row">
        <input className={inputCls} placeholder="Search name, email or booking #" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search attendees" />
        <Button to={`/organizer/events/${id}/check-in`} variant="ghost" className="shrink-0">Check-in</Button>
        <Button variant="ghost" className="shrink-0" disabled={!rows.length} onClick={() => downloadCsv(event, rows)}>Download CSV</Button>
      </div>

      {shown.length === 0 ? (
        <div className="mt-8"><Empty title={rows.length ? "No match" : "No attendees yet"}>{rows.length ? "Try another search." : "Confirmed bookings show up here."}</Empty></div>
      ) : (
        <div className="mt-8 overflow-x-auto rounded-[24px] border border-line">
          <table className="w-full text-left text-sm">
            <thead className="bg-white/[0.03] text-xs uppercase tracking-[0.12em] text-mute">
              <tr>
                <th className="px-5 py-4 font-semibold">Booking</th>
                <th className="px-5 py-4 font-semibold">Attendee</th>
                <th className="px-5 py-4 font-semibold">Seats</th>
                <th className="px-5 py-4 font-semibold">Door</th>
                <th className="px-5 py-4 text-right font-semibold">Paid</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {shown.map((a) => (
                <tr key={a.booking_id} className="transition hover:bg-white/[0.02]">
                  <td className="px-5 py-4 font-mono text-mute">#{String(a.booking_id).padStart(5, "0")}</td>
                  <td className="px-5 py-4">
                    <p className="font-semibold text-zinc-100">{a.name}</p>
                    <p className="text-xs text-mute">{a.email}</p>
                  </td>
                  <td className="px-5 py-4 font-display text-lg">{a.seat_numbers.join(" · ")}</td>
                  <td className="px-5 py-4">{a.checked_in_at ? <span className="text-mint">✓ {a.checked_in_at.slice(11, 16)}</span> : <span className="text-mute">—</span>}</td>
                  <td className="px-5 py-4 text-right">{Number(a.total_amount) ? rupees(a.total_amount) : "Free"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Page>
  );
}
