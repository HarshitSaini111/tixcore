import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { motion } from "motion/react";
import { api } from "../lib/api.js";
import { useToast } from "../lib/toast.jsx";
import { Button, Field, inputCls } from "../components/ui.jsx";
import { useTitle } from "../lib/title.js";

function Card({ title, children }) {
  return (
    <main className="flex min-h-[100svh] items-center justify-center px-5 pb-16 pt-32">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
        className="w-full max-w-md"
      >
        <h1 className="font-display text-6xl uppercase leading-none">{title}</h1>
        {children}
      </motion.div>
    </main>
  );
}

// /forgot-password: ask for a reset link. The answer is the same for every email (see the API).
export function ForgotPassword() {
  useTitle("Forgot password");
  const [email, setEmail] = useState("");
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api("/auth/forgot-password", { method: "POST", body: { email } });
      setDone(true);
    } catch (err) {
      setError(err.details?.[0]?.message ? `Email ${err.details[0].message}` : err.message);
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <Card title="Check your inbox">
        <p className="mt-6 text-mute">
          If an account exists for <span className="text-zinc-200">{email}</span>, we've sent a link to reset the password.
          It works once, for 30 minutes.
        </p>
        <p className="mt-4 text-sm text-mute">Running locally? The email is in Mailpit at localhost:8025.</p>
        <Button to="/login" variant="ghost" className="mt-8">← Back to sign in</Button>
      </Card>
    );
  }
  return (
    <Card title="Forgot password">
      <p className="mt-4 text-mute">Enter your account's email and we'll send you a reset link.</p>
      <form onSubmit={submit} noValidate className="mt-8 space-y-5">
        <Field label="Email" error={error}>
          <input className={inputCls} type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" autoFocus required />
        </Field>
        <Button type="submit" variant="stage" disabled={busy || !email} className="w-full py-4 text-base">
          {busy ? "Sending…" : "Send reset link →"}
        </Button>
      </form>
      <Link to="/login" className="mt-6 block text-center text-sm text-mute hover:text-white">Remembered it? Sign in</Link>
    </Card>
  );
}

// /reset-password#token=…: the token is in the # part, which browsers never send to a server.
export function ResetPassword() {
  useTitle("Reset password");
  const token = new URLSearchParams(window.location.hash.slice(1)).get("token") ?? "";
  const navigate = useNavigate();
  const toast = useToast();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    if (password !== confirm) return setErrors({ confirm: "Passwords don't match" });
    setBusy(true);
    setErrors({});
    try {
      await api("/auth/reset-password", { method: "POST", body: { token, password } });
      window.history.replaceState(null, "", "/reset-password"); // drop the used token from the address bar
      toast("Password changed. Sign in with the new one.", "success");
      navigate("/login", { replace: true });
    } catch (err) {
      if (Array.isArray(err.details)) setErrors(Object.fromEntries(err.details.map((d) => [d.field, d.message])));
      else setErrors({ token: err.message });
    } finally {
      setBusy(false);
    }
  }

  if (!token) {
    return (
      <Card title="Link incomplete">
        <p className="mt-6 text-mute">Open the full link from the email, or ask for a new one.</p>
        <Button to="/forgot-password" className="mt-8">Get a new link →</Button>
      </Card>
    );
  }
  return (
    <Card title="New password">
      <form onSubmit={submit} noValidate className="mt-8 space-y-5">
        {/* Lets password managers save the new password against the right account */}
        <input type="text" autoComplete="username" className="hidden" readOnly aria-hidden="true" tabIndex={-1} />
        <Field label="New password" error={errors.password}>
          <input className={inputCls} type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" placeholder="At least 8 characters" autoFocus />
        </Field>
        <Field label="Repeat it" error={errors.confirm}>
          <input className={inputCls} type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" />
        </Field>
        {errors.token && (
          <p role="alert" className="rounded-xl bg-rose/10 px-4 py-3 text-sm text-rose">
            {errors.token} <Link to="/forgot-password" className="underline">Get a new link</Link>
          </p>
        )}
        <Button type="submit" variant="stage" disabled={busy || !password} className="w-full py-4 text-base">
          {busy ? "Saving…" : "Set new password →"}
        </Button>
      </form>
      <p className="mt-6 text-center text-xs text-mute">Changing it signs you out on every other device.</p>
    </Card>
  );
}
