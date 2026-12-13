import { useState } from "react";
import { useNavigate } from "react-router";
import { api } from "../lib/api.js";
import { useAuth } from "../lib/auth.jsx";
import { useToast } from "../lib/toast.jsx";
import { fromInput } from "../lib/format.js";
import { Page, Button, Field, Empty, inputCls } from "../components/ui.jsx";
import EventArt from "../components/EventArt.jsx";

// Earliest allowed start: now, as "YYYY-MM-DDTHH:MM" in local time for the datetime-local input.
const nowInput = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);

export default function Organizer() {
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [form, setForm] = useState({ title: "", description: "", venue: "", city: "", starts_at: "", total_seats: 100, price: 499 });
  const [poster, setPoster] = useState(null);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  if (user?.role !== "organizer") {
    return <Page className="max-w-3xl"><Empty title="Organizers only">Create an organizer account to host events.</Empty></Page>;
  }

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    try {
      const { data } = await api("/events", {
        method: "POST",
        body: {
          ...form,
          description: form.description || null,
          starts_at: form.starts_at ? fromInput(form.starts_at) : "",
          total_seats: Number(form.total_seats),
          price: Number(form.price),
        },
      });
      if (poster) {
        const fd = new FormData();
        fd.append("poster", poster);
        await api(`/events/${data.id}/poster`, { method: "PUT", form: fd }).catch((err) => toast(`Event created, but the poster failed: ${err.message}`, "error"));
      }
      toast("Event is live!", "success");
      navigate(`/events/${data.id}`);
    } catch (err) {
      if (Array.isArray(err.details)) setErrors(Object.fromEntries(err.details.map((d) => [d.field, d.message])));
      toast(err.message, "error");
    } finally {
      setBusy(false);
    }
  }

  const preview = { id: form.title.length, title: form.title || "Your event", poster_url: poster ? URL.createObjectURL(poster) : null };

  return (
    <Page>
      <h1 className="font-display text-7xl uppercase leading-[0.85] sm:text-8xl">
        Host an <span className="font-serif italic normal-case text-stage">event</span>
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
              <input className={inputCls} type="number" min={1} max={5000} value={form.total_seats} onChange={set("total_seats")} />
            </Field>
            <Field label="Price (₹)" error={errors.price}>
              <input className={inputCls} type="number" min={0} step="0.01" value={form.price} onChange={set("price")} />
            </Field>
          </div>
          <Button type="submit" variant="stage" disabled={busy} className="w-full py-4 text-base sm:w-auto sm:px-10">
            {busy ? "Publishing…" : "Publish event →"}
          </Button>
        </div>

        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-[0.15em] text-mute">Poster (optional)</p>
          <label className="block cursor-pointer overflow-hidden rounded-[28px] border border-dashed border-line transition hover:border-rose/50">
            <div className="aspect-[4/3]"><EventArt event={preview} /></div>
            <p className="p-4 text-center text-sm text-mute">{poster ? poster.name : "Click to add a JPG, PNG or WebP (max 2 MB)"}</p>
            <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => setPoster(e.target.files[0] ?? null)} />
          </label>
        </div>
      </form>
    </Page>
  );
}
