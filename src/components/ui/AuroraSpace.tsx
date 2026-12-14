"use client";

import { useEffect, useRef } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useAppStore } from "@/store/useAppStore";
import { IconClose } from "./icons";
import { SPACE_PHOTOS, spaceDate, spaceFull, spaceNasaUrl, spaceThumb } from "@/lib/auroraSpace";

/**
 * "The aurora from space": real photos of the northern and southern lights taken by astronauts on the International
 * Space Station (NASA, public domain). A strip of thumbnails for the place card, and the lightbox they open.
 */

/** The place card's row of ISS aurora photos; each opens the lightbox. */
export function AuroraSpaceStrip() {
  const open = useAppStore((s) => s.setSpacePhoto);
  return (
    <div className="mt-4">
      <div className="mb-2 flex items-center justify-between font-mono text-[9.5px] uppercase tracking-[0.14em] text-mute">
        <span>The aurora from space</span>
        <span>NASA · ISS</span>
      </div>
      <div className="scroll-thin -mx-1 flex snap-x gap-1.5 overflow-x-auto px-1 pb-1.5">
        {SPACE_PHOTOS.map((p, i) => (
          <button
            key={p.id}
            onClick={() => open(i)}
            aria-haspopup="dialog"
            aria-label={`${p.title}, photographed from the International Space Station`}
            title={p.title}
            className="group relative aspect-[3/2] w-[104px] shrink-0 snap-start overflow-hidden border border-line bg-black transition-colors hover:border-aurora/60"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={spaceThumb(p)} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.06]" />
          </button>
        ))}
      </div>
    </div>
  );
}

/** The lightbox: one ISS photo at a time, with its caption and credit; ← / → step, Esc closes. */
export function AuroraSpaceDialog() {
  const i = useAppStore((s) => s.spacePhoto);
  const set = useAppStore((s) => s.setSpacePhoto);
  const closeBtn = useRef<HTMLButtonElement>(null);
  const n = SPACE_PHOTOS.length;
  const open = i !== null;
  const p = open ? SPACE_PHOTOS[i] : null;
  const step = (d: number) => i !== null && set((i + d + n) % n);

  useEffect(() => {
    if (open) closeBtn.current?.focus();
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") set(null);
      if (e.key === "ArrowLeft") step(-1);
      if (e.key === "ArrowRight") step(1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  // Warm the neighbours so stepping is instant.
  useEffect(() => {
    if (i === null) return;
    for (const d of [1, -1]) new Image().src = spaceFull(SPACE_PHOTOS[(i + d + n) % n]);
  }, [i, n]);

  return (
    <AnimatePresence>
      {p && (
        <motion.div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-2 backdrop-blur-sm md:p-8"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onMouseDown={(e) => e.target === e.currentTarget && set(null)}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="The aurora from space"
            initial={{ y: 16, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 10, opacity: 0 }}
            transition={{ duration: 0.25, ease: "easeOut" }}
            className="scroll-thin max-h-full w-full max-w-[1100px] overflow-y-auto border border-line bg-[#07090c] p-3 md:p-6"
          >
            <div className="mb-3 flex items-center gap-3">
              <span className="h-2 w-2 rounded-full bg-aurora shadow-[0_0_10px_var(--color-aurora)]" />
              <span className="label !text-[11px] !text-ink">The aurora from space</span>
              <span className="h-px flex-1 bg-white/10" />
              <span className="font-mono text-[10.5px] tabular-nums text-mute" aria-live="polite">
                {i! + 1} / {n}
              </span>
              <button ref={closeBtn} onClick={() => set(null)} aria-label="Close" className="p-1 text-mute hover:text-ink">
                <IconClose width={18} height={18} />
              </button>
            </div>

            <div className="relative mx-auto aspect-[3/2] w-[min(100%,calc(66svh*1.5))] overflow-hidden border border-line bg-black">
              <AnimatePresence initial={false}>
                <motion.img
                  key={p.id}
                  src={spaceFull(p)}
                  alt={p.alt}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.3 }}
                  className="absolute inset-0 h-full w-full object-cover"
                  style={{ backgroundImage: `url(${spaceThumb(p)})`, backgroundSize: "cover" }}
                />
              </AnimatePresence>
              <button
                onClick={() => step(-1)}
                aria-label="Previous photo"
                className="absolute left-2 top-1/2 -translate-y-1/2 border border-white/20 bg-black/55 px-3 py-2 font-mono text-[16px] text-ink backdrop-blur-sm transition-colors hover:border-aurora/60"
              >
                ‹
              </button>
              <button
                onClick={() => step(1)}
                aria-label="Next photo"
                className="absolute right-2 top-1/2 -translate-y-1/2 border border-white/20 bg-black/55 px-3 py-2 font-mono text-[16px] text-ink backdrop-blur-sm transition-colors hover:border-aurora/60"
              >
                ›
              </button>
            </div>

            <div className="mt-3 flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
              <div className="min-w-0">
                <div className="font-display text-[20px] font-semibold leading-tight text-[#ece8e0] [font-stretch:85%]">{p.title}</div>
                <div className="mt-1 font-mono text-[10.5px] uppercase tracking-[0.14em] text-mute">
                  {spaceDate(p)} · {p.where}
                </div>
              </div>
              <a
                href={spaceNasaUrl(p)}
                target="_blank"
                rel="noopener noreferrer"
                className="shrink-0 border border-line px-3.5 py-2.5 font-mono text-[11px] uppercase tracking-[0.18em] text-ink transition-colors hover:border-white/30"
              >
                Full size on NASA ↗
              </a>
            </div>

            <div className="scroll-thin mt-3 flex gap-1.5 overflow-x-auto pb-1">
              {SPACE_PHOTOS.map((q, j) => (
                <button
                  key={q.id}
                  onClick={() => set(j)}
                  aria-label={q.title}
                  aria-current={j === i}
                  className={`aspect-[3/2] w-[76px] shrink-0 overflow-hidden border transition-colors ${j === i ? "border-aurora" : "border-line opacity-60 hover:opacity-100"}`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={spaceThumb(q)} alt="" loading="lazy" className="h-full w-full object-cover" />
                </button>
              ))}
            </div>

            <p className="mt-3 text-[13px] leading-relaxed text-mute">
              Photographed by astronauts on the International Space Station, about 400 km up: the aurora glows 100–300 km
              high, so from orbit you look down onto the curtains. Green is oxygen; the red fringe on top is oxygen higher
              up, where the air is thinnest.
            </p>
            <div className="mt-2 font-mono text-[10px] text-faint">Photo: {p.credit} · NASA Image and Video Library · public domain</div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
