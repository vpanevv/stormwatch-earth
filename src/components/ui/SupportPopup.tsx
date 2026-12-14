"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { SUPPORT_URL } from "@/lib/site";
import { IconClose } from "./icons";

/** Once per page load: going back to the landing later doesn't ask again. */
let askedThisLoad = false;

/**
 * A small card in the middle of the landing, shortly after the globe is up, asking for support (Buy Me a Coffee).
 * Shown on every visit (each page load), once; × , Esc or a click outside closes it, and so does entering the globe.
 */
export function SupportPopup({ ready }: { ready: boolean }) {
  const [open, setOpen] = useState(false);
  const closeBtn = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!ready || askedThisLoad) return;
    const id = setTimeout(() => {
      askedThisLoad = true;
      setOpen(true);
    }, 1200);
    return () => clearTimeout(id);
  }, [ready]);

  useEffect(() => {
    if (!open) return;
    closeBtn.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="pointer-events-auto fixed inset-0 z-[70] flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.3 }}
          onMouseDown={(e) => e.target === e.currentTarget && setOpen(false)}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="support-title"
            initial={{ y: 14, opacity: 0, scale: 0.98 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 8, opacity: 0, scale: 0.98 }}
            transition={{ duration: 0.35, ease: [0.2, 0.8, 0.2, 1] }}
            className="relative w-full max-w-[380px] border border-line bg-[#07090c]/95 px-6 pb-6 pt-7 text-center shadow-[0_20px_80px_rgba(0,0,0,0.6)]"
          >
            <button
              ref={closeBtn}
              onClick={() => setOpen(false)}
              aria-label="Close"
              className="absolute right-2.5 top-2.5 p-1.5 text-mute transition-colors hover:text-ink"
            >
              <IconClose width={16} height={16} />
            </button>
            <div aria-hidden className="text-[34px] leading-none">
              ☕
            </div>
            <h2 id="support-title" className="mt-3 font-display text-[24px] font-semibold leading-tight text-[#ece8e0] [font-stretch:85%]">
              Help keep StormWatch free <span className="font-normal">🙂</span>
            </h2>
            <p className="mt-2.5 text-[14px] leading-relaxed text-[#c9d0d8]">
              No ads, no sign-up. If you enjoy watching the planet live, a coffee helps cover the data and hosting.
            </p>
            <a
              href={SUPPORT_URL}
              target="_blank"
              rel="noopener"
              data-umami-event="Buy me a coffee"
              data-umami-event-from="popup"
              onClick={() => setOpen(false)}
              className="mt-5 block bg-accent px-4 py-3 font-mono text-[12px] uppercase tracking-[0.2em] text-black transition-opacity hover:opacity-90"
            >
              Buy me a coffee ↗
            </a>
            <button onClick={() => setOpen(false)} className="mt-3 font-mono text-[10.5px] uppercase tracking-[0.16em] text-mute transition-colors hover:text-ink">
              Maybe later
            </button>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
