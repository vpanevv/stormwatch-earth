"use client";

import { useEffect, useId, useRef } from "react";
import { AnimatePresence, motion } from "framer-motion";
import type { Place } from "@/types/weather";
import { useAppStore } from "@/store/useAppStore";
import { usePlaceSearch } from "@/hooks/usePlaceSearch";
import { selectCoordinates, selectPlace, useMyLocation } from "@/lib/actions";
import { IconClose, IconCloseUp, IconCrosshair, IconDayPhoto, IconNightPhoto, IconSearch } from "./icons";
import { KIND_LABEL } from "./SearchPanel";

/**
 * "View <city> last night / today from space" (NASA's VIIRS) and "up close" (Sentinel-2, its newest clear day), at the
 * top of the place's card. Full width, so the whole line shows whatever the place is called.
 */
export function CityPhotoButtons({ name }: { name: string }) {
  const open = useAppStore((s) => s.setNightOpen);
  const rows = [
    { time: "night", text: `View ${name} last night from space`, sub: "NASA VIIRS night photo", Icon: IconNightPhoto },
    { time: "day", text: `View ${name} today from space`, sub: "NASA VIIRS true colour", Icon: IconDayPhoto },
    { time: "close", text: `See ${name} up close from space`, sub: "Sentinel-2 · newest clear day", Icon: IconCloseUp },
  ] as const;
  return (
    <div className="mt-4 grid gap-2">
      {rows.map(({ time, text, sub, Icon }) => (
        <button
          key={time}
          onClick={() => open(true, time)}
          aria-haspopup="dialog"
          className={`group flex w-full items-center gap-3 border px-3.5 py-3 text-left transition-colors ${
            time === "night" ? "border-accent/45 bg-accent/[0.07] hover:bg-accent/[0.14]" : "border-line hover:border-white/30"
          }`}
        >
          <Icon width={20} height={20} className="shrink-0 text-accent" />
          <span className="min-w-0 flex-1">
            <span className="block break-words font-mono text-[11.5px] uppercase leading-snug tracking-[0.12em] text-ink">{text}</span>
            <span className="mt-0.5 block font-mono text-[9px] uppercase tracking-[0.14em] text-mute">{sub}</span>
          </span>
          <span aria-hidden className="text-mute transition-colors group-hover:text-ink">
            ↗
          </span>
        </button>
      ))}
    </div>
  );
}

/** The landing's way in: opens the search that ends in the night photo of your city. */
export function CitySpaceButton({ className = "" }: { className?: string }) {
  const open = useAppStore((s) => s.setCitySpaceOpen);
  return (
    <button
      onClick={() => open(true)}
      aria-haspopup="dialog"
      className={`group flex w-full items-center gap-3 border border-accent/50 bg-accent/[0.08] px-3.5 py-2 max-sm:min-h-11 text-left sm:px-4 sm:py-3 transition-colors hover:bg-accent/[0.16] ${className}`}
    >
      <IconNightPhoto width={22} height={22} className="shrink-0 text-accent" />
      <span className="min-w-0 flex-1">
        <span className="block font-mono text-[11px] uppercase tracking-[0.06em] text-ink sm:text-[13px] sm:tracking-[0.14em]">
          <span className="hidden sm:inline">See your</span>
          <span className="sm:hidden">Your</span> city from space last night
        </span>
        <span className="mt-0.5 block truncate max-sm:[@media(max-height:700px)]:hidden font-mono text-[9.5px] uppercase tracking-[0.04em] text-mute sm:tracking-[0.14em]">Real NASA satellite photo · any city</span>
      </span>
      <span aria-hidden className="font-mono text-[14px] text-accent transition-transform group-hover:translate-x-0.5">
        →
      </span>
    </button>
  );
}

/**
 * "Your city from space": a search that waits for a place, then flies there and opens the satellite's night photo of
 * it (the scanning screen first, then the photo).
 */
export function CitySpaceDialog() {
  const isOpen = useAppStore((s) => s.citySpaceOpen);
  const setOpen = useAppStore((s) => s.setCitySpaceOpen);
  const geolocating = useAppStore((s) => s.geolocating);
  const locate = useMyLocation();
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();

  const show = () => {
    const st = useAppStore.getState();
    st.enter();
    st.setNightOpen(true, "night");
  };
  const go = (p: Place) => {
    setOpen(false);
    if (p.kind === "coords") selectCoordinates(p);
    else selectPlace(p);
    show();
  };
  const search = usePlaceSearch(go);
  const { q, setQ, items, active, setActive, busy, choose } = search;

  useEffect(() => {
    if (!isOpen) return;
    setQ("");
    search.setNote(null);
    const id = setTimeout(() => input.current?.focus(), 60);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => {
      clearTimeout(id);
      window.removeEventListener("keydown", onKey);
    };
  }, [isOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  const onLocate = () =>
    locate().then(
      () => {
        setOpen(false);
        show();
      },
      () => search.setNote("Couldn’t get your location — type your city instead"),
    );

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          className="fixed inset-0 z-[60] flex items-start justify-center bg-black/70 p-3 pt-[12vh] backdrop-blur-sm md:p-8 md:pt-[16vh]"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onMouseDown={(e) => e.target === e.currentTarget && setOpen(false)}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Your city from space"
            initial={{ y: 14, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 8, opacity: 0 }}
            transition={{ duration: 0.22, ease: "easeOut" }}
            className="bright-data w-full max-w-[620px] border border-line bg-[#07090c] p-4 md:p-6"
          >
            <div className="mb-4 flex items-center gap-3">
              <IconNightPhoto width={20} height={20} className="text-accent" />
              <span className="label !text-[11px] !text-ink">Your city from space</span>
              <span className="h-px flex-1 bg-white/10" />
              <button onClick={() => setOpen(false)} aria-label="Close" className="p-1 text-mute hover:text-ink">
                <IconClose width={18} height={18} />
              </button>
            </div>
            <p className="mb-4 text-[13px] leading-snug text-[#c9d0d8]">
              Type your city and pick it: NASA’s satellite photo of it from last night opens, taken from 824 km up.
            </p>

            <div className="flex items-center gap-3 border-b border-accent/60 pb-2.5">
              <IconSearch width={18} height={18} className="shrink-0 text-accent" />
              <input
                ref={input}
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  search.setNote(null);
                }}
                onKeyDown={(e) => search.onKeyDown(e, () => setOpen(false))}
                placeholder="Type your city…"
                aria-label="Your city"
                role="combobox"
                aria-expanded={q.trim().length > 0}
                aria-controls={listId}
                aria-activedescendant={items[active] ? `${listId}-${active}` : undefined}
                className="min-w-0 flex-1 bg-transparent font-mono text-[18px] tracking-[0.04em] text-ink placeholder:text-mute focus:outline-none md:text-[22px]"
              />
              {busy && <span className="font-mono text-[10px] tracking-[0.16em] text-accent">SEARCHING</span>}
              <span className="h-7 w-px bg-white/15" />
              <button
                onClick={onLocate}
                disabled={geolocating}
                className="flex shrink-0 items-center gap-2 font-mono text-[11px] uppercase tracking-[0.14em] text-ink transition-colors hover:text-accent disabled:opacity-60"
              >
                <IconCrosshair width={14} height={14} className={geolocating ? "animate-spin" : ""} />
                <span className="hidden sm:inline">{geolocating ? "Locating…" : "My location"}</span>
              </button>
            </div>

            <ul id={listId} role="listbox" className="scroll-thin mt-1 max-h-[46svh] overflow-auto">
              {q.trim().length > 0 && items.length === 0 && (
                <li className="px-3 py-3 font-mono text-[12px] text-mute">{busy ? "Searching…" : "Press Enter to search OpenStreetMap"}</li>
              )}
              {items.map((p, i) => (
                <li
                  key={p.id}
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={i === active}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    choose(p);
                  }}
                  onMouseEnter={() => setActive(i)}
                  className={`flex cursor-pointer items-center gap-3 px-3 py-2.5 ${i === active ? "bg-white/[0.06]" : ""}`}
                >
                  <span className={`h-4 w-px ${i === active ? "bg-accent" : "bg-white/15"}`} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] text-ink">{p.name}</span>
                    {p.context && <span className="block truncate text-[12px] text-mute">{p.context}</span>}
                  </span>
                  <span className="hidden font-mono text-[10px] uppercase tracking-[0.16em] text-faint sm:inline">{KIND_LABEL[p.kind]}</span>
                  <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-accent">From space ↗</span>
                </li>
              ))}
            </ul>
            {search.note && <div className="mt-2 font-mono text-[11px] text-amber-300/90">{search.note}</div>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
