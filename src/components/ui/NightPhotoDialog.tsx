"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useAppStore } from "@/store/useAppStore";
import { IconClose, IconDayPhoto, IconNightPhoto } from "./icons";
import { Segmented } from "./primitives";
import { SatelliteScan } from "./SatelliteScan";
import {
  OLDEST_BACK,
  arcticHasDay,
  dayLabel,
  exportShot,
  latestDay,
  loadNightShot,
  nightRatio,
  polarNight,
  satLabel,
  shiftDay,
  type NightShot,
  type NightView,
  type PhotoTime,
} from "@/lib/nightPhoto";

/**
 * "Night / Day from orbit": NASA's VIIRS photo of the place, the Arctic or the whole Earth, at night (the Day/Night
 * Band) or by day (true colour), to look at and download.
 */
export function NightPhotoDialog() {
  const open = useAppStore((s) => s.nightOpen);
  const setOpen = useAppStore((s) => s.setNightOpen);
  const time = useAppStore((s) => s.photoTime);
  const setTime = useAppStore((s) => s.setPhotoTime);
  const place = useAppStore((s) => s.selection);
  const [view, setView] = useState<NightView>("world");
  const [day, setDay] = useState<string | null>(null);
  const [shot, setShot] = useState<NightShot | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");
  const [trying, setTrying] = useState<{ sat: string; day: string } | null>(null);
  const [reveal, setReveal] = useState(0);
  const reduce = useReducedMotion();
  const host = useRef<HTMLDivElement>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);

  // Each time it opens: the selected place if there is one, else the whole Earth; the newest night.
  useEffect(() => {
    if (!open) return;
    setView(place ? "place" : "world");
    setDay(null);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!place && view === "place") setView("world");
  }, [place, view]);
  // Switching between night and day starts again from the newest photo; the Arctic has no day in its winter.
  useEffect(() => {
    setDay(null);
    if (time === "day" && view === "arctic" && !arcticHasDay(latestDay("day"))) setView(place ? "place" : "world");
  }, [time]); // eslint-disable-line react-hooks/exhaustive-deps

  // A place in polar night has no daytime photo: say so instead of fetching a black frame.
  const dark = time === "day" && view === "place" && !!place && polarNight(place.lat, day ?? latestDay("day"));

  useEffect(() => {
    if (!open || (view === "place" && !place)) return;
    if (dark) {
      setShot(null);
      setBusy(false);
      setErr("");
      return;
    }
    const ctl = new AbortController();
    setBusy(true);
    setErr("");
    setTrying(null);
    loadNightShot(view, place, day, ctl.signal, time, (sat, d) => !ctl.signal.aborted && setTrying({ sat: satLabel(sat), day: d }))
      .then((s) => {
        if (ctl.signal.aborted) return;
        setShot(s);
        setReveal((r) => r + 1);
      })
      .catch(() => {
        if (ctl.signal.aborted) return;
        setShot(null);
        setErr(day ? `NASA has no ${time === "day" ? "daytime" : "night"} pass here for that day` : "Couldn’t reach NASA’s imagery — try again in a minute");
      })
      .finally(() => !ctl.signal.aborted && setBusy(false));
    return () => ctl.abort();
  }, [open, view, place, day, time, dark]);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    el.replaceChildren();
    if (shot) {
      const c = shot.canvas;
      c.className = "block h-full w-full object-contain";
      c.setAttribute("role", "img");
      c.setAttribute("aria-label", `${shot.title} ${shot.time === "day" ? "by day" : "at night"} from orbit, ${dayLabel(shot.day)}`);
      el.appendChild(c);
    }
  }, [shot, open]);

  // The photo on screen belongs to the current mode only once it has loaded.
  const current = shot && shot.time === time ? shot : null;
  const shown = current?.day ?? day ?? latestDay(time);
  const canNext = shown < latestDay(time);
  const canPrev = shown > shiftDay(latestDay(time), -OLDEST_BACK);
  const step = (n: number) => {
    if ((n > 0 && !canNext) || (n < 0 && !canPrev)) return;
    setDay(shiftDay(shown, n));
  };

  useEffect(() => {
    if (open) closeBtn.current?.focus();
  }, [open]);
  // Esc closes, ← / → step through the nights (re-bound each render so `step` sees the current day).
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
      if (e.key === "ArrowLeft") step(-1);
      if (e.key === "ArrowRight") step(1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const flash = (t: string) => {
    setNote(t);
    window.setTimeout(() => setNote((cur) => (cur === t ? "" : cur)), 2600);
  };
  const download = async () => {
    if (!shot) return;
    const { blob, name } = await exportShot(shot);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    flash("Saved");
  };
  const share = async () => {
    if (!shot) return;
    try {
      const { blob, name } = await exportShot(shot);
      const file = new File([blob], name, { type: "image/jpeg" });
      const when = shot.time === "day" ? "by day" : "at night";
      const data: ShareData = { title: `${shot.title} ${when} from orbit`, text: `${shot.title} ${when}, from NASA’s VIIRS satellite`, url: "https://stormwatch.earth", files: [file] };
      if (navigator.canShare && !navigator.canShare(data)) delete data.files;
      await navigator.share(data);
    } catch {
      /* dismissed */
    }
  };
  const canShare = typeof navigator !== "undefined" && "share" in navigator && window.matchMedia("(pointer: coarse)").matches;

  const isDay = time === "day";
  const moonlit = view === "place" && !!place && place.lat >= 55;
  const ready = !!shot && !busy;
  const ratio = nightRatio(view === "place" && !place ? "world" : view, place, time);
  const options: { value: NightView; label: string }[] = [
    ...(place ? [{ value: "place" as const, label: place.name.toUpperCase().slice(0, 18) }] : []),
    ...(!isDay || arcticHasDay(shown) ? [{ value: "arctic" as const, label: "ARCTIC" }] : []),
    { value: "world", label: "WHOLE EARTH" },
  ];
  const Icon = isDay ? IconDayPhoto : IconNightPhoto;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 p-2 backdrop-blur-sm md:p-8"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onMouseDown={(e) => e.target === e.currentTarget && setOpen(false)}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={isDay ? "Day photo from orbit" : "Night photo from orbit"}
            initial={{ y: 16, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 10, opacity: 0 }}
            transition={{ duration: 0.25, ease: "easeOut" }}
            className="bright-data scroll-thin max-h-full w-full max-w-[1040px] overflow-y-auto border border-line bg-[#07090c] p-3 md:p-6"
          >
            <div className="mb-3 flex items-center gap-3">
              <Icon width={20} height={20} className="text-accent" />
              <span className="label !text-[11px] !text-ink">{isDay ? "Day" : "Night"} from orbit</span>
              <span className="h-px flex-1 bg-white/10" />
              <button ref={closeBtn} onClick={() => setOpen(false)} aria-label="Close" className="p-1 text-mute hover:text-ink">
                <IconClose width={18} height={18} />
              </button>
            </div>

            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Segmented<PhotoTime>
                  label="Night or day"
                  value={time}
                  onChange={setTime}
                  options={[
                    { value: "night", label: "NIGHT" },
                    { value: "day", label: "DAY" },
                  ]}
                />
                <Segmented<NightView> label="View" value={view} onChange={setView} options={options} />
              </div>
              <div className="flex items-center border border-line font-mono text-[11px] text-ink" role="group" aria-label="Night">
                <button onClick={() => step(-1)} disabled={!canPrev || busy} aria-label="Night before" className="px-2.5 py-1 text-mute hover:text-ink disabled:opacity-30">
                  ‹
                </button>
                <span className="min-w-[96px] px-1 text-center tracking-wide" aria-live="polite">
                  {dayLabel(shown)}
                </span>
                <button onClick={() => step(1)} disabled={!canNext || busy} aria-label="Night after" className="px-2.5 py-1 text-mute hover:text-ink disabled:opacity-30">
                  ›
                </button>
              </div>
            </div>

            <div
              className="relative mx-auto overflow-hidden border border-line bg-black"
              style={{ aspectRatio: String(ratio), width: `min(100%, calc(64svh * ${ratio.toFixed(3)}))` }}
            >
              <motion.div
                key={reveal}
                ref={host}
                className={`absolute inset-0 ${busy || dark ? "opacity-0" : "opacity-100"}`}
                initial={reduce || reveal === 0 ? false : { clipPath: "inset(0 0 100% 0)" }}
                animate={{ clipPath: "inset(0 0 0% 0)" }}
                transition={{ duration: 1.1, ease: [0.4, 0, 0.6, 1] }}
              />
              {/* The scan line that develops the photo as it arrives. */}
              {reveal > 0 && !reduce && !busy && !dark && (
                <motion.div
                  key={`line-${reveal}`}
                  aria-hidden
                  className="pointer-events-none absolute inset-x-0 h-12 -translate-y-full"
                  style={{ background: "linear-gradient(to bottom, rgba(255,122,26,0), rgba(255,122,26,0.18))" }}
                  initial={{ top: "0%", opacity: 1 }}
                  animate={{ top: "100%", opacity: [1, 1, 0] }}
                  transition={{ duration: 1.1, ease: [0.4, 0, 0.6, 1], opacity: { times: [0, 0.85, 1], duration: 1.1 } }}
                >
                  <span className="absolute inset-x-0 bottom-0 h-[1.5px] bg-[rgba(255,170,110,0.9)] shadow-[0_0_10px_rgba(255,122,26,0.9)]" />
                </motion.div>
              )}
              {(busy || !shot || dark) && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3">
                  {dark ? (
                    <>
                      <div className="label max-w-[440px] px-6 text-center !normal-case !tracking-normal !text-[13px] !text-ink">
                        Polar night in {place!.name}: the sun doesn’t rise, so there is no daytime photo.
                      </div>
                      <button onClick={() => setTime("night")} className="label border border-line px-3 py-1.5 hover:!text-ink">
                        See the night photo
                      </button>
                    </>
                  ) : err && !busy ? (
                    <>
                      <div className="label px-6 text-center !text-amber-300">{err}</div>
                      {canPrev && (
                        <button onClick={() => step(-1)} className="label border border-line px-3 py-1.5 hover:!text-ink">
                          Try the night before
                        </button>
                      )}
                    </>
                  ) : (
                    <SatelliteScan
                      key={`${time}-${view}`}
                      sat={trying?.sat ?? "NOAA-20"}
                      time={time}
                      dayText={dayLabel(trying?.day ?? shown)}
                      target={
                        view === "place" && place
                          ? { kind: "place", name: place.name, lat: place.lat, lon: place.lon }
                          : view === "arctic"
                            ? { kind: "arctic", name: "Arctic" }
                            : { kind: "world", name: "Whole Earth" }
                      }
                    />
                  )}
                </div>
              )}
            </div>

            <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 font-mono text-[10px] text-faint">
              <span>
                {current
                  ? isDay
                    ? `${satLabel(current.sat)} VIIRS true colour · ${dayLabel(current.day)} · ~1:30 pm local`
                    : `${satLabel(current.sat)} VIIRS Day/Night Band · night of ${dayLabel(current.day)} · ~1:30 am local`
                  : isDay
                    ? "VIIRS Corrected Reflectance, true colour"
                    : "VIIRS Day/Night Band"}
              </span>
              {current && current.gaps > 0.12 && <span>{isDay ? "Black areas: not yet passed over, or no daylight" : "Black wedges: gaps between the satellite’s passes"}</span>}
            </div>

            <div className={`mt-3 grid gap-2 ${canShare ? "grid-cols-2 md:grid-cols-3" : "grid-cols-1 md:grid-cols-2"}`}>
              <button
                onClick={download}
                disabled={!ready}
                className="bg-accent px-4 py-3.5 font-mono text-[12px] uppercase tracking-[0.2em] text-black transition-opacity hover:opacity-90 disabled:opacity-40"
              >
                ↓ Download photo
              </button>
              {canShare && (
                <button
                  onClick={share}
                  disabled={!ready}
                  className="border border-accent/50 px-4 py-3.5 font-mono text-[12px] uppercase tracking-[0.2em] text-accent disabled:opacity-40"
                >
                  Share…
                </button>
              )}
              <a
                href={shot?.worldview ?? "https://worldview.earthdata.nasa.gov/"}
                target="_blank"
                rel="noopener noreferrer"
                className={`border border-line px-4 py-3.5 text-center font-mono text-[12px] uppercase tracking-[0.2em] text-ink transition-colors hover:border-white/30 ${
                  canShare ? "col-span-2 md:col-span-1" : ""
                }`}
              >
                Explore on NASA ↗
              </a>
            </div>

            <p className="mt-4 text-[13px] leading-relaxed text-mute">
              {isDay
                ? "True colour, close to what your eye would see from orbit: clouds, snow and ice, deserts, forests, smoke and dust. Stitched from the satellite’s daytime passes, around 1:30 pm local time; the pale stripes over the sea are sun glint."
                : view === "arctic"
                ? "The pale ring around the pole is the aurora oval: the northern lights, as the satellite caught them through the night. Towns glow amber below it, moonlit cloud and ice show grey."
                : moonlit
                  ? "Enhanced night band: moonlit cloud, sea ice and snow show grey-white, towns are bright dots. On active nights the aurora shows as bright arcs and swirls."
                  : "City lights, roads, gas flares and fishing fleets glow amber; clouds lit by the moon show grey. One photo stitched from the satellite’s night passes, around 1:30 am local time."}
            </p>

            <div className="mt-2 flex items-center justify-between font-mono text-[10px] text-faint">
              <span>Imagery: NASA GIBS / EOSDIS · NOAA-20 / NOAA-21</span>
              <span aria-live="polite" className="text-emerald-300">
                {note}
              </span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
