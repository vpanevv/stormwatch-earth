"use client";

import { useEffect, useId, useState } from "react";
import type { MoonInfo } from "@/types/weather";
import { litLabel, moonPhase, moonSvg } from "@/lib/moon";
import { fetchMoon, moonImage, phaseLabel } from "@/lib/moonClient";
import { fmtDate, fmtTime } from "@/lib/format";

/** The Moon drawn in the browser (lib/moon.ts): shown until NASA's picture arrives, or if it can't. */
export function MoonIcon({ lat, size = 20, t, className = "" }: { lat: number; size?: number; t?: number; className?: string }) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const svg = moonSvg(moonPhase(t), { size, south: lat < 0, id: `m${id}` });
  return <span aria-hidden className={`inline-block shrink-0 leading-none ${className}`} style={{ width: size, height: size }} dangerouslySetInnerHTML={{ __html: svg }} />;
}

function useMoon(lat: number, lon: number, utcOffsetSeconds: number) {
  const [m, setM] = useState<MoonInfo | null>(null);
  const [hour, setHour] = useState(() => Math.floor(Date.now() / 3_600_000));
  useEffect(() => {
    const id = setInterval(() => setHour(Math.floor(Date.now() / 3_600_000)), 60_000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    let alive = true;
    setM(null);
    fetchMoon(lat, lon, utcOffsetSeconds).then((v) => alive && setM(v));
    return () => {
      alive = false;
    };
  }, [lat, lon, utcOffsetSeconds, hour]);
  return m;
}

const SIZE = 64;

/**
 * Tonight's Moon at the place: NASA's picture of it for this hour (phase, tilt and libration as it really looks,
 * upside down south of the equator), how much is lit, its age and distance, today's moonrise and moonset in local
 * time (US Naval Observatory), and the next new and full moons.
 */
export function MoonBlock({ lat, lon, utcOffsetSeconds, className = "" }: { lat: number; lon: number; utcOffsetSeconds: number; className?: string }) {
  const m = useMoon(lat, lon, utcOffsetSeconds);
  const [imgOk, setImgOk] = useState(true);
  const now = Date.now();
  const local = moonPhase(now); // name and waxing/waning
  const lit = m?.nasa?.illumination ?? local.illumination;
  const age = m?.nasa?.age ?? local.age;
  const img = moonImage(m, lat);
  useEffect(() => setImgOk(true), [img]);

  const next = m?.phases?.[0];
  const nextFull = m?.phases?.find((p) => p.phase === "Full Moon");
  const events = m?.phases
    ? [next, nextFull && nextFull !== next ? nextFull : undefined].filter((e): e is NonNullable<typeof e> => !!e)
    : [{ phase: local.nextNew < local.nextFull ? "New Moon" : "Full Moon", time: Math.min(local.nextNew, local.nextFull) }];
  const when = (t: number) => `${fmtDate(t, utcOffsetSeconds)} ${fmtTime(t, utcOffsetSeconds)}`;
  const t = m?.today;
  const dist = m?.nasa?.distanceKm;
  const superMoon = dist !== undefined && dist < 361_000 && lit > 0.97;

  return (
    <div className={`flex items-center gap-3.5 ${className}`}>
      <div className="relative shrink-0" style={{ width: SIZE, height: SIZE }}>
        {img && imgOk ? (
          // NASA's frame has the Moon on black; "screen" lets the panel show through the black.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={img}
            alt={`The Moon now, ${litLabel(lit)} lit, from NASA's Scientific Visualization Studio`}
            width={SIZE}
            height={SIZE}
            onError={() => setImgOk(false)}
            className="h-full w-full scale-[1.12] mix-blend-screen"
          />
        ) : (
          <MoonIcon lat={lat} size={SIZE - 10} t={now} className="m-[5px]" />
        )}
      </div>
      <div className="min-w-0 font-mono text-[11px] leading-[1.55] tracking-[0.04em] text-ink/75">
        <div className="text-[12px] text-ink">
          <span className="uppercase tracking-[0.14em]">{local.name}</span> <span className="text-[14px] tabular-nums">{litLabel(lit)}</span>
          {superMoon && <span className="ml-2 text-accent">SUPERMOON</span>}
        </div>
        <div className="tabular-nums">
          {age.toFixed(1)} days old{dist !== undefined && ` · ${Math.round(dist).toLocaleString("en-US")} km away`}
        </div>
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
