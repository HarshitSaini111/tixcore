import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { api } from "../lib/api.js";
import { rupees } from "../lib/format.js";
import { Button, Field, inputCls } from "./ui.jsx";

// Published test cards of the built-in mock gateway (see POST /api/mock-gateway/pay).
const TEST_CARDS = [
  ["4111 1111 1111 1111", "Succeeds"],
  ["4000 0000 0000 0002", "Declined"],
];

// Formats as the user types: "4111111111111111" → "4111 1111 1111 1111", "1230" → "12/30".
const cardFmt = (v) => v.replace(/\D/g, "").slice(0, 19).replace(/(\d{4})(?=\d)/g, "$1 ");
const expiryFmt = (v) => v.replace(/\D/g, "").slice(0, 4).replace(/^(\d{2})(\d)/, "$1/$2");

function loadRazorpay() {
  if (window.Razorpay) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js"; // allowed by the server's CSP
    s.onload = resolve;
    s.onerror = () => reject(new Error("Couldn't load Razorpay checkout. Check your connection."));
    document.body.appendChild(s);
  });
}

// Pay for a held booking. The server creates the order (it decides the amount), the gateway takes
// the money, and the server checks the gateway's signature before confirming. Calls onDone(booking)
// on success, onFail(err) when the booking can no longer be paid (expired, cancelled).
export default function Checkout({ booking, open, onClose, onDone, onFail }) {
  const [order, setOrder] = useState(null);
  const [card, setCard] = useState({ card_number: "", expiry: "", cvc: "" });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const first = useRef(null);

  // Proof from the gateway → server checks the signature → booking confirmed.
  async function finish(proof) {
    try {
      const { data } = await api(`/bookings/${booking.id}/payment/verify`, { method: "POST", body: proof });
      onDone(data);
    } catch (err) {
      onFail(err);
    }
  }

  useEffect(() => {
    if (!open) return;
    setError("");
    setErrors({});
    api(`/bookings/${booking.id}/payment`, { method: "POST" })
      .then(async ({ data }) => {
        setOrder(data);
        if (data.provider !== "razorpay") return setTimeout(() => first.current?.focus(), 50);
        await loadRazorpay();
        onClose(); // Razorpay shows its own window
        new window.Razorpay({
          key: data.key_id,
          order_id: data.order_id,
          amount: data.amount_paise,
          currency: data.currency,
          name: "TixCore",
          description: `${booking.event.title} · seats ${booking.seat_numbers.join(", ")}`,
          theme: { color: "#ff5c8a" },
          handler: (r) => finish({ order_id: r.razorpay_order_id, payment_id: r.razorpay_payment_id, signature: r.razorpay_signature }),
        }).open();
      })
      .catch((err) => (err.status === 409 ? onFail(err) : setError(err.message)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Escape closes the dialog (unless a payment is in flight).
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => e.key === "Escape" && !busy && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, busy, onClose]);

  async function payByCard(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setErrors({});
    try {
      const { data } = await api("/mock-gateway/pay", { method: "POST", body: { order_id: order.order_id, ...card } });
      await finish(data);
    } catch (err) {
      if (Array.isArray(err.details)) setErrors(Object.fromEntries(err.details.map((d) => [d.field, d.message])));
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const set = (k, fmt = (v) => v) => (e) => setCard({ ...card, [k]: fmt(e.target.value) });
  const showCardForm = open && order?.provider === "mock";

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-4 backdrop-blur-sm sm:items-center"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}
        >
          <motion.form
            role="dialog"
            aria-modal="true"
            aria-labelledby="checkout-title"
            onSubmit={payByCard}
            noValidate
            initial={{ y: 40, opacity: 0, scale: 0.97 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 30, opacity: 0 }}
            transition={{ type: "spring", stiffness: 260, damping: 26 }}
            className="w-full max-w-md overflow-hidden rounded-[28px] border border-line bg-panel shadow-2xl"
          >
            <div className="stage-gradient px-6 py-5 text-ink">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.2em] opacity-70">TixCore Pay · test mode</p>
                  <p id="checkout-title" className="mt-1 font-display text-4xl leading-none">{rupees(booking.total_amount)}</p>
                </div>
                <button type="button" onClick={onClose} disabled={busy} aria-label="Close" className="rounded-full p-1 text-2xl leading-none opacity-70 hover:opacity-100">×</button>
              </div>
              <p className="mt-2 truncate text-sm opacity-80">{booking.event.title} · seats {booking.seat_numbers.join(", ")}</p>
            </div>

            <div className="p-6">
              {!showCardForm ? (
                <p className="py-8 text-center text-sm text-mute">{error || "Opening secure checkout…"}</p>
              ) : (
                <>
                  <div className="space-y-4">
                    <Field label="Card number" error={errors.card_number}>
                      <input ref={first} className={`${inputCls} font-mono tracking-wider`} inputMode="numeric" autoComplete="cc-number" placeholder="1234 5678 9012 3456" value={card.card_number} onChange={set("card_number", cardFmt)} />
                    </Field>
                    <div className="grid grid-cols-2 gap-3">
                      <Field label="Expiry" error={errors.expiry}>
                        <input className={`${inputCls} font-mono`} inputMode="numeric" autoComplete="cc-exp" placeholder="MM/YY" value={card.expiry} onChange={set("expiry", expiryFmt)} />
                      </Field>
                      <Field label="CVC" error={errors.cvc}>
                        <input className={`${inputCls} font-mono`} inputMode="numeric" autoComplete="cc-csc" placeholder="123" maxLength={4} value={card.cvc} onChange={set("cvc", (v) => v.replace(/\D/g, ""))} />
                      </Field>
                    </div>
                  </div>

                  <div className="mt-5 rounded-2xl border border-dashed border-line p-3">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-mute">Test cards · any future expiry, any CVC</p>
                    <div className="mt-2 flex gap-2">
                      {TEST_CARDS.map(([number, label]) => (
                        <button
                          key={number}
                          type="button"
                          onClick={() => setCard({ card_number: number, expiry: "12/30", cvc: "123" })}
                          className="flex-1 rounded-xl bg-white/5 px-3 py-2 text-left text-xs transition hover:bg-white/10"
                        >
                          <span className="block font-mono text-zinc-200">•••• {number.slice(-4)}</span>
                          <span className={label === "Declined" ? "text-rose" : "text-mint"}>{label}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {error && <p role="alert" className="mt-4 rounded-xl bg-rose/10 px-4 py-3 text-sm text-rose">{error}</p>}

                  <Button type="submit" variant="stage" disabled={busy} className="mt-6 w-full py-4 text-base">
                    {busy ? "Processing…" : `Pay ${rupees(booking.total_amount)}`}
                  </Button>
                  <p className="mt-3 text-center text-xs text-mute">🔒 Test gateway: no real money moves and card details are never stored.</p>
                </>
              )}
            </div>
          </motion.form>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
