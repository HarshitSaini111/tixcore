import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router";
import "./index.css";
import { AuthProvider } from "./lib/auth.jsx";
import { ToastProvider } from "./lib/toast.jsx";
import { ConfirmProvider } from "./lib/confirm.jsx";
import { Layout, RequireAuth } from "./App.jsx";
import { Spinner } from "./components/ui.jsx";
import Home from "./pages/Home.jsx";

// Code-splitting: each page is its own file, downloaded the first time it's opened. The home page
// stays in the main bundle because it's where most visits start.
const page = (load, name = "default") => async () => ({ Component: (await load())[name] });
const lazyAuth = (load, name) => async () => {
  const { Component } = await page(load, name)();
  return { Component: () => <RequireAuth><Component /></RequireAuth> };
};

const router = createBrowserRouter([
  {
    element: <Layout />,
    hydrateFallbackElement: <div className="flex min-h-screen items-center justify-center bg-ink"><Spinner /></div>, // first visit straight to a lazy page
    children: [
      { path: "/", element: <Home /> },
      { path: "/events", lazy: page(() => import("./pages/Events.jsx")) },
      { path: "/events/:id", lazy: page(() => import("./pages/EventDetail.jsx")) },
      { path: "/login", lazy: page(() => import("./pages/Login.jsx")) },
      { path: "/forgot-password", lazy: page(() => import("./pages/PasswordReset.jsx"), "ForgotPassword") },
      { path: "/reset-password", lazy: page(() => import("./pages/PasswordReset.jsx"), "ResetPassword") },
      { path: "/bookings/:id", lazy: lazyAuth(() => import("./pages/Booking.jsx")) },
      { path: "/me", lazy: lazyAuth(() => import("./pages/MyTickets.jsx")) },
      { path: "/organizer", lazy: lazyAuth(() => import("./pages/Organizer.jsx")) },
      { path: "/organizer/new", lazy: lazyAuth(() => import("./pages/EventEditor.jsx")) },
      { path: "/organizer/events/:id/edit", lazy: lazyAuth(() => import("./pages/EventEditor.jsx")) },
      { path: "/organizer/events/:id/attendees", lazy: lazyAuth(() => import("./pages/Attendees.jsx")) },
      { path: "/organizer/events/:id/check-in", lazy: lazyAuth(() => import("./pages/CheckIn.jsx")) },
      { path: "*", lazy: page(() => import("./pages/NotFound.jsx")) },
    ],
  },
]);

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <ToastProvider>
      <ConfirmProvider>
        <AuthProvider>
          <RouterProvider router={router} />
        </AuthProvider>
      </ConfirmProvider>
    </ToastProvider>
  </StrictMode>
);
