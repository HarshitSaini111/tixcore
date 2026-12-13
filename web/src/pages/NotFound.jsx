import { Page, Button } from "../components/ui.jsx";
import { useTitle } from "../lib/title.js";

export default function NotFound() {
  useTitle("Page not found");
  return (
    <Page className="flex min-h-[80svh] flex-col items-center justify-center text-center">
      <p className="font-display text-[10rem] leading-none text-stage">404</p>
      <p className="mt-4 text-mute">This seat doesn't exist.</p>
      <Button to="/" className="mt-8">Back to the lobby</Button>
    </Page>
  );
}
