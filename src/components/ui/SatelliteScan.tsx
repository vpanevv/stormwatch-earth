"use client";

import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "framer-motion";

type Props = {
  /** "NOAA-20" / "NOAA-21" / "Sentinel-2A"…: the satellite whose pass is being fetched. */
  sat: string;
  time: "night" | "day" | "close";
  /** What the photo frames: a place's name and coordinates, the Arctic or the whole Earth. */
  target: { name: string; lat?: number; lon?: number; kind: "place" | "arctic" | "world" };
  /** "13 Dec" etc. */
  dayText: string;
};

const fmtLat = (v: number) => `${Math.abs(v).toFixed(2)}°${v >= 0 ? "N" : "S"}`;
const fmtLon = (v: number) => `${Math.abs(v).toFixed(2)}°${v >= 0 ? "E" : "W"}`;

/**
 * The loading screen of the photo from orbit: the satellite itself, in 3D, flying in over the real map and scanning the
 * target (see satelliteScene.ts), with its orbit and progress on a small HUD. Without WebGL only the HUD shows.
 */
export function SatelliteScan({ sat, time, target, dayText }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const mark = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const [elapsed, setElapsed] = useState(0);
  const [ready, setReady] = useState(false);
  const close = time === "close";
  const isDay = time !== "night";

  // The status steps start again whenever the loader moves on to the other satellite or an older pass.
  useEffect(() => {
    const t0 = performance.now();
    setElapsed(0);
    const id = window.setInterval(() => setElapsed((performance.now() - t0) / 1000), 500);
    return () => window.clearInterval(id);
  }, [sat, dayText]);

  const { kind, lat, lon } = target;
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let stop: (() => void) | null = null;
    let gone = false;
    // A photo that is ready at once needs no show: give it a moment before building the scene.
    const id = window.setTimeout(async () => {
      try {
        const { startSatelliteScene } = await import("@/lib/satelliteScene");
        if (gone) return;
        stop = startSatelliteScene(el, {
          kind: close ? "sentinel" : "noaa",
          night: !isDay,
          lat: kind === "arctic" ? 78 : (lat ?? 24),
          lon: kind === "arctic" ? 20 : (lon ?? 10),
          roam: kind === "world",
          still: !!reduce,
          onTarget: (x, y, on) => {
            const m = mark.current;
            if (!m) return;
            m.style.left = `${(x * 100).toFixed(2)}%`;
            m.style.top = `${(y * 100).toFixed(2)}%`;
            m.style.opacity = on ? "1" : "0";
          },
        });
        setReady(true);
      } catch {
        /* no WebGL: the HUD alone */
      }
    }, 120);
    return () => {
      gone = true;
      window.clearTimeout(id);
      stop?.();
      setReady(false);
    };
  }, [close, isDay, kind, lat, lon, reduce]);

  const status = close
    ? elapsed < 1.5
      ? "Looking for the newest clear day"
      : elapsed < 5
        ? `Checking the pass of ${dayText} for clouds`
        : elapsed < 12
          ? "Receiving 10 m detail"
          : "Still downloading from Copernicus"
    : elapsed < 1.5
      ? `Locking on to ${sat}`
      : elapsed < 4
        ? `Receiving the ${isDay ? "daytime" : "night"} pass of ${dayText}`
        : elapsed < 8
          ? isDay
            ? "Stitching the swaths, true colour"
            : "Stitching the swaths, calibrating the light"
          : "Still downloading from NASA";

  const where =
    target.kind === "place" && target.lat != null && target.lon != null
      ? `${fmtLat(target.lat)}  ${fmtLon(target.lon)}`
      : target.kind === "arctic"
        ? "60°N – 90°N"
        : "≈14 orbits a day, stitched";

  return (
    <div className="absolute inset-0 overflow-hidden bg-[#010205]">
      <div ref={host} className={`absolute inset-0 transition-opacity duration-700 ${ready ? "opacity-100" : "opacity-0"}`} aria-hidden />
      {/* Keeps the small print readable over a bright Earth. */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-2/5 bg-gradient-to-t from-black/80 to-transparent" aria-hidden />

      {/* The target on the ground, followed by the scene. */}
      <div ref={mark} className="pointer-events-none absolute h-0 w-0 opacity-0 transition-opacity duration-500" aria-hidden>
        <span className="absolute -left-[9px] -top-[9px] h-[18px] w-[18px]">
          {["left-0 top-0 border-l border-t", "right-0 top-0 border-r border-t", "bottom-0 left-0 border-b border-l", "bottom-0 right-0 border-b border-r"].map((c) => (
            <span key={c} className={`absolute h-[5px] w-[5px] border-white ${c}`} />
          ))}
          <span className="absolute left-1/2 top-1/2 h-[3px] w-[3px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent" />
        </span>
        {kind === "place" && (
          <span className="absolute left-[14px] top-0 max-w-[30vw] -translate-y-1/2 truncate whitespace-nowrap bg-black/55 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.14em] text-white md:max-w-[220px] md:text-[10px]">{target.name}</span>
        )}
      </div>

      {/* Reticle corners */}
      {["left-2 top-2 border-l border-t", "right-2 top-2 border-r border-t", "bottom-2 left-2 border-b border-l", "bottom-2 right-2 border-b border-r"].map((c) => (
        <span key={c} className={`pointer-events-none absolute h-4 w-4 border-accent/60 ${c}`} aria-hidden />
      ))}

      <div className="pointer-events-none absolute inset-0 p-3 font-mono text-[9px] uppercase leading-relaxed tracking-[0.16em] text-mute [text-shadow:0_1px_4px_#000] md:p-4 md:text-[10px]" aria-hidden>
        <div className="absolute left-4 top-3 md:left-6 md:top-4">
          <div className="flex items-center gap-1.5 text-ink">
            <span className="inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-accent" />
            {sat} · {close ? "MSI" : "VIIRS"}
          </div>
          <div>{isDay ? "True colour" : "Day/Night Band"}</div>
        </div>
        {/* A phone has no room for these beside the satellite. */}
        <div className="absolute right-6 top-4 hidden text-right md:block">
          <div>Alt {close ? 786 : 824} km · 7.4 km/s</div>
          <div>{close ? "Swath 290 km · 10:30" : `Swath 3,040 km · ${isDay ? "13:30" : "01:30"}`} local</div>
        </div>
        {/* On a phone the frame is too small for these: the status line takes their place. */}
        <div className="absolute bottom-4 left-6 hidden md:block">
          <div className="text-ink">Target · {target.name}</div>
          <div>{where}</div>
        </div>
        <div className="absolute bottom-4 right-6 hidden text-right md:block">
          <div>{close ? "Push-broom scan" : "Whisk-broom scan"}</div>
          <div>{close ? "Copernicus" : "NASA GIBS"}</div>
        </div>
      </div>

      {/* Above the corner labels where the frame is too narrow to hold all three side by side. */}
      <div className={`absolute inset-x-0 bottom-3 flex justify-center px-7 ${kind === "arctic" ? "md:bottom-[68px]" : "md:bottom-4"}`}>
        <div role="status" aria-live="polite" className="label bg-black/60 px-2.5 py-1 text-center !text-[9px] !text-ink backdrop-blur-[2px] md:px-3 md:py-1.5 md:!text-[10px]">
          {status}…
        </div>
      </div>
    </div>
  );
}
