import { useCallback, useEffect, useState } from "react";
import { useParams } from "react-router";
import { motion } from "motion/react";
import { api } from "../lib/api.js";
import { useToast } from "../lib/toast.jsx";
import { useConfirm } from "../lib/confirm.jsx";
import { rupees } from "../lib/format.js";
import { Page, Button, Spinner, Empty } from "../components/ui.jsx";
import Countdown from "../components/Countdown.jsx";
import Ticket from "../components/Ticket.jsx";
import Checkout from "../components/Checkout.jsx";
import TicketQR from "../components/TicketQR.jsx";
import { useTitle } from "../lib/title.js";

export default function Booking() {
  useTitle("Your booking");
  const { id } = useParams();
  const toast = useToast();
  const confirm = useConfirm();
  const [booking, setBooking] = useState(undefined);
  const [busy, setBusy] = useState(null);
  const [paying, setPaying] = useState(false);

  // The API has no GET /bookings/:id, so find it among the user's own bookings.
  const load = useCallback(
    () => api("/me/bookings").then(({ data }) => setBooking(data.find((b) => b.id === Number(id)) ?? null)),
    [id]
  );
  useEffect(() => {
    load().catch(() => setBooking(null));
  }, [load]);

  async function act(action) {
    if (action === "cancel") {
      const paid = booking.payment_status === "paid";
      const ok = await confirm({
        title: booking.status === "pending" ? "Release seats?" : "Cancel booking?",
        body: paid
          ? `Seats ${booking.seat_numbers.join(", ")} go back on sale and ${rupees(booking.total_amount)} is refunded to your card.`
          : `Seats ${booking.seat_numbers.join(", ")} go back on sale for everyone.`,
        action: paid ? "Cancel & refund" : booking.status === "pending" ? "Release seats" : "Cancel booking",
        danger: true,
      });
      if (!ok) return;
    }
    setBusy(action);
    try {
      const { data } = await api(`/bookings/${id}/${action}`, { method: "POST" });
      setBooking(data);
      toast(
        action === "confirm" ? "Your tickets are confirmed." : data.payment_status === "refunded" ? "Cancelled. Your payment is being refunded." : "Booking cancelled, seats released.",
        "success"
      );
    } catch (err) {
      toast(err.message, "error");
      load();
    } finally {
      setBusy(null);
    }
  }

  if (booking === undefined) return <div className="pt-40"><Spinner /></div>;
  if (booking === null) {
    return <Page className="max-w-3xl"><Empty title="Booking not found">It may belong to another account.</Empty></Page>;
  }

  const pending = booking.status === "pending";
  const free = Number(booking.total_amount) === 0;
  const closeCheckout = () => setPaying(false);
  return (
    <Page className="max-w-3xl">
      {pending ? (
        <>
          <h1 className="text-center font-display text-6xl uppercase leading-[0.9] sm:text-7xl">
            Seats <span className="font-serif italic normal-case text-stage">held</span>
          </h1>
          <p className="mt-4 text-center text-mute">They're yours for the next few minutes. Pay before the timer ends.</p>
          <div className="mt-10"><Countdown seconds={booking.hold_seconds_left} onEnd={load} /></div>
          <div className="mt-10"><Ticket booking={booking} link={false} /></div>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Button variant="stage" className="flex-1 py-4 text-base" disabled={!!busy} onClick={() => (free ? act("confirm") : setPaying(true))}>
              {busy === "confirm" ? "Confirming…" : free ? "Get free tickets" : `Pay ${rupees(booking.total_amount)}`}
            </Button>
            <Button variant="ghost" className="py-4" disabled={!!busy} onClick={() => act("cancel")}>
              {busy === "cancel" ? "Cancelling…" : "Release seats"}
            </Button>
          </div>
          <p className="mt-4 text-center text-xs text-mute">🔒 Payments are verified on the server. Test mode: no real money moves.</p>
          <Checkout
            booking={booking}
            open={paying}
            onClose={closeCheckout}
            onDone={(b) => { closeCheckout(); setBooking(b); toast("Payment received. You're in!", "success"); }}
            onFail={(err) => { closeCheckout(); toast(err.message, "error"); load(); }}
          />
        </>
      ) : booking.status === "confirmed" ? (
        <>
          <motion.div
            initial={{ scale: 0.6, opacity: 0, rotate: -8 }}
            animate={{ scale: 1, opacity: 1, rotate: 0 }}
            transition={{ type: "spring", stiffness: 200, damping: 14 }}
            className="mx-auto flex h-20 w-20 items-center justify-center rounded-full stage-gradient text-4xl text-ink shadow-[0_0_60px_rgba(255,92,138,0.6)]"
            aria-hidden="true"
          >
            ✓
          </motion.div>
          <h1 className="mt-8 text-center font-display text-6xl uppercase leading-[0.9] sm:text-7xl">
            You're <span className="font-serif italic normal-case text-stage">in</span>.
          </h1>
          <p className="mt-4 text-center text-mute">A confirmation email is on its way (open Mailpit at localhost:8025 to see it).</p>
          <motion.div initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.25, duration: 0.6 }} className="mt-10 space-y-10">
            <TicketQR code={booking.ticket_code} used={!!booking.checked_in_at} />
            <Ticket booking={booking} link={false} />
          </motion.div>
          <div className="mt-8 flex justify-center gap-3">
            <Button to="/me" variant="ghost">All my tickets</Button>
            <Button variant="danger" disabled={!!busy || !!booking.checked_in_at} onClick={() => act("cancel")}>{booking.payment_status === "paid" ? "Cancel & refund" : "Cancel booking"}</Button>
          </div>
        </>
      ) : (
        <>
          <h1 className="text-center font-display text-6xl uppercase leading-[0.9]">
            {booking.status === "expired" ? "Time's up" : "Cancelled"}
          </h1>
          <p className="mt-4 text-center text-mute">
            {booking.status === "expired" ? "The 10-minute hold ran out and the seats went back on sale." : "These seats are back on sale."}
            {booking.payment_status === "refunded" && " Your payment was refunded to the original card."}
          </p>
          <div className="mt-10"><Ticket booking={booking} link={false} /></div>
          <div className="mt-8 flex justify-center">
            <Button to={`/events/${booking.event.id}`}>Pick seats again →</Button>
          </div>
        </>
      )}
    </Page>
  );
}
