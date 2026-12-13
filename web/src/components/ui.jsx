import { Link } from "react-router";
import { motion } from "motion/react";

// Pill buttons, as on the reference sites: solid white for the main action, glass for the rest.
const VARIANTS = {
  primary: "bg-white text-ink hover:shadow-[0_0_40px_rgba(255,255,255,0.35)]",
  stage: "stage-gradient text-ink hover:shadow-[0_0_40px_rgba(255,92,138,0.55)]",
  ghost: "border border-line bg-white/5 text-zinc-100 backdrop-blur hover:bg-white/10",
  danger: "border border-rose/40 bg-rose/10 text-rose-100 hover:bg-rose/20",
};
export function Button({ to, variant = "primary", className = "", children, ...props }) {
  const cls = `inline-flex items-center justify-center gap-2 rounded-full px-6 py-3 text-sm font-semibold transition-all duration-300 disabled:cursor-not-allowed disabled:opacity-40 ${VARIANTS[variant]} ${className}`;
  return to ? (
    <Link to={to} className={cls} {...props}>{children}</Link>
  ) : (
    <button className={cls} {...props}>{children}</button>
  );
}

// Every page fades and rises in.
export function Page({ children, className = "" }) {
  return (
    <motion.main
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
      className={`mx-auto w-full max-w-7xl px-5 pb-24 pt-28 sm:px-8 ${className}`}
    >
      {children}
    </motion.main>
  );
}

// Fades in once when scrolled into view.
export function Reveal({ children, delay = 0, className = "" }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 28 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-60px" }}
      transition={{ duration: 0.7, delay, ease: [0.22, 1, 0.36, 1] }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export const Eyebrow = ({ children }) => (
  <span className="inline-flex items-center gap-2 rounded-full border border-amber/30 bg-amber/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.2em] text-amber">
    {children}
  </span>
);

export function Field({ label, error, children }) {
  return (
    <label className="block">
      <span className="mb-2 block text-xs font-semibold uppercase tracking-[0.15em] text-mute">{label}</span>
      {children}
      {error && <span className="mt-1.5 block text-xs text-rose">{error}</span>}
    </label>
  );
}
export const inputCls =
  "w-full rounded-2xl border border-line bg-white/[0.03] px-4 py-3 text-sm text-zinc-100 outline-none transition placeholder:text-zinc-600 focus:border-rose/60 focus:bg-white/[0.06] focus:ring-4 focus:ring-rose/10";

export const Spinner = () => (
  <div className="flex justify-center py-24" role="status" aria-label="Loading">
    <div className="h-8 w-8 animate-spin rounded-full border-2 border-white/10 border-t-rose" />
  </div>
);

export function Empty({ title, children }) {
  return (
    <div className="rounded-3xl border border-dashed border-line px-6 py-20 text-center">
      <p className="font-display text-3xl uppercase tracking-wide text-zinc-300">{title}</p>
      <div className="mt-3 text-sm text-mute">{children}</div>
    </div>
  );
}

// Grey placeholder in the shape of the content that's loading, so the page doesn't jump when it arrives.
export const Skeleton = ({ className = "" }) => <div className={`animate-pulse rounded-2xl bg-white/[0.06] ${className}`} aria-hidden="true" />;

// The same shapes for whole lists (role=status so screen readers hear "Loading").
export function SkeletonList({ count = 3, className = "", item }) {
  return (
    <div role="status" aria-label="Loading" className={className}>
      {Array.from({ length: count }, (_, i) => <Skeleton key={i} className={item} />)}
    </div>
  );
}
