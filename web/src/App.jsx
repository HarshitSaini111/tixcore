import { Outlet, ScrollRestoration, Navigate, useLocation } from "react-router";
import Nav from "./components/Nav.jsx";
import Footer from "./components/Footer.jsx";
import { Spinner } from "./components/ui.jsx";
import { useAuth } from "./lib/auth.jsx";

export function Layout() {
  return (
    <div className="grain flex min-h-screen flex-col">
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
