import "server-only";
import { fetchJson } from "./http";
import type { MoonInfo, MoonPhaseEvent } from "@/types/weather";

/**
 * The Moon for a place, from two public sources, no keys:
 *   - NASA SVS Dial-A-Moon (svs.gsfc.nasa.gov/help/#apis-dialamoon): for each hour of the year, NASA's rendering
 *     of the Moon exactly as it looks from Earth (phase, libration, tilt), drawn from LRO maps, with its lit
 *     fraction, age, distance and apparent size. A "south up" frame shows it as seen from the southern hemisphere.
 *   - US Naval Observatory, Astronomical Applications API (aa.usno.navy.mil/data/api): moonrise, moonset and the
 *     Moon's highest point for the place and its local date, and the times of the next new, quarter and full moons.
 * Either can fail on its own; the answer says what it has.
 */

type DialAMoon = {
  image?: { url: string };
  su_image?: { url: string };
  time: string;
  phase: number;
  age: number;
  diameter: number;
  distance: number;
  posangle: number;
  j2000_ra: number;
  j2000_dec: number;
};
type UsnoOneDay = {
  properties: { data: { curphase?: string; moondata?: { phen: string; time: string }[] } };
};
type UsnoPhases = { phasedata: { year: number; month: number; day: number; phase: string; time: string }[] };

const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;

/** NASA's frames, the only images the image route will fetch. */
export const NASA_FRAME = /^https?:\/\/svs\.gsfc\.nasa\.gov\/vis\/a\d{6}\/a\d{6}\/a\d{6}\/frames\/730x730_1x1_30p\/moon\.\d{1,5}\.jpg$/;

async function nasa(hour: Date) {
  const t = `${ymd(hour)}T${pad(hour.getUTCHours())}:00`;
  // A frame never changes: cache it a day (Next's data cache), the CDN does the rest.
  return fetchJson<DialAMoon>(`https://svs.gsfc.nasa.gov/api/dialamoon/${t}`, { revalidate: 86_400, timeoutMs: 6000 });
}

async function usnoDay(lat: number, lon: number, localDate: string, tzHours: number) {
  const q = new URLSearchParams({ date: localDate, coords: `${lat.toFixed(4)},${lon.toFixed(4)}`, tz: String(tzHours), dst: "false" });
  return fetchJson<UsnoOneDay>(`https://aa.usno.navy.mil/api/rstt/oneday?${q}`, { revalidate: 86_400, timeoutMs: 6000 });
}

async function usnoPhases(utcDate: string) {
  return fetchJson<UsnoPhases>(`https://aa.usno.navy.mil/api/moon/phases/date?date=${utcDate}&nump=5`, { revalidate: 86_400, timeoutMs: 6000 });
}

const imageUrl = (u: string | undefined) => {
  if (!u) return null;
  const https = u.replace(/^http:/, "https:");
  return NASA_FRAME.test(https) ? `/api/moon/image?u=${encodeURIComponent(https)}` : null;
};

export async function moonInfo(lat: number, lon: number, utcOffsetSeconds: number, now = Date.now()): Promise<MoonInfo> {
  const hour = new Date(Math.round(now / 3_600_000) * 3_600_000);
  const local = new Date(now + utcOffsetSeconds * 1000);
  const localDate = ymd(local);
  // USNO takes whole and half hours of offset (and quarter hours: Nepal, Chatham); round to the quarter.
  const tzHours = Math.round((utcOffsetSeconds / 3600) * 4) / 4;
  const [n, day, ph] = await Promise.allSettled([nasa(hour), usnoDay(lat, lon, localDate, tzHours), usnoPhases(ymd(new Date(now - 86_400_000)))]);

  const out: MoonInfo = { lat, lon, localDate, sources: [], fetchedAt: now };
  if (n.status === "fulfilled") {
    const v = n.value;
    out.nasa = {
      time: Date.parse(`${v.time}Z`),
      illumination: v.phase / 100,
      age: v.age,
      distanceKm: v.distance,
      diameterArcsec: v.diameter,
      posAngle: v.posangle,
      ra: v.j2000_ra,
      dec: v.j2000_dec,
      image: imageUrl(v.image?.url),
      imageSouthUp: imageUrl(v.su_image?.url),
    };
    out.sources.push("NASA SVS Dial-A-Moon");
  } else console.warn("[moon] NASA failed:", n.reason instanceof Error ? n.reason.message : n.reason);

  if (day.status === "fulfilled") {
    const d = day.value.properties.data;
    const at = (phen: string) => d.moondata?.find((m) => m.phen === phen)?.time ?? null;
    out.today = { rise: at("Rise"), set: at("Set"), transit: at("Upper Transit"), phase: d.curphase ?? null };
    out.sources.push("US Naval Observatory");
  } else console.warn("[moon] USNO day failed:", day.reason instanceof Error ? day.reason.message : day.reason);

  if (ph.status === "fulfilled") {
    const events: MoonPhaseEvent[] = ph.value.phasedata.map((p) => {
      const [hh, mm] = p.time.split(":").map(Number);
      return { phase: p.phase as MoonPhaseEvent["phase"], time: Date.UTC(p.year, p.month - 1, p.day, hh, mm) };
    });
    out.phases = events.filter((e) => e.time > now);
    if (!out.sources.includes("US Naval Observatory")) out.sources.push("US Naval Observatory");
  } else console.warn("[moon] USNO phases failed:", ph.reason instanceof Error ? ph.reason.message : ph.reason);

  return out;
}
