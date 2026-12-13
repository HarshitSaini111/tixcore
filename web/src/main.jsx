import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router";
import "./index.css";
import { AuthProvider } from "./lib/auth.jsx";
import { ToastProvider } from "./lib/toast.jsx";
import { Layout, RequireAuth } from "./App.jsx";
import Home from "./pages/Home.jsx";
import Events from "./pages/Events.jsx";
import EventDetail from "./pages/EventDetail.jsx";
import Booking from "./pages/Booking.jsx";
import MyTickets from "./pages/MyTickets.jsx";
import Login from "./pages/Login.jsx";
import Organizer from "./pages/Organizer.jsx";
import EventEditor from "./pages/EventEditor.jsx";
import Attendees from "./pages/Attendees.jsx";
import CheckIn from "./pages/CheckIn.jsx";
import NotFound from "./pages/NotFound.jsx";
import { ForgotPassword, ResetPassword } from "./pages/PasswordReset.jsx";

const router = createBrowserRouter([
  {
    element: <Layout />,
    children: [
      { path: "/", element: <Home /> },
      { path: "/events", element: <Events /> },
      { path: "/events/:id", element: <EventDetail /> },
      { path: "/login", element: <Login /> },
      { path: "/forgot-password", element: <ForgotPassword /> },
      { path: "/reset-password", element: <ResetPassword /> },
      { path: "/bookings/:id", element: <RequireAuth><Booking /></RequireAuth> },
      { path: "/me", element: <RequireAuth><MyTickets /></RequireAuth> },
      { path: "/organizer", element: <RequireAuth><Organizer /></RequireAuth> },
      { path: "/organizer/new", element: <RequireAuth><EventEditor /></RequireAuth> },
      { path: "/organizer/events/:id/edit", element: <RequireAuth><EventEditor /></RequireAuth> },
      { path: "/organizer/events/:id/attendees", element: <RequireAuth><Attendees /></RequireAuth> },
      { path: "/organizer/events/:id/check-in", element: <RequireAuth><CheckIn /></RequireAuth> },
      { path: "*", element: <NotFound /> },
    ],
  },
]);

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <ToastProvider>
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
    </ToastProvider>
  </StrictMode>
);
