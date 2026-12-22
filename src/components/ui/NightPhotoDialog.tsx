"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useAppStore } from "@/store/useAppStore";
import { IconClose, IconCloseUp, IconDayPhoto, IconNightPhoto } from "./icons";
import { Segmented } from "./primitives";
import { SatelliteScan } from "./SatelliteScan";
import {
  OLDEST_BACK,
  arcticHasDay,
  dayLabel,
  exportShot,
  hasDetail,
  latestDay,
  loadDetail,
  loadNightShot,
  maxZoom,
  nightRatio,
  pinOn,
  polarNight,
  satLabel,
  shiftDay,
  type NightShot,
  type NightView,
  type PhotoRect,
  type PhotoMode,
} from "@/lib/nightPhoto";
import { CLOSE_RATIO, CloseUpError, closeStep, loadCloseShot } from "@/lib/closeUp";

type Detail = { canvas: HTMLCanvasElement; r: PhotoRect; z: number; key: number };
/** The clock at the place when the satellite passed ("11:28 local"), or UTC while its timezone isn't known. */
const passTime = (t: number, timeZone?: string) => {
  try {
    if (timeZone) return `${new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone }).format(t)} local`;
  } catch {
    /* unknown zone name */
  }
  return `${new Date(t).toISOString().slice(11, 16)} UTC`;
};
const half = (z: number) => 0.5 / z;
const clampC = (v: number, z: number) => Math.min(1 - half(z), Math.max(half(z), v));

/**
 * "Night / Day from orbit": NASA's VIIRS photo of the place, the Arctic or the whole Earth, at night (the Day/Night
 * Band) or by day (true colour), or the place up close from Sentinel-2, to look at and download.
 */
export function NightPhotoDialog() {
  const open = useAppStore((s) => s.nightOpen);
  const setOpen = useAppStore((s) => s.setNightOpen);
  const mode = useAppStore((s) => s.photoTime);
  const setTime = useAppStore((s) => s.setPhotoTime);
  const place = useAppStore((s) => s.selection);
  // Up close needs a place; without one it is the day photo.
  const time: PhotoMode = mode === "close" && !place ? "day" : mode;
  const close = time === "close";
  const nasa = time === "night" ? "night" : "day";
  /** Up close there is no clear photo older / newer than this day. */
  const [ends, setEnds] = useState<{ first: string | null; last: string | null }>({ first: null, last: null });
  const stepping = useRef<AbortController | null>(null);
  const [view, setView] = useState<NightView>("world");
  const [day, setDay] = useState<string | null>(null);
  const [shot, setShot] = useState<NightShot | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");
  const [trying, setTrying] = useState<{ sat: string; day: string } | null>(null);
  const [reveal, setReveal] = useState(0);
  const timeZone = useAppStore((s) => s.weather.data?.timezone);
  const reduce = useReducedMotion();
  const host = useRef<HTMLDivElement>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);
  // Zoom: the photo is scaled up at once, then the part in view is fetched again from NASA at full detail.
  const frame = useRef<HTMLDivElement>(null);
  const detailHost = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [zoom, setZoom] = useState(1);
  const [center, setCenter] = useState({ x: 0.5, y: 0.5 });
  const [detail, setDetail] = useState<Detail | null>(null);
  const detailRef = useRef<Detail | null>(null);
  detailRef.current = detail;
  const [sharpening, setSharpening] = useState(false);
  const drag = useRef<{ id: number; x: number; y: number; cx: number; cy: number } | null>(null);
  const [dragging, setDragging] = useState(false);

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
    if (close) setView("place");
    else if (time === "day" && view === "arctic" && !arcticHasDay(latestDay("day"))) setView(place ? "place" : "world");
  }, [time]); // eslint-disable-line react-hooks/exhaustive-deps

  // A place in polar night has no daytime photo: say so instead of fetching a black frame.
  const dark = time === "day" && view === "place" && !!place && polarNight(place.lat, day ?? latestDay("day"));

  useEffect(() => {
    if (!open || (view === "place" && !place) || (close && view !== "place")) return;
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
    const onTry = (sat: string, d: string) => !ctl.signal.aborted && setTrying({ sat: satLabel(sat), day: d });
    (close ? loadCloseShot(place!, day, ctl.signal, onTry) : loadNightShot(view, place, day, ctl.signal, nasa, onTry))
      .then((s) => {
        if (ctl.signal.aborted) return;
        if (close && !day) setEnds({ first: null, last: s.day });
        setShot(s);
        setReveal((r) => r + 1);
      })
      .catch((e) => {
        if (ctl.signal.aborted) return;
        setShot(null);
        if (close) return setErr(e instanceof CloseUpError ? e.message : "Couldn’t reach the Sentinel-2 archive — try again in a minute");
        setErr(day ? `NASA has no ${time === "day" ? "daytime" : "night"} pass here for that day` : "Couldn’t reach NASA’s imagery — try again in a minute");
      })
      .finally(() => !ctl.signal.aborted && setBusy(false));
    return () => ctl.abort();
  }, [open, view, place, day, time, dark]); // eslint-disable-line react-hooks/exhaustive-deps
  // Leaving a photo also leaves the search for the one before or after it.
  useEffect(() => () => stepping.current?.abort(), [open, place, time]);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    el.replaceChildren();
    if (shot) {
      const c = shot.canvas;
      c.className = "block h-full w-full object-contain";
      c.setAttribute("role", "img");
      c.setAttribute("aria-label", `${shot.title} ${shot.time === "close" ? "up close" : shot.time === "day" ? "by day" : "at night"} from orbit, ${dayLabel(shot.day)}`);
      el.appendChild(c);
    }
  }, [shot, open]);

  // A new photo starts whole again.
  useEffect(() => {
    setZoom(1);
    setCenter({ x: 0.5, y: 0.5 });
    setDetail(null);
  }, [shot]);

  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, [open]);

  useEffect(() => {
    const el = detailHost.current;
    if (!el) return;
    el.replaceChildren();
    if (detail) {
      detail.canvas.className = "block h-full w-full";
      el.appendChild(detail.canvas);
    }
  }, [detail]);

  // The photo on screen belongs to the current mode only once it has loaded.
  const current = shot && shot.time === time ? shot : null;
  // Where the place is on the photo: a tiny pin and its name, since from 824 km up a city is only a patch of light.
  const pin = current ? pinOn(view === "place" && !place ? "world" : view, place, current.time) : null;
  const shown = current?.day ?? day ?? latestDay(nasa);

  const maxZ = current && size.h ? maxZoom(current, size.h) : 1;
  const x0 = center.x - half(zoom);
  const y0 = center.y - half(zoom);
  const zoomTo = (nz: number, at?: { x: number; y: number; sx: number; sy: number }) => {
    nz = Math.min(maxZ, Math.max(1, nz));
    if (nz === zoom) return;
    if (nz === 1) {
      setZoom(1);
      setCenter({ x: 0.5, y: 0.5 });
      setDetail(null);
      return;
    }
    let c = center;
    // From the whole photo, "+" heads for the pin; a double-click keeps the spot under the pointer still.
    if (at) c = { x: at.x - at.sx / nz + half(nz), y: at.y - at.sy / nz + half(nz) };
    else if (zoom === 1 && pin) c = { x: pin.x, y: pin.y };
    setZoom(nz);
    setCenter({ x: clampC(c.x, nz), y: clampC(c.y, nz) });
  };
  const zoomIn = () => zoomTo(zoom * 2);
  const zoomOut = () => zoomTo(zoom / 2);

  // Once the view settles, fetch just the part in view (with a margin to pan into) at the screen's own resolution.
  useEffect(() => {
    if (!current || zoom <= 1 || !size.w || !hasDetail(current)) return;
    const vis = { x0: center.x - half(zoom), y0: center.y - half(zoom), x1: center.x + half(zoom), y1: center.y + half(zoom) };
    const d = detailRef.current;
    if (d && d.z >= zoom && d.r.x0 <= vis.x0 + 1e-6 && d.r.y0 <= vis.y0 + 1e-6 && d.r.x1 >= vis.x1 - 1e-6 && d.r.y1 >= vis.y1 - 1e-6) return;
    const pad = 0.3 / zoom;
    const r = { x0: Math.max(0, vis.x0 - pad), y0: Math.max(0, vis.y0 - pad), x1: Math.min(1, vis.x1 + pad), y1: Math.min(1, vis.y1 + pad) };
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    let w = (r.x1 - r.x0) * zoom * size.w * dpr;
    let h = (r.y1 - r.y0) * zoom * size.h * dpr;
    const k = Math.min(1, 2400 / Math.max(w, h));
    w = Math.round(w * k);
    h = Math.round(h * k);
    const ctl = new AbortController();
    const z = zoom;
    const t = window.setTimeout(() => {
      setSharpening(true);
      loadDetail(current, r, w, h, ctl.signal)
        .then((canvas) => !ctl.signal.aborted && setDetail({ canvas, r, z, key: performance.now() }))
        .catch(() => {})
        .finally(() => !ctl.signal.aborted && setSharpening(false));
    }, 300);
    return () => {
      window.clearTimeout(t);
      ctl.abort();
      setSharpening(false);
    };
  }, [current, zoom, center.x, center.y, size.w, size.h]);

  const onPointerDown = (e: React.PointerEvent) => {
    if (zoom <= 1 || (e.target as HTMLElement).closest("button")) return;
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, cx: center.x, cy: center.y };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* the pointer is already gone */
    }
    setDragging(true);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const g = drag.current;
    if (!g || g.id !== e.pointerId || !size.w) return;
    setCenter({ x: clampC(g.cx - (e.clientX - g.x) / (size.w * zoom), zoom), y: clampC(g.cy - (e.clientY - g.y) / (size.h * zoom), zoom) });
  };
  const onPointerUp = (e: React.PointerEvent) => {
    if (drag.current?.id !== e.pointerId) return;
    drag.current = null;
    setDragging(false);
  };
  const onDoubleClick = (e: React.MouseEvent) => {
    if (!current || busy || (e.target as HTMLElement).closest("button")) return;
    const b = e.currentTarget.getBoundingClientRect();
    const sx = (e.clientX - b.left) / b.width;
    const sy = (e.clientY - b.top) / b.height;
    if (zoom >= maxZ) return zoomTo(1);
    zoomTo(zoom * 2, { x: x0 + sx / zoom, y: y0 + sy / zoom, sx, sy });
  };
  const canNext = close ? !!current && !!ends.last && shown < ends.last : shown < latestDay(nasa);
  const canPrev = close ? !!current && shown !== ends.first : shown > shiftDay(latestDay(nasa), -OLDEST_BACK);
  const step = (n: number) => {
    if ((n > 0 && !canNext) || (n < 0 && !canPrev)) return;
    if (!close) return setDay(shiftDay(shown, n));
    if (busy) return;
    // Up close: on to the next day without cloud over the place, which takes a moment to find.
    const ctl = (stepping.current = new AbortController());
    setTrying(null);
    setBusy(true);
    closeStep(place!, shown, n, ctl.signal)
      .then((d) => {
        if (ctl.signal.aborted) return;
        if (d) return setDay(d);
        setBusy(false);
        setEnds((e) => (n < 0 ? { ...e, first: shown } : { ...e, last: shown }));
        flash(n < 0 ? "No older clear photo" : "No newer clear photo");
      })
      .catch(() => {
        if (ctl.signal.aborted) return;
        setBusy(false);
        flash("Couldn’t reach the archive");
      });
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
      if (!current || busy) return;
      if (e.key === "+" || e.key === "=") zoomIn();
      if (e.key === "-" || e.key === "_") zoomOut();
      if (e.key === "0") zoomTo(1);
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
    const { blob, name } = await exportShot(shot, pin);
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
      const { blob, name } = await exportShot(shot, pin);
      const file = new File([blob], name, { type: "image/jpeg" });
      const when = shot.time === "close" ? "up close" : shot.time === "day" ? "by day" : "at night";
      const data: ShareData = { title: `${shot.title} ${when} from orbit`, text: `${shot.title} ${when}, from ${shot.time === "close" ? "the Sentinel-2 satellite" : "NASA’s VIIRS satellite"}`, url: "https://stormwatch.earth", files: [file] };
      if (navigator.canShare && !navigator.canShare(data)) delete data.files;
      await navigator.share(data);
    } catch {
      /* dismissed */
    }
  };
  const canShare = typeof navigator !== "undefined" && "share" in navigator && window.matchMedia("(pointer: coarse)").matches;

  const isDay = time !== "night";
  const moonlit = view === "place" && !!place && place.lat >= 55;
  const ready = !!shot && !busy;
  const ratio = close ? CLOSE_RATIO : nightRatio(view === "place" && !place ? "world" : view, place, nasa);
  const options: { value: NightView; label: string }[] = [
    ...(place ? [{ value: "place" as const, label: place.name.toUpperCase().slice(0, 18) }] : []),
    ...(!isDay || arcticHasDay(shown) ? [{ value: "arctic" as const, label: "ARCTIC" }] : []),
    { value: "world", label: "WHOLE EARTH" },
  ];
  const Icon = close ? IconCloseUp : isDay ? IconDayPhoto : IconNightPhoto;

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
            aria-label={close ? "Close-up photo from orbit" : isDay ? "Day photo from orbit" : "Night photo from orbit"}
            initial={{ y: 16, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 10, opacity: 0 }}
            transition={{ duration: 0.25, ease: "easeOut" }}
            className="bright-data scroll-thin max-h-full w-full max-w-[1040px] overflow-y-auto border border-line bg-[#07090c] p-3 md:p-6"
          >
            <div className="mb-3 flex items-center gap-3">
              <Icon width={20} height={20} className="text-accent" />
              <span className="label !text-[11px] !text-ink">{close ? "Up close" : isDay ? "Day" : "Night"} from orbit</span>
              <span className="h-px flex-1 bg-white/10" />
              <button ref={closeBtn} onClick={() => setOpen(false)} aria-label="Close" className="p-1 text-mute hover:text-ink">
                <IconClose width={18} height={18} />
              </button>
            </div>

            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Segmented<PhotoMode>
                  label="Night, day or up close"
                  value={time}
                  onChange={setTime}
                  options={[
                    { value: "night", label: "NIGHT" },
                    { value: "day", label: "DAY" },
                    ...(place ? [{ value: "close" as const, label: "UP CLOSE" }] : []),
                  ]}
                />
                {!close && <Segmented<NightView> label="View" value={view} onChange={setView} options={options} />}
              </div>
              <div className="flex items-center border border-line font-mono text-[11px] text-ink" role="group" aria-label={close ? "Clear day" : "Day"}>
                <button onClick={() => step(-1)} disabled={!canPrev || busy} aria-label={close ? "Clear day before" : isDay ? "Day before" : "Night before"} className="px-2.5 py-1 text-mute hover:text-ink disabled:opacity-30">
                  ‹
                </button>
                <span className="min-w-[96px] px-1 text-center tracking-wide" aria-live="polite">
                  {close && !current ? "…" : dayLabel(shown)}
                </span>
                <button onClick={() => step(1)} disabled={!canNext || busy} aria-label={close ? "Clear day after" : isDay ? "Day after" : "Night after"} className="px-2.5 py-1 text-mute hover:text-ink disabled:opacity-30">
                  ›
                </button>
              </div>
            </div>

            <div
              ref={frame}
              className={`relative mx-auto select-none overflow-hidden border border-line bg-black ${zoom > 1 ? (dragging ? "cursor-grabbing" : "cursor-grab") : ""}`}
              style={{ aspectRatio: String(ratio), width: `min(100%, calc(64svh * ${ratio.toFixed(3)}))`, touchAction: zoom > 1 ? "none" : "pan-y" }}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
              onDoubleClick={onDoubleClick}
            >
              <div
                className="absolute inset-0 origin-top-left"
                style={{
                  transform: `scale(${zoom}) translate(${-x0 * 100}%, ${-y0 * 100}%)`,
                  transition: dragging || reduce ? "none" : "transform 280ms cubic-bezier(0.3, 0, 0.2, 1)",
                }}
              >
                <motion.div
                  key={reveal}
                  ref={host}
                  className={`absolute inset-0 ${busy || dark ? "opacity-0" : "opacity-100"}`}
                  initial={reduce || reveal === 0 ? false : { clipPath: "inset(0 0 100% 0)" }}
                  animate={{ clipPath: "inset(0 0 0% 0)" }}
                  transition={{ duration: 1.1, ease: [0.4, 0, 0.6, 1] }}
                />
                {/* The sharp re-fetch of the part in view, laid over the photo where it belongs. */}
                <motion.div
                  key={detail?.key ?? "none"}
                  ref={detailHost}
                  aria-hidden
                  className={`absolute ${busy || dark || !detail ? "hidden" : ""}`}
                  style={detail ? { left: `${detail.r.x0 * 100}%`, top: `${detail.r.y0 * 100}%`, width: `${(detail.r.x1 - detail.r.x0) * 100}%`, height: `${(detail.r.y1 - detail.r.y0) * 100}%` } : undefined}
                  initial={reduce ? false : { opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.4 }}
                />
              </div>
              {pin && !busy && !dark && (pin.x - x0) * zoom > 0 && (pin.x - x0) * zoom < 1 && (pin.y - y0) * zoom > 0 && (pin.y - y0) * zoom < 1 && (
                <motion.div
                  key={`pin-${reveal}-${view}`}
                  aria-hidden
                  className="pointer-events-none absolute h-0 w-0"
                  style={{
                    left: `${(pin.x - x0) * zoom * 100}%`,
                    top: `${(pin.y - y0) * zoom * 100}%`,
                    transition: dragging || reduce ? "none" : "left 280ms cubic-bezier(0.3, 0, 0.2, 1), top 280ms cubic-bezier(0.3, 0, 0.2, 1)",
                  }}
                  initial={reduce ? false : { opacity: 0, scale: 0.5 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ delay: reduce || reveal === 0 ? 0 : 1.05, duration: 0.35, ease: "easeOut" }}
                >
                  <span className="absolute -left-[7px] -top-[7px] h-[14px] w-[14px] rounded-full border-[1.5px] border-accent shadow-[0_0_8px_rgba(0,0,0,0.9)]" />
                  {!reduce && <span className="absolute -left-[7px] -top-[7px] h-[14px] w-[14px] animate-ping rounded-full border border-accent/70 [animation-duration:2.2s]" />}
                  <span className="absolute -left-[2.5px] -top-[2.5px] h-[5px] w-[5px] rounded-full bg-accent-soft" />
                  <span
                    className={`absolute top-0 -translate-y-1/2 whitespace-nowrap bg-[rgba(4,6,12,0.78)] px-1.5 py-[3px] font-mono text-[9px] font-semibold uppercase leading-none tracking-[0.14em] text-ink md:text-[10px] ${
                      (pin.x - x0) * zoom > 0.78 ? "right-[12px]" : "left-[12px]"
                    }`}
                  >
                    {pin.name}
                  </span>
                </motion.div>
              )}
              {current && !busy && !dark && maxZ > 1 && (
                <div className="absolute right-2 top-2 z-10 flex flex-col border border-white/15 bg-[rgba(4,6,12,0.8)] font-mono text-ink backdrop-blur-sm" role="group" aria-label="Zoom">
                  <button onClick={zoomIn} disabled={zoom >= maxZ} aria-label="Zoom in" className="grid h-9 w-9 place-items-center text-[18px] leading-none hover:bg-white/10 disabled:opacity-30">
                    +
                  </button>
                  <button
                    onClick={() => zoomTo(1)}
                    disabled={zoom === 1}
                    aria-label="Show the whole photo"
                    className="border-y border-white/15 py-1 text-[9px] tracking-wider text-mute hover:text-ink disabled:hover:text-mute"
                  >
                    {zoom}×
                  </button>
                  <button onClick={zoomOut} disabled={zoom <= 1} aria-label="Zoom out" className="grid h-9 w-9 place-items-center text-[18px] leading-none hover:bg-white/10 disabled:opacity-30">
                    −
                  </button>
                </div>
              )}
              {sharpening && !busy && (
                <div className="pointer-events-none absolute bottom-2 left-2 flex items-center gap-1.5 bg-[rgba(4,6,12,0.8)] px-2 py-1 font-mono text-[9px] uppercase tracking-[0.16em] text-mute">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-accent" />
                  Sharpening from {close ? "Copernicus" : "NASA"}
                </div>
              )}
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
                      {close ? (
                        <button onClick={() => setTime("day")} className="label border border-line px-3 py-1.5 hover:!text-ink">
                          See the wide day photo
                        </button>
                      ) : (
                        canPrev && (
                          <button onClick={() => step(-1)} className="label border border-line px-3 py-1.5 hover:!text-ink">
                            Try the {isDay ? "day" : "night"} before
                          </button>
                        )
                      )}
                    </>
                  ) : (
                    <SatelliteScan
                      key={`${time}-${view}`}
                      sat={trying?.sat ?? (close ? "Sentinel-2" : "NOAA-20")}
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
                {close
                  ? current
                    ? `${current.sat} · 10 m per pixel · ${dayLabel(current.day)}, ${passTime(current.takenAt!, timeZone)}`
                    : "Sentinel-2, true colour, 10 m per pixel"
                  : current
                    ? isDay
                      ? `${satLabel(current.sat)} VIIRS true colour · ${dayLabel(current.day)} · ~1:30 pm local`
                      : `${satLabel(current.sat)} VIIRS Day/Night Band · night of ${dayLabel(current.day)} · ~1:30 am local`
                    : isDay
                      ? "VIIRS Corrected Reflectance, true colour"
                      : "VIIRS Day/Night Band"}
              </span>
              {current && close && (
                <span>
                  {(current.cloud ?? 0) > 0.08
                    ? `Clearest recent pass, ${Math.round(current.cloud! * 100)}% cloud`
                    : ends.last === current.day
                      ? "Newest clear pass"
                      : "Earlier clear pass"}
                  {` · ${Math.round(16 / zoom)} km across`}
                </span>
              )}
              {current && !close && current.gaps > 0.12 && <span>{isDay ? "Black areas: not yet passed over, or no daylight" : "Black wedges: gaps between the satellite’s passes"}</span>}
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
                href={current?.worldview ?? (close ? "https://browser.dataspace.copernicus.eu/" : "https://worldview.earthdata.nasa.gov/")}
                target="_blank"
                rel="noopener noreferrer"
                className={`border border-line px-4 py-3.5 text-center font-mono text-[12px] uppercase tracking-[0.2em] text-ink transition-colors hover:border-white/30 ${
                  canShare ? "col-span-2 md:col-span-1" : ""
                }`}
              >
                {close ? "Explore on Copernicus ↗" : "Explore on NASA ↗"}
              </a>
            </div>

            <p className="mt-4 text-[13px] leading-relaxed text-mute">
              {close
                ? "The European Union’s Sentinel-2 satellites pass every few days, 786 km up, and see details 10 metres across: streets, blocks, parks, runways. It opens on the newest day the sky here was clear, which can be days or weeks ago; ‹ goes back through earlier clear days."
                : isDay
                ? "True colour, close to what your eye would see from orbit: clouds, snow and ice, deserts, forests, smoke and dust. Stitched from the satellite’s daytime passes, around 1:30 pm local time; the pale stripes over the sea are sun glint."
                : view === "arctic"
                ? "The pale ring around the pole is the aurora oval: the northern lights, as the satellite caught them through the night. Towns glow amber below it, moonlit cloud and ice show grey."
                : moonlit
                  ? "Enhanced night band: moonlit cloud, sea ice and snow show grey-white, towns are bright dots. On active nights the aurora shows as bright arcs and swirls."
                  : "City lights, roads, gas flares and fishing fleets glow amber; clouds lit by the moon show grey. One photo stitched from the satellite’s night passes, around 1:30 am local time."}
            </p>

            <div className="mt-2 flex items-center justify-between font-mono text-[10px] text-faint">
              <span>{close ? `Contains modified Copernicus Sentinel data ${shown.slice(0, 4)}` : "Imagery: NASA GIBS / EOSDIS · NOAA-20 / NOAA-21"}</span>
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
