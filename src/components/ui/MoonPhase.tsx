"use client";

import { useEffect, useId, useState } from "react";
import type { MoonInfo } from "@/types/weather";
import { compassPoint, litLabel, moonInSky, moonPhase, moonSvg } from "@/lib/moon";
import { fetchMoon, phaseLabel } from "@/lib/moonClient";
import { fmtDate, fmtTime } from "@/lib/format";

/** The Moon drawn in the browser (lib/moon.ts): shown until NASA's picture arrives, or if it can't. */
export function MoonIcon({ lat, size = 20, t, className = "" }: { lat: number; size?: number; t?: number; className?: string }) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const svg = moonSvg(moonPhase(t), { size, south: lat < 0, id: `m${id}` });
  return <span aria-hidden className={`inline-block shrink-0 leading-none ${className}`} style={{ width: size, height: size }} dangerouslySetInnerHTML={{ __html: svg }} />;
}

type MoonState = { status: "loading" | "ok" | "failed"; info: MoonInfo | null };

function useMoon(lat: number, lon: number, utcOffsetSeconds: number): MoonState {
  const [st, setSt] = useState<MoonState>({ status: "loading", info: null });
  const [hour, setHour] = useState(() => Math.floor(Date.now() / 3_600_000));
  useEffect(() => {
    const id = setInterval(() => setHour(Math.floor(Date.now() / 3_600_000)), 60_000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    let alive = true;
    // Keep the last answer while the new place loads: NASA's picture and the phase dates are the same everywhere
    // (only the tilt, worked out here, and the rise and set times, hidden until they arrive, belong to the place).
    setSt((cur) => ({ status: cur.info ? cur.status : "loading", info: cur.info }));
    fetchMoon(lat, lon, utcOffsetSeconds).then((v) => alive && setSt({ status: v ? "ok" : "failed", info: v }));
    return () => {
      alive = false;
    };
  }, [lat, lon, utcOffsetSeconds, hour]);
  return st;
}

/** Re-renders every minute: the Moon turns and climbs as the night goes on. */
function useMinute() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

const SIZE = 64;
/** NASA's frame is the Moon on black; a circle at the frame's edge drops the black corners (the Moon fills 84–96 %). */
const DISC_MASK = "radial-gradient(circle closest-side, #000 97%, transparent 100%)";

/**
 * Tonight's Moon at the place: NASA's picture of it for this hour, turned the way it stands in this place's sky
 * right now (a crescent lies on its back near the equator and is upside down in the far south), how much is lit,
 * its age and distance, where it is in the sky, today's moonrise and moonset in local time (US Naval Observatory),
 * and the next new and full moons.
 */
export function MoonBlock({ lat, lon, utcOffsetSeconds, className = "" }: { lat: number; lon: number; utcOffsetSeconds: number; className?: string }) {
  const { status, info: m } = useMoon(lat, lon, utcOffsetSeconds);
  const now = useMinute();
  // Which picture has loaded or failed, by its address: no reset step that could race a picture already in the
  // browser's cache (its load event can come before an effect runs, and the reset would then hide it for good).
  const [loaded, setLoaded] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const local = moonPhase(now); // name and waxing/waning
  const lit = m?.nasa?.illumination ?? local.illumination;
  const age = m?.nasa?.age ?? local.age;
  const img = m?.nasa?.image ?? null; // celestial north up; turned below
  const imgState = !img ? "loading" : loaded === img ? "ok" : failed === img ? "failed" : "loading";
  const sky = m?.nasa ? moonInSky(lat, lon, m.nasa.ra, m.nasa.dec, now) : null;

  const next = m?.phases?.[0];
  const nextFull = m?.phases?.find((p) => p.phase === "Full Moon");
  const events = m?.phases
    ? [next, nextFull && nextFull !== next ? nextFull : undefined].filter((e): e is NonNullable<typeof e> => !!e)
    : status === "failed"
      ? [{ phase: local.nextNew < local.nextFull ? "New Moon" : "Full Moon", time: Math.min(local.nextNew, local.nextFull) }]
      : [];
  const when = (t: number) => `${fmtDate(t, utcOffsetSeconds)} ${fmtTime(t, utcOffsetSeconds)}`;
  const here = !!m && m.lat === +lat.toFixed(2) && m.lon === +lon.toFixed(2);
  const t = here ? m?.today : undefined;
  const dist = m?.nasa?.distanceKm;
  const superMoon = dist !== undefined && dist < 361_000 && lit > 0.97;
  const showDrawn = status === "failed" || (status === "ok" && (!img || imgState === "failed"));

  return (
    <div className={`flex items-center gap-3.5 ${className}`}>
      <div className="relative shrink-0" style={{ width: SIZE, height: SIZE }}>
        {/* the Moon's outline while it loads, so nothing else flashes in its place */}
        {!showDrawn && imgState !== "ok" && <div className="absolute inset-[3px] animate-pulse rounded-full border border-white/10 bg-white/[0.03]" />}
        {img && !showDrawn && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={img}
            src={img}
            alt={`The Moon now, ${litLabel(lit)} lit, as it stands in the sky here; picture: NASA's Scientific Visualization Studio`}
            width={SIZE}
            height={SIZE}
            ref={(el) => {
              // Already decoded from the cache before React saw its load event.
              if (el?.complete && el.naturalWidth > 0 && loaded !== img) setLoaded(img);
            }}
            onLoad={() => setLoaded(img)}
            onError={() => setFailed(img)}
            className={`h-full w-full transition-[opacity,transform] duration-500 ${imgState === "ok" ? "opacity-100" : "opacity-0"}`}
            style={{ transform: `rotate(${sky ? sky.parallactic : 0}deg)`, WebkitMaskImage: DISC_MASK, maskImage: DISC_MASK }}
          />
        )}
        {/* The Moon's edge at its true size in NASA's frame (it fills 96 % of it at 356,750 km, less when farther):
            near new moon the real picture is almost black, and this shows where the Moon is. */}
        {!showDrawn && imgState === "ok" && dist !== undefined && (
          <div
            aria-hidden
            className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/[0.14]"
            style={{ width: SIZE * Math.min(1, (0.9616 * 356_750) / dist), height: SIZE * Math.min(1, (0.9616 * 356_750) / dist) }}
          />
        )}
        {showDrawn && <MoonIcon lat={lat} size={SIZE - 10} t={now} className="m-[5px]" />}
      </div>
      <div className="min-w-0 font-mono text-[11px] leading-[1.55] tracking-[0.04em] text-ink/75">
        <div className="text-[12px] text-ink">
          <span className="uppercase tracking-[0.14em]">{local.name}</span> <span className="text-[14px] tabular-nums">{litLabel(lit)}</span>
          {superMoon && <span className="ml-2 text-accent">SUPERMOON</span>}
        </div>
        <div className="tabular-nums">
          {age.toFixed(1)} days old{dist !== undefined && ` · ${Math.round(dist).toLocaleString("en-US")} km away`}
        </div>
        {sky && (
          <div className="tabular-nums">
            {sky.altitude > 0 ? `In the sky now · ${Math.round(sky.altitude)}° up in the ${compassPoint(sky.azimuth)}` : "Below the horizon now"}
            {/* within about a day and a half of new moon it rises and sets with the Sun, lost in its glare */}
            {lit < 0.02 && " · too near the Sun to see"}
          </div>
        )}
        {t && (
          <div className="tabular-nums">
            Today: {t.rise ? `moonrise ${t.rise}` : "no moonrise"} · {t.set ? `set ${t.set}` : "no moonset"}
          </div>
        )}
        {events.map((e) => (
          <div key={e.phase + e.time} className="tabular-nums">
            {phaseLabel(e.phase)} {when(e.time)}
          </div>
        ))}
      </div>
    </div>
  );
}
