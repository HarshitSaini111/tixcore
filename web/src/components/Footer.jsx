import { Logo } from "./Nav.jsx";

export default function Footer() {
  return (
    <footer className="border-t border-line">
      <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-6 px-5 py-10 sm:flex-row sm:items-center sm:px-8">
        <Logo />
        <p className="text-sm text-mute">
          A ticket-booking backend project · Node, Express, MySQL, Redis ·{" "}
          <a href="/docs" className="text-zinc-300 underline-offset-4 hover:underline">API docs</a>
        </p>
      </div>
    </footer>
  );
}
