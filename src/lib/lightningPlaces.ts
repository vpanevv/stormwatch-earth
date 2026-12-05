import "server-only";
import data from "@/data/lightning-places.json";
import { haversineKm } from "@/lib/geo";

/**
 * The cities and countries with their own lightning page (/lightning/…), from src/data/lightning-places.json
 * (scripts/build-lightning-places.mjs): NASA's LIS/OTD satellite record (1995–2014) averaged over 100 km around each
 * city, the same numbers the app shows as "typical" for a place.
 */

export type LightningPlace = {
  name: string;
  region: string;
  cc: string;
  country: string;
  lat: number;
  lon: number;
  score: number;
  /** Mean flash rate per month, flashes/km²/day, January first. */
  monthly: number[];
  perKm2Year: number;
  slug: string;
  /** 1 = the most lightning of all the places with a page. */
  rank: number;
};

export type LightningCountry = { name: string; cc: string; slug: string; places: LightningPlace[] };

export const PLACES = data.places as LightningPlace[];
export const RADIUS_KM = data.radiusKm;
export const WORLD_PER_KM2_YEAR = data.worldPerKm2Year;
export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAYS = [31, 28.25, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const CIRCLE_KM2 = Math.PI * RADIUS_KM * RADIUS_KM;

export const slugify = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[’'`]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

const bySlug = new Map(PLACES.map((p) => [p.slug, p]));
export const placeBySlug = (slug: string) => bySlug.get(slug);

/** Every country with a place, places stormiest first. */
export const COUNTRIES: LightningCountry[] = (() => {
  const m = new Map<string, LightningCountry>();
  for (const p of PLACES) {
    const c = m.get(p.cc) ?? { name: p.country, cc: p.cc, slug: slugify(p.country), places: [] };
    c.places.push(p);
    m.set(p.cc, c);
  }
  for (const c of m.values()) c.places.sort((a, b) => b.perKm2Year - a.perKm2Year);
  return [...m.values()].sort((a, b) => a.name.localeCompare(b.name, "en"));
})();
/** A country gets its own page only with two or more places; otherwise its one city's page stands for it. */
export const COUNTRY_PAGES = COUNTRIES.filter((c) => c.places.length >= 2);
export const countryBySlug = (slug: string) => COUNTRY_PAGES.find((c) => c.slug === slug);
export const countryOf = (p: LightningPlace) => COUNTRIES.find((c) => c.cc === p.cc)!;
/** Where a country's name links: its page, or its only city's. */
export const countryHref = (c: LightningCountry) => (c.places.length >= 2 ? `/lightning/country/${c.slug}` : `/lightning/${c.places[0].slug}`);

/** Flashes per km² in each month (the rate times the month's days). */
export const perKm2Month = (p: LightningPlace) => p.monthly.map((r, i) => r * DAYS[i]);
/** Typical flashes within 100 km in 5 minutes, at a given monthly rate (flashes/km²/day): comparable to the live count. */
export const per5min = (rate: number) => rate * CIRCLE_KM2 * (5 / 1440);

export function peakMonth(p: LightningPlace) {
  let best = 0;
  p.monthly.forEach((r, i) => r > p.monthly[best] && (best = i));
  return best;
}

/** The months around the peak with at least half its lightning, e.g. "May to September"; null when there's hardly any. */
export function season(p: LightningPlace): { from: number; to: number; months: number; text: string } | null {
  const pk = peakMonth(p);
  const max = p.monthly[pk];
  if (max * 30 < 0.05) return null; // < 0.05 flashes/km² in the busiest month: no real season
  const on = p.monthly.map((r) => r >= max * 0.5);
  if (on.every(Boolean)) return { from: 0, to: 11, months: 12, text: "all year round" };
  let from = pk, to = pk;
  while (on[(from + 11) % 12] && (from + 11) % 12 !== pk) from = (from + 11) % 12;
  while (on[(to + 1) % 12] && (to + 1) % 12 !== pk) to = (to + 1) % 12;
  const months = ((to - from + 12) % 12) + 1;
  return { from, to, months, text: months === 1 ? `in ${MONTHS[pk]}` : `from ${MONTHS[from]} to ${MONTHS[to]}` };
}

export function quietestMonth(p: LightningPlace) {
  let best = 0;
  p.monthly.forEach((r, i) => r < p.monthly[best] && (best = i));
  return best;
}

/** How much lightning a place gets, in words. */
export function level(perKm2Year: number): { word: string; sentence: string } {
  if (perKm2Year >= 25) return { word: "extreme", sentence: "one of the most lightning-struck places on Earth" };
  if (perKm2Year >= 10) return { word: "very high", sentence: "a place with very frequent thunderstorms" };
  if (perKm2Year >= 4) return { word: "high", sentence: "a place with frequent thunderstorms" };
  if (perKm2Year >= 1) return { word: "moderate", sentence: "a place with regular thunderstorms in season" };
  if (perKm2Year >= 0.2) return { word: "low", sentence: "a place where thunderstorms are uncommon" };
  return { word: "very low", sentence: "a place where lightning is rare" };
}

export const timesWorld = (perKm2Year: number) => perKm2Year / WORLD_PER_KM2_YEAR;

export function nearby(p: LightningPlace, n = 6) {
  return PLACES.filter((q) => q !== p)
    .map((q) => ({ place: q, km: haversineKm(p, q) }))
    .sort((a, b) => a.km - b.km)
    .slice(0, n);
}

/** The live app opened on this place (the same link the app's Share makes). */
export function liveHref(p: LightningPlace) {
  const q = new URLSearchParams({ q: `${p.lat.toFixed(4)},${p.lon.toFixed(4)}`, n: p.name, c: placeContext(p) });
  return `/?${q}`;
}
/** "Region, Country", leaving out a region named after the city itself ("Sofia-Capital", "Mexico City"). */
export const regionLabel = (p: LightningPlace) =>
  p.region && !p.region.toLowerCase().includes(p.name.toLowerCase()) && p.region !== p.country ? p.region : "";
export const placeContext = (p: LightningPlace) => (regionLabel(p) ? `${regionLabel(p)}, ${p.country}` : p.country);

export const fmt = (x: number, digits = 1) =>
  x >= 100 ? Math.round(x).toLocaleString("en-US") : x >= 10 ? x.toFixed(digits === 0 ? 0 : 1).replace(/\.0$/, "") : x >= 1 ? x.toFixed(1) : x >= 0.1 ? x.toFixed(2) : x.toFixed(3);
