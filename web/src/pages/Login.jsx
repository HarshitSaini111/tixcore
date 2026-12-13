import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { motion } from "motion/react";
import { useAuth } from "../lib/auth.jsx";
import { useToast } from "../lib/toast.jsx";
import { Button, Field, inputCls } from "../components/ui.jsx";
import { useTitle } from "../lib/title.js";

// Seeded demo accounts (db/schema.sql), so anyone trying the project can get in with one click.
const DEMO = [
  ["aarav@example.com", "Attendee"],
  ["rohan@example.com", "Organizer"],
];

export default function Login() {
  useTitle("Sign in");
  const { login, signup } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [mode, setMode] = useState("login");
  const [form, setForm] = useState({ name: "", email: "", password: "", role: "attendee" });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    try {
      const user = mode === "login" ? await login(form.email, form.password) : await signup(form);
      toast(`Welcome${mode === "login" ? " back" : ""}, ${user.name.split(" ")[0]}!`, "success");
      navigate(location.state?.from ?? "/events", { replace: true });
    } catch (err) {
      // Validation errors come per field; show each under its input.
      if (Array.isArray(err.details)) setErrors(Object.fromEntries(err.details.map((d) => [d.field, d.message])));
      toast(err.message, "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="grid min-h-[100svh] lg:grid-cols-2">
      <div className="relative hidden overflow-hidden lg:block">
        <div
          className="absolute inset-0"
          style={{ background: "radial-gradient(90% 70% at 20% 20%, #ff5c8a 0%, transparent 60%), radial-gradient(80% 70% at 90% 90%, #8b5cf6 0%, transparent 60%), #0d0a1f" }}
        />
        <div className="absolute -top-20 left-1/3 h-[130%] w-32 rotate-[18deg] bg-white/10 blur-3xl" />
        <div className="absolute bottom-16 left-12 right-12">
          <p className="font-display text-8xl uppercase leading-[0.85] xl:text-9xl">
            Your seat <br />is <span className="font-serif italic normal-case">waiting.</span>
          </p>
        </div>
      </div>

      <div className="flex items-center justify-center px-5 pb-16 pt-32">
        <motion.form
          onSubmit={submit}
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
          className="w-full max-w-md"
          noValidate
        >
          <div className="flex gap-1 rounded-full border border-line bg-white/[0.03] p-1" role="tablist">
            {[["login", "Sign in"], ["signup", "Create account"]].map(([m, label]) => (
              <button
                key={m}
                type="button"
                role="tab"
                aria-selected={mode === m}
                onClick={() => { setMode(m); setErrors({}); }}
                className={`flex-1 rounded-full py-2.5 text-sm font-semibold transition ${mode === m ? "bg-white text-ink" : "text-mute hover:text-white"}`}
              >
                {label}
              </button>
            ))}
          </div>

          <h1 className="mt-10 font-display text-6xl uppercase leading-none">
            {mode === "login" ? "Welcome back" : "Join the crowd"}
          </h1>

          <div className="mt-8 space-y-5">
            {mode === "signup" && (
              <Field label="Name" error={errors.name}>
                <input className={inputCls} value={form.name} onChange={set("name")} autoComplete="name" required />
              </Field>
            )}
            <Field label="Email" error={errors.email}>
              <input className={inputCls} type="email" value={form.email} onChange={set("email")} autoComplete="email" required />
            </Field>
            <Field label="Password" error={errors.password}>
              <input
                className={inputCls}
                type="password"
                value={form.password}
                onChange={set("password")}
                autoComplete={mode === "login" ? "current-password" : "new-password"}
                placeholder={mode === "signup" ? "At least 8 characters" : ""}
                required
              />
            </Field>
            {mode === "signup" && (
              <Field label="I want to">
                <div className="grid grid-cols-2 gap-2">
                  {[["attendee", "Book tickets"], ["organizer", "Host events"]].map(([r, label]) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setForm({ ...form, role: r })}
                      aria-pressed={form.role === r}
                      className={`rounded-2xl border px-4 py-3 text-sm font-medium transition ${form.role === r ? "border-rose/60 bg-rose/10 text-white" : "border-line text-mute hover:text-white"}`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </Field>
            )}
          </div>

          {mode === "login" && (
            <Link to="/forgot-password" className="mt-3 block text-right text-sm text-mute hover:text-white">Forgot password?</Link>
          )}

          <Button type="submit" variant="stage" disabled={busy} className="mt-8 w-full py-4 text-base">
            {busy ? "One moment…" : mode === "login" ? "Sign in →" : "Create account →"}
          </Button>

          {mode === "login" && (
            <div className="mt-8 rounded-2xl border border-line p-4">
              <p className="text-xs font-semibold uppercase tracking-[0.15em] text-mute">Demo accounts · password123</p>
              <div className="mt-3 flex gap-2">
                {DEMO.map(([email, role]) => (
                  <button
                    key={email}
                    type="button"
                    onClick={() => setForm({ ...form, email, password: "password123" })}
                    className="flex-1 rounded-xl bg-white/5 px-3 py-2 text-left text-xs transition hover:bg-white/10"
                  >
                    <span className="block font-semibold text-zinc-200">{role}</span>
                    <span className="text-mute">{email}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </motion.form>
      </div>
    </main>
  );
}
