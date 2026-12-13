import { useEffect } from "react";

const SITE = "TixCore · The last seat is yours"; // same as index.html

// Sets the browser tab title: useTitle("My tickets") → "My tickets · TixCore". Screen readers
// announce it on navigation, and history/bookmarks get a useful name.
export function useTitle(title) {
  useEffect(() => {
    document.title = title ? `${title} · TixCore` : SITE;
  }, [title]);
}
