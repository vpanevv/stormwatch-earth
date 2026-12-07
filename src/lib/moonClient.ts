import type { MoonInfo } from "@/types/weather";

/**
 * The Moon for a place from /api/moon (NASA + USNO), shared by the forecast panel and the share card and kept for
 * the hour NASA's picture shows. Resolves to null when the server can't reach either source: callers then fall back
 * to lib/moon.ts, worked out in the browser.
 */
const cache = new Map<string, Promise<MoonInfo | null>>();

export function fetchMoon(lat: number, lon: number, utcOffsetSeconds: number): Promise<MoonInfo | null> {
  const hour = Math.floor(Date.now() / 3_600_000);
  const key = `${lat.toFixed(2)},${lon.toFixed(2)},${utcOffsetSeconds},${hour}`;
  let p = cache.get(key);
  if (!p) {
    const q = new URLSearchParams({ lat: lat.toFixed(2), lon: lon.toFixed(2), tz: String(utcOffsetSeconds) });
    p = fetch(`/api/moon?${q}`)
      .then((r) => (r.ok ? (r.json() as Promise<MoonInfo>) : null))
      .catch(() => null);
    p.then((v) => v === null && cache.delete(key));
    cache.set(key, p);
    if (cache.size > 40) cache.delete(cache.keys().next().value as string);
  }
  return p;
}

/** NASA's picture for the place's hemisphere: the Moon is upside down from south of the equator. */
export const moonImage = (m: MoonInfo | null | undefined, lat: number) => (m?.nasa ? (lat < 0 ? m.nasa.imageSouthUp ?? m.nasa.image : m.nasa.image) : null);

/** "New moon", "Full moon"… from USNO's "New Moon". */
export const phaseLabel = (p: string) => p.charAt(0) + p.slice(1).toLowerCase();
