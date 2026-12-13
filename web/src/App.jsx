import { Outlet, ScrollRestoration, Navigate, useLocation, useNavigation } from "react-router";
import Nav from "./components/Nav.jsx";
import Footer from "./components/Footer.jsx";
import { Spinner } from "./components/ui.jsx";
import { useAuth } from "./lib/auth.jsx";
import { useEffect } from "react";
import Lenis from "lenis";
import "lenis/dist/lenis.css";

export function Layout() {
  // While the next page's code downloads, the current page stays and a thin bar shows progress.
  const loading = useNavigation().state === "loading";
  // Smooth, eased wheel/trackpad scrolling. Off for "reduce motion" users; tables etc. still scroll on their own.
  useEffect(() => {
    const lenis = new Lenis({ autoRaf: true, anchors: true, allowNestedScroll: true, stopInertiaOnNavigate: true });
    return () => lenis.destroy();
  }, []);
  return (
    <div className="grain flex min-h-screen flex-col">
      <div className={`stage-gradient fixed inset-x-0 top-0 z-[80] h-0.5 origin-left transition-transform duration-700 ${loading ? "scale-x-75" : "scale-x-0"}`} aria-hidden="true" />
      <Nav />
      <div className="flex-1"><Outlet /></div>
      <Footer />
      <ScrollRestoration />
    </div>
  );
}

// Pages that need a login send you to /login and bring you back afterwards.
// (The API checks the token on every request anyway; this only spares a pointless page.)
export function RequireAuth({ children }) {
  const { user, ready } = useAuth();
  const location = useLocation();
  if (!ready) return <div className="pt-40"><Spinner /></div>;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return children;
}
