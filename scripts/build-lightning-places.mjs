#!/usr/bin/env node
/**
 * Builds src/data/lightning-places.json: NASA's typical lightning for the cities that get their own page
 * (/lightning/[city], /lightning/country/[country]), so those pages are plain static HTML that search engines can read.
 *
 *   node scripts/build-lightning-places.mjs
 *
 * Cities: the town tiles in public/places/ (GeoNames, with a size score), taking the world's biggest cities, the
 * biggest few in every country and the offline gazetteer's places. Numbers: the LIS/OTD climatology maps in
 * public/lightning/lisotd-v2.3/, averaged over the same 100 km circle the app uses (src/lib/lightning/climatology.ts),
 * so a city's page and the app agree.
 */
import { readFile, readdir, writeFile, mkdir } from "node:fs/promises";
import sharp from "sharp";

const W = 720, H = 360, R0 = 0.0005, RMAX = 0.6, K = Math.log(1 + RMAX / R0);
const decode = (q) => R0 * (Math.exp((q / 255) * K) - 1);
const RADIUS_KM = 100;
const TILES = "public/places/202611121945/t";
const CLIMO = "public/lightning/lisotd-v2.3";

/** Selection: score is GeoNames' size score (Sofia 121, Shanghai 148). */
const WORLD_MIN_SCORE = 124;
const COUNTRY_TOP = 3;
const COUNTRY_MIN_SCORE = 105;
/** A country's biggest place gets a page only if it is a real town (drops research stations and 50-person islands). */
const TOWN_MIN_SCORE = 60;

const regionNames = new Intl.DisplayNames(["en"], { type: "region" });
/** The names people search for, where Intl's differ ("Congo - Kinshasa", "Myanmar (Burma)"). */
const COUNTRY_NAMES = { CD: "DR Congo", CG: "Republic of the Congo", HK: "Hong Kong", MO: "Macau", MM: "Myanmar", US: "United States" };
const countryName = (cc) =>
  COUNTRY_NAMES[cc] ?? (regionNames.of(cc) || cc).replace(/ & /g, " and ").replace(/^St\. /, "Saint ").replace(/ \(.*\)$/, "");
const slugify = (s) =>
  s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[’'`]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
const round = (x, d = 4) => (x === 0 ? 0 : +x.toPrecision(d));

function haversineKm(a, b) {
  const r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

async function loadGrid(name) {
  const { data, info } = await sharp(`${CLIMO}/${name}.png`).raw().toBuffer({ resolveWithObject: true });
  if (info.width !== W || info.height !== H) throw new Error(`${name}: unexpected size ${info.width}×${info.height}`);
  const out = new Float64Array(W * H);
  for (let i = 0; i < out.length; i++) out[i] = decode(data[i * info.channels]);
  return out;
}

/** Same as climatology.ts circleMean: area-weighted mean rate over cells within radiusKm (+ half a cell). */
function circleMean(grid, lat, lon) {
  const dRows = Math.ceil(RADIUS_KM / 55) + 1;
  const row0 = Math.floor((90 - lat) / 0.5), col0 = Math.floor((lon + 180) / 0.5);
  let sum = 0, wsum = 0;
  for (let dr = -dRows; dr <= dRows; dr++) {
    const row = row0 + dr;
    if (row < 0 || row >= H) continue;
    const cLat = 90 - (row + 0.5) * 0.5;
    const w = Math.cos((cLat * Math.PI) / 180);
    const dCols = Math.min(W / 2, Math.ceil(dRows / Math.max(0.15, w)));
    for (let dc = -dCols; dc <= dCols; dc++) {
      const col = (((col0 + dc) % W) + W) % W;
      const cLon = -180 + (col + 0.5) * 0.5;
      if (haversineKm({ lat, lon }, { lat: cLat, lon: cLon }) > RADIUS_KM + 25) continue;
      sum += grid[row * W + col] * w;
      wsum += w;
    }
  }
  return wsum ? sum / wsum : 0;
}

// --- towns -------------------------------------------------------------------------------------------------------
const towns = [];
for (const f of await readdir(TILES)) {
  for (const line of (await readFile(`${TILES}/${f}`, "utf8")).split("\n")) {
    const [name, lat, lon, cc, region, score] = line.split("|");
    if (!name || !cc) continue;
    towns.push({ name, lat: +lat, lon: +lon, cc, region: region || "", score: +score });
  }
}
towns.sort((a, b) => b.score - a.score);

const picked = new Map(); // key name|cc → town
const pick = (t) => {
  const k = `${t.name}|${t.cc}|${t.region}`;
  if (!picked.has(k) && slugify(t.name)) picked.set(k, t);
};
for (const t of towns) if (t.score >= WORLD_MIN_SCORE) pick(t);
const perCountry = new Map();
for (const t of towns) {
  const n = perCountry.get(t.cc) ?? 0;
  if ((n === 0 && t.score >= TOWN_MIN_SCORE) || (n < COUNTRY_TOP && t.score >= COUNTRY_MIN_SCORE)) pick(t);
  perCountry.set(t.cc, n + 1);
}
// The offline gazetteer's places (the app's own suggestions), matched to their town tile.
const gaz = await readFile("src/lib/gazetteer.ts", "utf8");
for (const m of gaz.matchAll(/\["([^"]+)", "[^"]*", "city", (-?[\d.]+), (-?[\d.]+)\]/g)) {
  const p = { lat: +m[2], lon: +m[3] };
  const t = towns.find((t) => t.name === m[1] && haversineKm(t, p) < 30);
  if (t) pick(t);
}

// --- numbers -----------------------------------------------------------------------------------------------------
const months = [];
for (let m = 1; m <= 12; m++) months.push(await loadGrid(`m${String(m).padStart(2, "0")}`));
const annual = await loadGrid("annual");

let wSum = 0, rSum = 0;
for (let row = 0; row < H; row++) {
  const w = Math.cos(((90 - (row + 0.5) * 0.5) * Math.PI) / 180);
  for (let col = 0; col < W; col++) {
    rSum += annual[row * W + col] * w;
    wSum += w;
  }
}
const worldPerKm2Year = (rSum / wSum) * 365;

const places = [...picked.values()].map((t) => {
  const country = countryName(t.cc);
  return {
    name: t.name,
    region: t.region,
    cc: t.cc,
    country,
    lat: t.lat,
    lon: t.lon,
    score: t.score,
    // flashes/km²/day, January first
    monthly: months.map((g) => round(circleMean(g, t.lat, t.lon))),
    perKm2Year: round(circleMean(annual, t.lat, t.lon) * 365, 3),
  };
});

// Slugs: "sofia-bulgaria"; a clash in one country adds the region ("san-jose-california-united-states").
const bySlug = new Map();
for (const p of places) {
  const base = `${slugify(p.name)}-${slugify(p.country)}`;
  bySlug.set(base, [...(bySlug.get(base) ?? []), p]);
}
for (const [base, ps] of bySlug) {
  if (ps.length === 1) ps[0].slug = base;
  else for (const p of ps) p.slug = `${slugify(p.name)}-${slugify(p.region || String(p.score))}-${slugify(p.country)}`;
}
const slugs = new Set(places.map((p) => p.slug));
if (slugs.size !== places.length) throw new Error("duplicate slugs");

places.sort((a, b) => b.perKm2Year - a.perKm2Year);
places.forEach((p, i) => (p.rank = i + 1));

await mkdir("src/data", { recursive: true });
const out = {
  source: "NASA LIS/OTD 0.5° High Resolution Monthly Climatology V2.3.2015 (1995–2014), 100 km circle means",
  radiusKm: RADIUS_KM,
  worldPerKm2Year: round(worldPerKm2Year, 3),
  places,
};
await writeFile("src/data/lightning-places.json", JSON.stringify(out));
console.log(`${places.length} places in ${new Set(places.map((p) => p.cc)).size} countries; world mean ${out.worldPerKm2Year} flashes/km²/yr`);
console.log("top 5:", places.slice(0, 5).map((p) => `${p.name} (${p.country}) ${p.perKm2Year}`).join(", "));
