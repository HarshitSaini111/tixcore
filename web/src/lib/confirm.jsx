import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Button } from "../components/ui.jsx";

const ConfirmContext = createContext(async () => false);

// const ok = await confirm({ title, body, action: "Delete", danger: true })
// A styled replacement for window.confirm: it doesn't freeze the page, matches the site, and
// works with the keyboard (focus starts on the safe choice, Escape cancels, Enter confirms on purpose).
export function ConfirmProvider({ children }) {
  const [ask, setAsk] = useState(null); // { title, body, action, danger, resolve }
  const cancelRef = useRef(null);

  const confirm = useCallback((opts) => new Promise((resolve) => setAsk({ action: "Confirm", ...opts, resolve })), []);
  const close = (answer) => {
    ask?.resolve(answer);
    setAsk(null);
  };

  useEffect(() => {
    if (!ask) return;
    const opener = document.activeElement; // give focus back to the button that opened it
    setTimeout(() => cancelRef.current?.focus(), 30);
    const onKey = (e) => e.key === "Escape" && close(false);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      opener?.focus?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ask]);

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      <AnimatePresence>
        {ask && (
          <motion.div
            className="fixed inset-0 z-[60] flex items-end justify-center bg-black/70 p-4 backdrop-blur-sm sm:items-center"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onMouseDown={(e) => e.target === e.currentTarget && close(false)}
          >
            <motion.div
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="confirm-title"
              aria-describedby="confirm-body"
              initial={{ y: 30, opacity: 0, scale: 0.97 }}
              animate={{ y: 0, opacity: 1, scale: 1 }}
              exit={{ y: 20, opacity: 0 }}
              transition={{ type: "spring", stiffness: 280, damping: 26 }}
              className="w-full max-w-md rounded-[28px] border border-line bg-panel p-7 shadow-2xl"
            >
              <h2 id="confirm-title" className="font-display text-4xl uppercase leading-none">{ask.title}</h2>
              <p id="confirm-body" className="mt-3 text-sm text-mute">{ask.body}</p>
              <div className="mt-7 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
                <Button ref={cancelRef} variant="ghost" onClick={() => close(false)}>Keep it</Button>
                <Button variant={ask.danger ? "danger" : "primary"} onClick={() => close(true)}>{ask.action}</Button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </ConfirmContext.Provider>
  );
}

export const useConfirm = () => useContext(ConfirmContext);
