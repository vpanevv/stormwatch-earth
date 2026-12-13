import type { AuroraData, KpPoint, LatLon, Place, WeatherBundle } from "@/types/weather";
import { DEG, bearingDeg, haversineKm } from "./geo";
import { subsolarPoint } from "./sun";
import { moonPhase } from "./moon";

/**
 * The northern lights, from NOAA SWPC's data (/api/aurora): where the aurora is now (the OVATION grid), how strong the
 * geomagnetic activity is (Kp), and for a place, whether it can be seen tonight (Kp forecast against the place's
 * geomagnetic latitude, the dark hours, the cloud forecast and the Moon).
 */

export type AuroraLive = Extract<AuroraData, { available: true }>;

const HOUR = 3_600_000;

// ── the grid ────────────────────────────────────────────────────────────────

let decoded: { key: string; bytes: Uint8Array } | null = null;

/** OVATION's northern grid as bytes (row = latitude 0…90°N, column = longitude 0…359°E, value = % chance). */
export function auroraGrid(a: AuroraLive): Uint8Array {
  const key = `${a.observed}:${a.fetchedAt}`;
  if (decoded?.key === key) return decoded.bytes;
  const bin = atob(a.grid.data);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  decoded = { key, bytes };
  return bytes;
}

/** The chance of aurora overhead at a point, in percent (bilinear on the 1° grid). */
export function chanceAt(a: AuroraLive, lat: number, lon: number): number {
  if (lat <= 0) return 0;
  const g = auroraGrid(a), w = a.grid.width, h = a.grid.height;
  const y = Math.min(h - 1.001, lat), x = (((lon % 360) + 360) % 360);
  const y0 = Math.floor(y), x0 = Math.floor(x) % w, x1 = (x0 + 1) % w;
  const fy = y - y0, fx = x - Math.floor(x);
  const v = (r: number, c: number) => g[r * w + c];
  const top = v(y0, x0) * (1 - fx) + v(y0, x1) * fx;
  const bot = v(y0 + 1, x0) * (1 - fx) + v(y0 + 1, x1) * fx;
  return top * (1 - fy) + bot * fy;
}

/** The strongest aurora within `radiusKm` of a point: its chance, where, and how far. */
export function nearbyAurora(a: AuroraLive, p: LatLon, radiusKm: number) {
  const g = auroraGrid(a), w = a.grid.width;
  let best = { chance: 0, lat: p.lat, lon: p.lon, km: 0 };
  const dLat = radiusKm / 111;
  for (let lat = Math.max(1, Math.floor(p.lat - dLat)); lat <= Math.min(90, Math.ceil(p.lat + dLat)); lat++) {
    const dLon = Math.min(180, radiusKm / (111 * Math.max(0.05, Math.cos(lat * DEG))));
    for (let lon = Math.floor(p.lon - dLon); lon <= Math.ceil(p.lon + dLon); lon++) {
      const v = g[lat * w + (((lon % 360) + 360) % 360)];
      if (v <= best.chance) continue;
      const km = haversineKm(p, { lat, lon });
      if (km <= radiusKm) best = { chance: v, lat, lon: ((lon + 540) % 360) - 180, km };
    }
  }
  return best;
}

/** The highest chance anywhere on the night side right now. */
export function peakChance(a: AuroraLive, now = Date.now()) {
  const g = auroraGrid(a), w = a.grid.width;
  let best = { chance: 0, lat: 70, lon: 0 };
  for (let lat = 40; lat <= 90; lat++)
    for (let c = 0; c < w; c++) {
      const v = g[lat * w + c];
      if (v <= best.chance) continue;
      const lon = c > 180 ? c - 360 : c;
      if (sunAltitude(lat, lon, now) < -6) best = { chance: v, lat, lon };
    }
  return best;
}

// ── geomagnetism ────────────────────────────────────────────────────────────

const DIR8 = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"];

/** The geomagnetic (dipole) north pole, IGRF-14 for 2025. */
const POLE = { lat: 80.8, lon: -72.6 };

/**
 * Geomagnetic latitude in degrees, as NOAA's Kp tables use it (corrected geomagnetic): the dipole latitude plus a
 * smooth correction by longitude, fitted to AACGM at aurora latitudes (within ~0.6°). The plain dipole is ~4° too
 * generous over the North Atlantic and Britain and ~3° too strict over Siberia.
 */
export function geomagLat(lat: number, lon: number) {
  const s = Math.sin(lat * DEG) * Math.sin(POLE.lat * DEG) + Math.cos(lat * DEG) * Math.cos(POLE.lat * DEG) * Math.cos((lon - POLE.lon) * DEG);
  const dipole = Math.asin(Math.max(-1, Math.min(1, s))) / DEG;
  const r = lon * DEG;
  const fix = 0.16 - 0.92 * Math.cos(r) + 0.92 * Math.sin(r) - 2.1 * Math.cos(2 * r) + 0.53 * Math.sin(2 * r) - 1.11 * Math.cos(3 * r) + 0.38 * Math.sin(3 * r);
  // The correction is for the aurora belt; it fades out toward the equator and the pole.
  const w = Math.max(0, Math.min(1, (Math.abs(lat) - 25) / 15)) * Math.max(0, Math.min(1, (88 - Math.abs(lat)) / 8));
  return dipole + Math.sign(lat || 1) * fix * w;
}

/**
 * The oval's equatorward edge (geomagnetic latitude where the aurora is overhead) for a Kp: NOAA's visibility chart,
 * 66.5° at Kp 0 to 48.1° at Kp 9. It can be seen low on the horizon about HORIZON_DEG further toward the equator
 * (calibrated so that Scotland needs about Kp 5 and London about Kp 7, as NOAA's viewline shows).
 */
export const ovalEdge = (kp: number) => 66.5 - 2.04 * kp;
const HORIZON_DEG = 3;
/** The Kp the aurora needs to be overhead at a place, and to be seen low on the horizon. Above 9: practically never. */
export function kpNeeded(mlat: number) {
  return { overhead: (66.5 - mlat) / 2.04, horizon: (66.5 - HORIZON_DEG - mlat) / 2.04 };
}

/** NOAA's words for a Kp, and the G-scale storm level from Kp 5. */
export function kpLevel(kp: number): { word: string; g: string | null; tone: "quiet" | "active" | "storm" } {
  if (kp >= 5) {
    const g = `G${Math.min(5, Math.floor(kp) - 4)}`;
    return { word: ["Minor storm", "Moderate storm", "Strong storm", "Severe storm", "Extreme storm"][Number(g[1]) - 1], g, tone: "storm" };
  }
  if (kp >= 4) return { word: "Active", g: null, tone: "active" };
  if (kp >= 3) return { word: "Unsettled", g: null, tone: "active" };
  return { word: "Quiet", g: null, tone: "quiet" };
}

/** The Kp forecast from now on, and the highest value over the next `hours`. */
export function upcomingKp(a: AuroraLive, hours = 12, now = Date.now()) {
  const slots = a.kp.filter((p) => p.time + 3 * HOUR > now);
  const within = slots.filter((p) => p.time < now + hours * HOUR);
  return { slots, max: Math.max(a.kpNow, ...within.map((p) => p.kp)) };
}

/** The Kp slots that overlap [from, to], and their maximum. */
function kpDuring(kp: KpPoint[], from: number, to: number, fallback: number) {
  const inside = kp.filter((p) => p.time < to && p.time + 3 * HOUR > from);
  return inside.length ? Math.max(...inside.map((p) => p.kp)) : fallback;
}

// ── where it can be seen tonight ─────────────────────────────────────────────

/** Reference cities for "visible as far south as …", per side of the Atlantic. */
const REACH: { name: string; lat: number; lon: number; side: "eu" | "na" }[] = [
  { name: "Tromsø", lat: 69.65, lon: 18.96, side: "eu" },
  { name: "Rovaniemi", lat: 66.5, lon: 25.73, side: "eu" },
  { name: "Reykjavík", lat: 64.15, lon: -21.94, side: "eu" },
  { name: "Trondheim", lat: 63.43, lon: 10.4, side: "eu" },
  { name: "Helsinki", lat: 60.17, lon: 24.94, side: "eu" },
  { name: "Oslo", lat: 59.91, lon: 10.75, side: "eu" },
  { name: "Stockholm", lat: 59.33, lon: 18.07, side: "eu" },
  { name: "Edinburgh", lat: 55.95, lon: -3.19, side: "eu" },
  { name: "Copenhagen", lat: 55.68, lon: 12.57, side: "eu" },
  { name: "Dublin", lat: 53.35, lon: -6.26, side: "eu" },
  { name: "Berlin", lat: 52.52, lon: 13.4, side: "eu" },
  { name: "London", lat: 51.51, lon: -0.13, side: "eu" },
  { name: "Paris", lat: 48.86, lon: 2.35, side: "eu" },
  { name: "Munich", lat: 48.14, lon: 11.58, side: "eu" },
  { name: "Rome", lat: 41.9, lon: 12.5, side: "eu" },
  { name: "Fairbanks", lat: 64.84, lon: -147.72, side: "na" },
  { name: "Yellowknife", lat: 62.45, lon: -114.37, side: "na" },
  { name: "Anchorage", lat: 61.22, lon: -149.9, side: "na" },
  { name: "Winnipeg", lat: 49.9, lon: -97.14, side: "na" },
  { name: "Minneapolis", lat: 44.98, lon: -93.27, side: "na" },
  { name: "Seattle", lat: 47.61, lon: -122.33, side: "na" },
  { name: "Toronto", lat: 43.65, lon: -79.38, side: "na" },
  { name: "Chicago", lat: 41.88, lon: -87.63, side: "na" },
  { name: "New York", lat: 40.71, lon: -74.01, side: "na" },
  { name: "Denver", lat: 39.74, lon: -104.99, side: "na" },
  { name: "Dallas", lat: 32.78, lon: -96.8, side: "na" },
];

/** The southernmost reference cities (one in Europe, one in North America) that could see it for a Kp. */
export function reachFor(kp: number) {
  const edge = ovalEdge(kp) - HORIZON_DEG;
  const pick = (side: "eu" | "na") =>
    REACH.filter((c) => c.side === side && geomagLat(c.lat, c.lon) >= edge).sort((a, b) => geomagLat(a.lat, a.lon) - geomagLat(b.lat, b.lon))[0]?.name ?? null;
  return { eu: pick("eu"), na: pick("na"), edgeMlat: edge };
}

/** Classic aurora towns: the Aurora chip flies to whichever of them is dark and has the strongest aurora now. */
export const AURORA_SPOTS: Place[] = [
  { id: "a-tromso", name: "Tromsø", context: "Troms, Norway", kind: "city", lat: 69.6492, lon: 18.9553 },
  { id: "a-abisko", name: "Abisko", context: "Lapland, Sweden", kind: "place", lat: 68.3495, lon: 18.8312 },
  { id: "a-rovaniemi", name: "Rovaniemi", context: "Lapland, Finland", kind: "city", lat: 66.5039, lon: 25.7294 },
  { id: "a-reykjavik", name: "Reykjavík", context: "Iceland", kind: "city", lat: 64.1466, lon: -21.9426 },
  { id: "a-murmansk", name: "Murmansk", context: "Murmansk Oblast, Russia", kind: "city", lat: 68.9585, lon: 33.0827 },
  { id: "a-fairbanks", name: "Fairbanks", context: "Alaska, United States", kind: "city", lat: 64.8378, lon: -147.7164 },
  { id: "a-yellowknife", name: "Yellowknife", context: "Northwest Territories, Canada", kind: "city", lat: 62.454, lon: -114.3718 },
  { id: "a-whitehorse", name: "Whitehorse", context: "Yukon, Canada", kind: "city", lat: 60.7212, lon: -135.0568 },
  { id: "a-churchill", name: "Churchill", context: "Manitoba, Canada", kind: "city", lat: 58.7684, lon: -94.165 },
  { id: "a-nuuk", name: "Nuuk", context: "Greenland", kind: "city", lat: 64.1814, lon: -51.6941 },
  { id: "a-iqaluit", name: "Iqaluit", context: "Nunavut, Canada", kind: "city", lat: 63.7467, lon: -68.517 },
  { id: "a-norilsk", name: "Norilsk", context: "Krasnoyarsk Krai, Russia", kind: "city", lat: 69.3558, lon: 88.1893 },
];

/** The best aurora town to watch from right now: dark, with the strongest aurora within 400 km. */
export function bestSpot(a: AuroraLive | null, now = Date.now()): Place {
  const rank = AURORA_SPOTS.map((p) => ({
    p,
    dark: sunAltitude(p.lat, p.lon, now) < -9,
    chance: a ? nearbyAurora(a, p, 400).chance : 0,
  })).sort((x, y) => Number(y.dark) - Number(x.dark) || y.chance - x.chance);
  return rank[0].p;
}

// ── darkness ────────────────────────────────────────────────────────────────

/** The Sun's altitude in degrees at a place and time. */
export function sunAltitude(lat: number, lon: number, t: number) {
  const s = subsolarPoint(t);
  const cosZ = Math.sin(lat * DEG) * Math.sin(s.lat * DEG) + Math.cos(lat * DEG) * Math.cos(s.lat * DEG) * Math.cos((lon - s.lon) * DEG);
  return 90 - Math.acos(Math.max(-1, Math.min(1, cosZ))) / DEG;
}

/** Dark enough for the aurora: the Sun 12° below the horizon (nautical dusk). */
const DARK_ALT = -12;
const STEP = 10 * 60_000;

/**
 * Tonight's dark hours at a place: the current window if it's dark now, else the next one within 24 h.
 * `polar` says when there's no such window ("day": the sky never gets dark enough) or it never ends ("night").
 */
export function darkWindow(lat: number, lon: number, now = Date.now()): { start: number; end: number; polar: "night" | null } | { polar: "day" } {
  const dark = (t: number) => sunAltitude(lat, lon, t) < DARK_ALT;
  let start = now;
  if (dark(now)) {
    while (start > now - 18 * HOUR && dark(start - STEP)) start -= STEP;
  } else {
    while (start < now + 24 * HOUR && !dark(start)) start += STEP;
    if (start >= now + 24 * HOUR) return { polar: "day" };
  }
  let end = start;
  while (end < start + 24 * HOUR && dark(end + STEP)) end += STEP;
  if (end >= start + 24 * HOUR) return { start: now, end: now + 24 * HOUR, polar: "night" };
  return { start, end: end + STEP, polar: null };
}

// ── can I see it? ───────────────────────────────────────────────────────────

export type AuroraLevel = "now" | "great" | "good" | "possible" | "low" | "none";

export type AuroraOutlook = {
  /** 0–100: how likely it is to be seen tonight, all things considered. */
  score: number;
  level: AuroraLevel;
  title: string;
  detail: string;
  /** OVATION's chance overhead right now, and the strongest within ~650 km (seen low on the horizon). */
  nowChance: number;
  nearChance: number;
  kpTonight: number;
  need: { overhead: number; horizon: number };
  mlat: number;
  /** Where in the sky: overhead, low on the horizon, or not at all. */
  where: "overhead" | "horizon" | "none";
  /** Which way to face, in words ("north-west"): toward the magnetic pole. */
  look: string;
  dark: { start: number; end: number } | null;
  polar: "day" | "night" | null;
  /** The best hour to look (clearest, nearest magnetic midnight), when there are dark hours. */
  best: number | null;
  /** Mean cloud cover over the dark hours, when the forecast covers them. */
  cloud: number | null;
  /** The Moon's lit fraction tonight. */
  moon: number;
};

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

export function auroraOutlook(place: LatLon, a: AuroraLive, w: WeatherBundle | null, now = Date.now()): AuroraOutlook {
  const mlat = geomagLat(place.lat, place.lon);
  const need = kpNeeded(mlat);
  const look = DIR8[Math.round(bearingDeg(place, POLE) / 45) % 8];
  const win = darkWindow(place.lat, place.lon, now);
  const dark = "start" in win ? { start: win.start, end: win.end } : null;
  const polar = win.polar;
  const moon = moonPhase(dark ? (dark.start + dark.end) / 2 : now).illumination;
  const nowChance = Math.round(chanceAt(a, place.lat, place.lon));
  const near = place.lat > 0 ? nearbyAurora(a, place, 650) : { chance: 0, km: 0 };
  const darkNow = !!dark && dark.start <= now;

  // Activity tonight: the forecast Kp over the dark hours against what this latitude needs …
  const kpTonight = dark ? kpDuring(a.kp, dark.start, dark.end, a.kpNow) : a.kpNow;
  let act = 0;
  if (kpTonight >= need.overhead) act = 0.75 + 0.25 * clamp01((kpTonight - need.overhead) / 2);
  else if (kpTonight >= need.horizon) act = 0.35 + 0.4 * clamp01((kpTonight - need.horizon) / (need.overhead - need.horizon));
  else if (kpTonight >= need.horizon - 1.5) act = 0.15 * (1 + (kpTonight - need.horizon) / 1.5);
  // … and, while it's dark, what OVATION sees right now.
  if (darkNow) act = Math.max(act, clamp01(nowChance / 45), clamp01(near.chance / 45) * 0.6);
  const where: AuroraOutlook["where"] =
    (darkNow && nowChance >= 15) || kpTonight >= need.overhead ? "overhead" : (darkNow && near.chance >= 15) || kpTonight >= need.horizon ? "horizon" : "none";

  // Cloud over the dark hours, and the best hour: clearest, closest to magnetic midnight (~23:30 local solar time).
  let cloud: number | null = null;
  let best: number | null = null;
  if (dark && w) {
    const hours = w.hourly.filter((h) => h.time >= dark.start - HOUR / 2 && h.time <= Math.min(dark.end, dark.start + 16 * HOUR) && h.time >= now - HOUR);
    if (hours.length) {
      cloud = hours.reduce((s, h) => s + h.cloudCover, 0) / hours.length;
      const solar = (t: number) => ((((t / HOUR + place.lon / 15) % 24) + 24) % 24);
      const fromMidnight = (t: number) => Math.min(Math.abs(solar(t) - 23.5), 24 - Math.abs(solar(t) - 23.5));
      best = [...hours].sort((x, y) => x.cloudCover - y.cloudCover + (fromMidnight(x.time) - fromMidnight(y.time)) * 6)[0].time;
    }
  }
  if (best === null && dark) {
    // No cloud forecast: the dark hour nearest magnetic midnight.
    let t = Math.max(dark.start, now), bestT = t, bestD = 99;
    for (; t <= Math.min(dark.end, dark.start + 16 * HOUR); t += HOUR) {
      const s = ((((t / HOUR + place.lon / 15) % 24) + 24) % 24);
      const d = Math.min(Math.abs(s - 23.5), 24 - Math.abs(s - 23.5));
      if (d < bestD) (bestD = d), (bestT = t);
    }
    best = bestT;
  }

  const clear = cloud === null ? 0.75 : 1 - 0.95 * clamp01((cloud - 15) / 80);
  const moonDim = 1 - 0.3 * moon;
  const score = dark ? Math.round(100 * act * clear * moonDim) : 0;

  let level: AuroraLevel;
  let title: string;
  let detail: string;
  const kpWord = (k: number) => `Kp ${k.toFixed(k % 1 ? 1 : 0)}`;
  if (!dark) {
    level = "none";
    title = "Too bright for the aurora";
    detail = "The sun doesn’t set far enough here tonight for the sky to get dark.";
  } else if (need.horizon > 9.5) {
    level = "none";
    title = place.lat < 0 ? "Northern lights only" : "Too far south";
    detail = place.lat < 0 ? "StormWatch follows the northern lights; this place is in the southern hemisphere." : "The aurora is almost never seen this far from the magnetic pole, even in great storms.";
  } else if (darkNow && nowChance >= 15 && clear > 0.45) {
    level = "now";
    title = "Visible now";
    detail = `NOAA puts a ${nowChance}% chance of aurora overhead right now. Get away from city lights and look ${look}.`;
  } else if (act < 0.05) {
    level = "none";
    title = "Very unlikely tonight";
    detail = `It would take ${kpWord(Math.ceil(need.horizon))} to reach this far; NOAA expects up to ${kpWord(kpTonight)}.`;
  } else if (act >= 0.35 && cloud !== null && cloud >= 80) {
    level = "low";
    title = "Lights likely, but cloudy";
    detail = `${kpWord(kpTonight)} is enough to see the aurora here, but the forecast has ${Math.round(cloud)}% cloud over the dark hours.`;
  } else {
    level = score >= 60 ? "great" : score >= 35 ? "good" : score >= 15 ? "possible" : "low";
    title = { great: "Great chance tonight", good: "Good chance tonight", possible: "Possible tonight", low: "Low chance tonight" }[level];
    const sky = cloud === null ? "" : ` ${cloud < 30 ? "Mostly clear skies." : cloud < 70 ? "Partly cloudy." : "Mostly cloudy."}`;
    detail =
      where === "overhead"
        ? `${kpWord(kpTonight)} forecast, enough for the aurora overhead. Look ${look} and up.${sky}`
        : where === "horizon"
          ? `${kpWord(kpTonight)} forecast, enough to see it low in the ${look} sky.${sky}`
          : `${kpWord(kpTonight)} forecast; it takes ${kpWord(Math.ceil(need.horizon))} to reach this far.${sky}`;
  }

  return { score, level, title, detail, nowChance, nearChance: near.chance, kpTonight, need, mlat, where, look, dark, polar: polar === "day" ? "day" : polar, best, cloud, moon };
}

/** Aurora green for each level (UI accents). */
export const AURORA_GREEN = "#5cf2a6";
export const levelColor = (l: AuroraLevel) => (l === "now" || l === "great" || l === "good" ? AURORA_GREEN : l === "possible" ? "#a7e8c6" : "#7c8794");
/** Worth a share card / headline: at least "possible". */
export const notable = (o: AuroraOutlook | null) => !!o && ["now", "great", "good", "possible"].includes(o.level);
