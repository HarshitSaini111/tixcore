import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { api } from "../lib/api.js";
import { useAuth } from "../lib/auth.jsx";
import { useToast } from "../lib/toast.jsx";
import { fromInput } from "../lib/format.js";
import { Page, Button, Field, Empty, Spinner, inputCls } from "../components/ui.jsx";
import EventArt from "../components/EventArt.jsx";
import { useTitle } from "../lib/title.js";

// Earliest allowed start: now, as "YYYY-MM-DDTHH:MM" in local time for the datetime-local input.
const nowInput = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);

// API time "2027-01-20 19:00:00" → "2027-01-20T19:00" for the datetime-local input.
const toInput = (s) => s.slice(0, 16).replace(" ", "T");
const formOf = (e) => ({
  title: e.title, description: e.description ?? "", venue: e.venue, city: e.city,
  starts_at: toInput(e.starts_at), total_seats: e.total_seats, price: Number(e.price),
});

// /organizer/new creates an event; /organizer/events/:id/edit edits one (same form).
export default function EventEditor() {
  const { id } = useParams();
  const editing = Boolean(id);
  useTitle(editing ? "Edit event" : "New event");
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [original, setOriginal] = useState(null); // the event as loaded, to send only what changed
  const [missing, setMissing] = useState(false);
  const [form, setForm] = useState({ title: "", description: "", venue: "", city: "", starts_at: "", total_seats: 100, price: 499 });
  const [poster, setPoster] = useState(null);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  useEffect(() => {
    if (!editing) return;
    api(`/events/${id}`)
      .then(({ data }) => {
        if (data.organizer_id !== user?.id) return setMissing(true); // the API would refuse the save anyway
        setOriginal(data);
        setForm(formOf(data));
      })
      .catch(() => setMissing(true));
  }, [editing, id, user?.id]);

  if (user?.role !== "organizer") {
    return <Page className="max-w-3xl"><Empty title="Organizers only">Create an organizer account to host events.</Empty></Page>;
  }
  if (missing) return <Page className="max-w-3xl"><Empty title="Event not found">It may have been deleted, or it belongs to another organizer.</Empty></Page>;
  if (editing && !original) return <div className="pt-40"><Spinner /></div>;

  // Body for the API in its formats. When editing, only fields that changed (an unchanged start
  // time that has since passed would otherwise fail the "must be in the future" check).
  function payload() {
    const body = {
      ...form,
      description: form.description || null,
      starts_at: form.starts_at ? fromInput(form.starts_at) : "",
      total_seats: Number(form.total_seats),
      price: Number(form.price),
    };
    if (!editing) return body;
    const before = formOf(original);
    delete body.total_seats; // fixed after creation
    for (const k of Object.keys(body)) if (String(form[k]) === String(before[k])) delete body[k];
    return body;
  }

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    try {
      const body = payload();
      if (editing && !Object.keys(body).length && !poster) {
        toast("Nothing changed", "info");
        return;
      }
      const { data } = editing
        ? Object.keys(body).length ? await api(`/events/${id}`, { method: "PATCH", body }) : { data: original }
        : await api("/events", { method: "POST", body });
      if (poster) {
        const fd = new FormData();
        fd.append("poster", poster);
        await api(`/events/${data.id}/poster`, { method: "PUT", form: fd }).catch((err) => toast(`Event created, but the poster failed: ${err.message}`, "error"));
      }
      toast(editing ? "Changes saved" : "Event is live!", "success");
      navigate(editing ? "/organizer" : `/events/${data.id}`);
    } catch (err) {
      if (Array.isArray(err.details)) setErrors(Object.fromEntries(err.details.map((d) => [d.field, d.message])));
      toast(err.message, "error");
    } finally {
      setBusy(false);
    }
  }

  const preview = {
    id: original?.id ?? form.title.length,
    title: form.title || "Your event",
    poster_url: poster ? URL.createObjectURL(poster) : original?.poster_url ?? null,
  };

  return (
    <Page>
      <Button to="/organizer" variant="ghost" className="mb-8 px-4 py-2 text-xs">← Dashboard</Button>
      <h1 className="font-display text-7xl uppercase leading-[0.85] sm:text-8xl">
        {editing ? "Edit" : "Host an"} <span className="font-serif italic normal-case text-stage">event</span>
      </h1>
      <form onSubmit={submit} noValidate className="mt-12 grid gap-10 lg:grid-cols-[1.4fr_1fr]">
        <div className="space-y-5">
          <Field label="Title" error={errors.title}>
            <input className={inputCls} value={form.title} onChange={set("title")} maxLength={150} placeholder="Arijit Singh Live" />
          </Field>
          <Field label="Description" error={errors.description}>
            <textarea className={`${inputCls} min-h-28`} value={form.description} onChange={set("description")} maxLength={5000} />
          </Field>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Venue" error={errors.venue}>
              <input className={inputCls} value={form.venue} onChange={set("venue")} maxLength={150} />
            </Field>
            <Field label="City" error={errors.city}>
              <input className={inputCls} value={form.city} onChange={set("city")} maxLength={80} />
            </Field>
          </div>
          <div className="grid gap-5 sm:grid-cols-3">
            <Field label="Starts at" error={errors.starts_at}>
              <input className={inputCls} type="datetime-local" min={nowInput()} value={form.starts_at} onChange={set("starts_at")} />
            </Field>
            <Field label="Seats" error={errors.total_seats}>
              <input className={`${inputCls} disabled:opacity-50`} type="number" min={1} max={5000} value={form.total_seats} onChange={set("total_seats")} disabled={editing} title={editing ? "Seats can't be changed after creation" : undefined} />
            </Field>
            <Field label="Price (₹)" error={errors.price}>
              <input className={inputCls} type="number" min={0} step="0.01" value={form.price} onChange={set("price")} />
            </Field>
          </div>
          <Button type="submit" variant="stage" disabled={busy} className="w-full py-4 text-base sm:w-auto sm:px-10">
            {busy ? "Saving…" : editing ? "Save changes" : "Publish event →"}
          </Button>
        </div>

        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-[0.15em] text-mute">Poster (optional)</p>
          <label className="block cursor-pointer overflow-hidden rounded-[28px] border border-dashed border-line transition hover:border-rose/50">
            <div className="aspect-[4/3]"><EventArt event={preview} /></div>
            <p className="p-4 text-center text-sm text-mute">{poster ? poster.name : `Click to ${original?.poster_url ? "replace the poster" : "add a JPG, PNG or WebP"} (max 2 MB)`}</p>
            <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => setPoster(e.target.files[0] ?? null)} />
          </label>
        </div>
      </form>
    </Page>
  );
}
