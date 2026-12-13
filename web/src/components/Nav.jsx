import { Link, NavLink, useNavigate } from "react-router";
import { motion } from "motion/react";
import { useAuth } from "../lib/auth.jsx";

export function Logo() {
  return (
    <Link to="/" className="flex items-center gap-2.5" aria-label="TixCore home">
      <img src="/favicon.svg" alt="" className="h-8 w-8" />
      <span className="font-display text-xl uppercase tracking-wider">TixCore</span>
    </Link>
  );
}

const link = ({ isActive }) =>
  `rounded-full px-4 py-2 text-sm font-medium transition ${isActive ? "bg-white/10 text-white" : "text-mute hover:text-white"}`;

export default function Nav() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  return (
    <motion.header
      initial={{ y: -40, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
      className="fixed inset-x-0 top-4 z-50 px-4"
    >
      <nav className="mx-auto flex max-w-7xl items-center justify-between gap-4 rounded-full border border-line bg-ink/70 py-2 pl-5 pr-2 backdrop-blur-xl">
        <Logo />
        <div className="hidden items-center gap-1 md:flex">
          <NavLink to="/events" className={link}>Events</NavLink>
          {user && <NavLink to="/me" className={link}>My tickets</NavLink>}
          {user?.role === "organizer" && <NavLink to="/organizer" className={link}>Organizer</NavLink>}
        </div>
        {user ? (
          <div className="flex items-center gap-2">
            <span className="hidden text-sm text-mute sm:inline">Hi, {user.name.split(" ")[0]}</span>
            <button
              onClick={() => { logout(); navigate("/"); }}
              className="rounded-full border border-line px-4 py-2 text-sm font-medium text-zinc-300 transition hover:bg-white/10"
            >
              Log out
            </button>
          </div>
        ) : (
          <Link to="/login" className="rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-ink transition hover:shadow-[0_0_30px_rgba(255,255,255,0.35)]">
            Sign in
          </Link>
        )}
      </nav>
      {/* Small screens: the links sit in a second pill under the bar. */}
      <div className="mx-auto mt-2 flex w-fit items-center gap-1 rounded-full border border-line bg-ink/70 p-1 backdrop-blur-xl md:hidden">
        <NavLink to="/events" className={link}>Events</NavLink>
        {user && <NavLink to="/me" className={link}>Tickets</NavLink>}
        {user?.role === "organizer" && <NavLink to="/organizer" className={link}>Organizer</NavLink>}
      </div>
    </motion.header>
  );
}
