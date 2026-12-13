import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "react-router";
import { AnimatePresence, motion } from "motion/react";
import { api } from "../lib/api.js";
import { Page, Button, Empty, Spinner, inputCls } from "../components/ui.jsx";
import { useTitle } from "../lib/title.js";

// The browser's own QR reader (Chrome, Edge, Android). Elsewhere, codes are typed or pasted.
const canScan = typeof window !== "undefined" && "BarcodeDetector" in window;

// /organizer/events/:id/check-in: the door. Scan or type a ticket code; the server says yes once.
export default function CheckIn() {
  const { id } = useParams();
  const [event, setEvent] = useState(null);
  useTitle(event && `Check-in · ${event.title}`);
  const [error, setError] = useState("");
  const [code, setCode] = useState("");
  const [result, setResult] = useState(null); // { ok, title, detail }
  const [log, setLog] = useState([]);
  const [camera, setCamera] = useState(false);
  const busy = useRef(false);
  const lastCode = useRef({ code: "", at: 0 });
  const video = useRef(null);

  useEffect(() => {
    api(`/events/${id}`).then(({ data }) => setEvent(data)).catch((err) => setError(err.message));
  }, [id]);

  const submit = useCallback(async (raw) => {
    const value = raw.trim();
    // The camera sees the same code many times a second: ignore repeats for a few seconds.
    if (!value || busy.current || (value === lastCode.current.code && Date.now() - lastCode.current.at < 4000)) return;
    busy.current = true;
    lastCode.current = { code: value, at: Date.now() };
    let entry;
    try {
      const { data } = await api(`/events/${id}/check-in`, { method: "POST", body: { code: value } });
      entry = { ok: true, title: `Welcome, ${data.name.split(" ")[0]}!`, detail: `Seats ${data.seat_numbers.join(", ")}` };
    } catch (err) {
      const who = err.details?.name ? `${err.details.name} · seats ${err.details.seat_numbers.join(", ")}` : "";
      entry = { ok: false, title: err.code === "ALREADY_CHECKED_IN" ? "Already used" : "Not admitted", detail: who || err.message };
    }
    setResult(entry);
    setLog((l) => [{ ...entry, at: new Date().toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", second: "2-digit" }) }, ...l].slice(0, 20));
    setCode("");
    busy.current = false;
  }, [id]);

  // Camera loop: grab frames and look for a QR code. Stops (and releases the camera) on close.
  useEffect(() => {
    if (!camera) return;
    let stream, timer, stopped = false;
    const detector = new window.BarcodeDetector({ formats: ["qr_code"] });
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: "environment" } })
      .then((s) => {
        stream = s;
        if (stopped) return s.getTracks().forEach((t) => t.stop());
        video.current.srcObject = s;
        const tick = async () => {
          if (stopped) return;
          const [found] = await detector.detect(video.current).catch(() => []);
          if (found) await submit(found.rawValue);
          timer = setTimeout(tick, 300);
        };
        tick();
      })
      .catch((err) => {
        setCamera(false);
        setResult({ ok: false, title: "Camera unavailable", detail: err.message });
      });
    return () => {
      stopped = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [camera, submit]);

  if (error) return <Page className="max-w-3xl"><Empty title="Can't open check-in">{error}</Empty></Page>;
  if (!event) return <div className="pt-40"><Spinner /></div>;

  return (
    <Page className="max-w-3xl">
      <Button to="/organizer" variant="ghost" className="mb-8 px-4 py-2 text-xs">← Dashboard</Button>
      <p className="text-xs font-semibold uppercase tracking-[0.15em] text-amber">Door check-in</p>
      <h1 className="mt-2 font-display text-6xl uppercase leading-[0.9] sm:text-7xl">{event.title}</h1>

      {camera && (
        <div className="mt-8 overflow-hidden rounded-[28px] border border-line bg-black">
          <video ref={video} autoPlay playsInline muted className="aspect-square w-full object-cover sm:aspect-video" />
        </div>
      )}

      <form onSubmit={(e) => { e.preventDefault(); submit(code); }} className="mt-8 flex flex-col gap-3 sm:flex-row">
        <input className={`${inputCls} font-mono`} placeholder="TIX-…" value={code} onChange={(e) => setCode(e.target.value)} aria-label="Ticket code" autoFocus />
        <Button type="submit" variant="stage" className="shrink-0">Check in</Button>
        {canScan && (
          <Button type="button" variant="ghost" className="shrink-0" onClick={() => setCamera((c) => !c)}>
            {camera ? "Stop camera" : "📷 Scan QR"}
          </Button>
        )}
      </form>
      {!canScan && <p className="mt-2 text-xs text-mute">This browser can't read QR codes from the camera. Use Chrome or Edge, or type the code under the QR.</p>}

      <AnimatePresence mode="popLayout">
        {result && (
          <motion.div
            key={log.length}
            initial={{ scale: 0.9, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ opacity: 0 }}
            role="status"
            className={`mt-8 rounded-[28px] border p-8 text-center ${result.ok ? "border-mint/40 bg-mint/10" : "border-rose/40 bg-rose/10"}`}
          >
            <p className={`text-5xl ${result.ok ? "text-mint" : "text-rose"}`} aria-hidden="true">{result.ok ? "✓" : "✕"}</p>
            <p className="mt-3 font-display text-4xl uppercase">{result.title}</p>
            <p className="mt-2 text-sm text-mute">{result.detail}</p>
          </motion.div>
        )}
      </AnimatePresence>

      {log.length > 0 && (
        <ul className="mt-10 divide-y divide-line rounded-[24px] border border-line text-sm">
          {log.map((e, i) => (
            <li key={i} className="flex items-center gap-3 px-5 py-3">
              <span className={e.ok ? "text-mint" : "text-rose"} aria-label={e.ok ? "admitted" : "refused"}>{e.ok ? "✓" : "✕"}</span>
              <span className="font-semibold">{e.title}</span>
              <span className="truncate text-mute">{e.detail}</span>
              <span className="ml-auto shrink-0 font-mono text-xs text-mute">{e.at}</span>
            </li>
          ))}
        </ul>
      )}
    </Page>
  );
}
