"use client";

import type { GeoTIFF, GeoTIFFImage } from "geotiff";
import type { Place } from "@/types/weather";
import type { NightShot, PhotoRect } from "@/lib/nightPhoto";

/**
 * "Up close": the newest clear daytime photo of a place from the EU's Copernicus Sentinel-2 satellites, 10 m a pixel
 * (streets and blocks, against VIIRS's 250 m). Keyless, straight from the browser:
 * - Element 84's Earth Search lists the passes over the place;
 * - each pass's scene map (SCL) tells whether the place itself, not just its 110 km tile, was free of cloud;
 * - the photo is read from cloud-optimized GeoTIFFs on AWS Open Data, only the blocks that are in the frame.
 */

const SEARCH = "https://earth-search.aws.element84.com/v1/search";
const BUCKET = "https://sentinel-cogs.s3.us-west-2.amazonaws.com";
/** How far back to look for a clear pass. */
const BACK_DAYS = 180;
const DAY_MS = 86_400_000;

/** The frame on the ground: 16 × 10 km, about 10 m per pixel at full size. */
const FRAME = { w: 16_000, h: 10_000 };
export const CLOSE_RATIO = FRAME.w / FRAME.h;
/** Past 4× (4 km across) Sentinel-2 has no more detail to give. */
const MAX_ZOOM = 4;

/** Cloud over the frame: clear enough to pick on its own, and the most to accept when nothing clearer exists. */
const CLEAR = 0.08;
const CLOUDY = 0.45;

/** An error whose message can be shown as is. */
export class CloseUpError extends Error {}

type Item = { id: string; time: number; epsg: number; sat: string; base: string };
/** One satellite pass over the place: every tile of it that touches the frame, in one map projection. */
type Pass = {
  day: string;
  epsg: number;
  sat: string;
  time: number;
  items: Item[];
  /** Once checked: which part of the frame to read from which tile, since neighbours overlap by 10 km. */
  plan?: { item: Item; r: PhotoRect }[];
};
type Check = { cloud: number; snow: number; gaps: number };
type Box = { x0: number; y0: number; x1: number; y1: number }; // metres, y0 = south

// ── UTM (the tiles' own projection) ─────────────────────────────────────────────────────────────────────────
const A = 6378137;
const E2 = 0.00669437999014;
const K0 = 0.9996;

/** Latitude / longitude to metres in a UTM zone (EPSG 326zz north, 327zz south). */
export function utm(lat: number, lon: number, epsg: number) {
  const zone = epsg % 100;
  const phi = (lat * Math.PI) / 180;
  let dLon = lon - (zone * 6 - 183);
  dLon = ((((dLon + 180) % 360) + 360) % 360) - 180;
  const s = Math.sin(phi), c = Math.cos(phi), t = Math.tan(phi) ** 2;
  const ep2 = E2 / (1 - E2);
  const n = A / Math.sqrt(1 - E2 * s * s);
  const cc = ep2 * c * c;
  const a = c * ((dLon * Math.PI) / 180);
  const m =
    A *
    ((1 - E2 / 4 - (3 * E2 ** 2) / 64 - (5 * E2 ** 3) / 256) * phi -
      ((3 * E2) / 8 + (3 * E2 ** 2) / 32 + (45 * E2 ** 3) / 1024) * Math.sin(2 * phi) +
      ((15 * E2 ** 2) / 256 + (45 * E2 ** 3) / 1024) * Math.sin(4 * phi) -
      ((35 * E2 ** 3) / 3072) * Math.sin(6 * phi));
  const x = K0 * n * (a + ((1 - t + cc) * a ** 3) / 6 + ((5 - 18 * t + t * t + 72 * cc - 58 * ep2) * a ** 5) / 120) + 500_000;
  const y = K0 * (m + n * Math.tan(phi) * (a ** 2 / 2 + ((5 - t + 9 * cc + 4 * cc * cc) * a ** 4) / 24 + ((61 - 58 * t + t * t + 600 * cc - 330 * ep2) * a ** 6) / 720));
  return { x, y: Math.floor(epsg / 100) === 327 ? y + 10_000_000 : y };
}

const frameOf = (place: Place, epsg: number): Box => {
  const { x, y } = utm(place.lat, place.lon, epsg);
  return { x0: x - FRAME.w / 2, y0: y - FRAME.h / 2, x1: x + FRAME.w / 2, y1: y + FRAME.h / 2 };
};

/** A part of a box (fractions from its top left), in metres. */
const partOf = (b: Box, r: PhotoRect): Box => ({
  x0: b.x0 + (b.x1 - b.x0) * r.x0,
  x1: b.x0 + (b.x1 - b.x0) * r.x1,
  y1: b.y1 - (b.y1 - b.y0) * r.y0,
  y0: b.y1 - (b.y1 - b.y0) * r.y1,
});

// ── Finding a clear pass ────────────────────────────────────────────────────────────────────────────────────
type SearchResult = { features: { id: string; properties: Record<string, string | number> }[] };

async function findPasses(place: Place): Promise<Pass[]> {
  const dLat = FRAME.h / 2 / 110_570;
  const dLon = FRAME.w / 2 / (111_320 * Math.max(0.05, Math.cos((place.lat * Math.PI) / 180)));
  const now = Date.now();
  const q = new URLSearchParams({
    collections: "sentinel-2-l2a",
    bbox: [Math.max(-180, place.lon - dLon), place.lat - dLat, Math.min(180, place.lon + dLon), place.lat + dLat].map((v) => v.toFixed(3)).join(","),
    datetime: `${new Date(now - BACK_DAYS * DAY_MS).toISOString().slice(0, 10)}T00:00:00Z/${new Date(now + DAY_MS).toISOString().slice(0, 10)}T00:00:00Z`,
    limit: "250",
    sortby: "-properties.datetime",
    query: JSON.stringify({ "eo:cloud_cover": { lt: 90 } }),
    fields: "id,properties.datetime,properties.proj:epsg,properties.platform,properties.earthsearch:s3_path,-geometry,-links,-bbox,-assets",
  });
  const res = await fetch(`${SEARCH}?${q}`, { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`Earth Search ${res.status}`);
  const { features } = (await res.json()) as SearchResult;

  // A tile can be processed twice (…_0_L2A, …_1_L2A): keep the last.
  const tiles = new Map<string, Item>();
  for (const f of features) {
    const p = f.properties;
    const path = String(p["earthsearch:s3_path"] ?? "");
    if (!path.startsWith("s3://sentinel-cogs/")) continue;
    const key = f.id.replace(/_\d+_L2A$/, "");
    const old = tiles.get(key);
    if (old && old.id >= f.id) continue;
    tiles.set(key, {
      id: f.id,
      time: Date.parse(String(p.datetime)),
      epsg: Number(p["proj:epsg"]),
      sat: String(p.platform ?? "").replace("sentinel-", "Sentinel-").replace(/[a-z]$/, (c) => c.toUpperCase()),
      base: path.replace("s3://sentinel-cogs", BUCKET),
    });
  }
  const passes = new Map<string, Pass>();
  for (const it of tiles.values()) {
    const day = new Date(it.time).toISOString().slice(0, 10);
    const key = `${day}|${it.epsg}`;
    const g = passes.get(key);
    if (g) g.items.push(it);
    else passes.set(key, { day, epsg: it.epsg, sat: it.sat, time: it.time, items: [it] });
  }
  return [...passes.values()].sort((a, b) => b.day.localeCompare(a.day) || b.items.length - a.items.length);
}

/** Read in 64 KB blocks, neighbours in one request: a file's header takes one round trip instead of a dozen. */
const BLOCKS = { blockSize: 65_536, cacheSize: 200 } as object; // passed on to the reader, though its types leave it out
const files = new Map<string, Promise<GeoTIFF>>();
function openTiff(url: string) {
  let f = files.get(url);
  if (!f) {
    f = import("geotiff").then(({ fromUrl }) => fromUrl(url, BLOCKS));
    files.set(url, f);
    f.catch(() => files.delete(url));
  }
  return f;
}

type Part = { data: ArrayLike<number>; w: number; h: number; bands: number; /** Where it sits in the box, in fractions. */ at: PhotoRect };

/**
 * The part of one GeoTIFF inside `win` (all of `box` by default), from the coarsest copy that still gives `mPerPx`,
 * placed relative to `box`. Null when the file lies elsewhere.
 */
async function readPart(url: string, box: Box, mPerPx: number, win: Box = box): Promise<Part | null> {
  const tiff = await openTiff(url);
  const full = await tiff.getImage(0);
  const [ox, oy] = full.getOrigin();
  const res = Math.abs(full.getResolution()[0]);
  const spanX = full.getWidth() * res;
  const spanY = full.getHeight() * res;
  if (win.x1 <= ox || win.x0 >= ox + spanX || win.y0 >= oy || win.y1 <= oy - spanY) return null;
  let img: GeoTIFFImage = full;
  let step = res;
  for (let i = 1, n = await tiff.getImageCount(); i < n; i++) {
    const o = await tiff.getImage(i);
    const r = spanX / o.getWidth();
    if (r <= mPerPx * 1.05 && r > step) {
      img = o;
      step = r;
    }
  }
  const l = Math.max(0, Math.floor((win.x0 - ox) / step));
  const t = Math.max(0, Math.floor((oy - win.y1) / step));
  const r = Math.min(img.getWidth(), Math.ceil((win.x1 - ox) / step));
  const b = Math.min(img.getHeight(), Math.ceil((oy - win.y0) / step));
  if (r <= l || b <= t) return null;
  const data = (await img.readRasters({ window: [l, t, r, b], interleave: true })) as unknown as ArrayLike<number>;
  const bw = box.x1 - box.x0;
  const bh = box.y1 - box.y0;
  return {
    data,
    w: r - l,
    h: b - t,
    bands: img.getSamplesPerPixel(),
    at: { x0: (ox + l * step - box.x0) / bw, x1: (ox + r * step - box.x0) / bw, y0: (box.y1 - (oy - t * step)) / bh, y1: (box.y1 - (oy - b * step)) / bh },
  };
}

/** Cloud, snow and missing data over the frame itself, from the pass's scene map at ~160 m. */
async function check(pass: Pass, place: Place): Promise<Check> {
  const box = frameOf(place, pass.epsg);
  const parts = await Promise.all(pass.items.map((it) => readPart(`${it.base}/SCL.tif`, box, 160)));
  const N = 48;
  let cloud = 0, snow = 0, seen = 0;
  const has = parts.map(() => new Set<number>());
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const u = (i + 0.5) / N, v = (j + 0.5) / N;
      let cls = 0;
      for (let k = 0; k < parts.length; k++) {
        const p = parts[k];
        if (!p || u < p.at.x0 || u >= p.at.x1 || v < p.at.y0 || v >= p.at.y1) continue;
        const x = Math.min(p.w - 1, Math.floor(((u - p.at.x0) / (p.at.x1 - p.at.x0)) * p.w));
        const y = Math.min(p.h - 1, Math.floor(((v - p.at.y0) / (p.at.y1 - p.at.y0)) * p.h));
        const v0 = p.data[(y * p.w + x) * p.bands];
        if (v0) has[k].add(j * N + i);
        cls ||= v0;
      }
      if (!cls) continue;
      seen++;
      // 3 cloud shadow, 8 / 9 cloud, 10 thin cirrus, 11 snow.
      if (cls === 3 || cls === 8 || cls === 9 || cls === 10) cloud++;
      else if (cls === 11) snow++;
    }
  // The tile holding the most of the frame is read in full, the others only where something is still missing.
  const done = new Set<number>();
  pass.plan = [];
  for (const k of has.map((_, i) => i).sort((a, b) => has[b].size - has[a].size)) {
    const fresh = [...has[k]].filter((n) => !done.has(n));
    if (!fresh.length) continue;
    let r: PhotoRect = { x0: 0, y0: 0, x1: 1, y1: 1 };
    if (done.size) {
      const xs = fresh.map((n) => n % N), ys = fresh.map((n) => Math.floor(n / N));
      r = { x0: Math.max(0, Math.min(...xs) - 1) / N, x1: Math.min(N, Math.max(...xs) + 2) / N, y0: Math.max(0, Math.min(...ys) - 1) / N, y1: Math.min(N, Math.max(...ys) + 2) / N };
    }
    pass.plan.push({ item: pass.items[k], r });
    for (const n of fresh) done.add(n);
  }
  return { cloud: seen ? cloud / seen : 1, snow: seen ? snow / seen : 0, gaps: 1 - seen / (N * N) };
}

type Finder = { passes: Pass[]; checks: Map<Pass, Promise<Check | null>>; place: Place };
const finders = new Map<string, Promise<Finder>>();
const placeKey = (p: Place) => `${p.lat.toFixed(3)},${p.lon.toFixed(3)}`;

function finderFor(place: Place) {
  const key = placeKey(place);
  let f = finders.get(key);
  if (!f) {
    f = findPasses(place).then((passes) => ({ passes, checks: new Map(), place }));
    finders.set(key, f);
    f.catch(() => finders.delete(key));
  }
  return f;
}

function checked(f: Finder, pass: Pass) {
  let c = f.checks.get(pass);
  if (!c) {
    c = check(pass, f.place).catch(() => {
      f.checks.delete(pass);
      return null;
    });
    f.checks.set(pass, c);
  }
  return c;
}

/** The first clear pass in `list`, asked a few at a time; with `settle`, the least cloudy one when none is clear. */
async function firstClear(f: Finder, list: Pass[], settle: boolean, signal?: AbortSignal, onTry?: (p: Pass) => void) {
  let best: { pass: Pass; c: Check } | null = null;
  let answered = 0;
  for (let i = 0; i < list.length; i += 5) {
    signal?.throwIfAborted();
    const batch = list.slice(i, i + 5);
    onTry?.(batch[0]);
    const res = await Promise.all(batch.map((p) => checked(f, p)));
    for (let k = 0; k < batch.length; k++) {
      const c = res[k];
      if (!c) continue;
      answered++;
      if (c.gaps > 0.03) continue;
      if (c.cloud <= CLEAR) return { pass: batch[k], c };
      if (!best || c.cloud < best.c.cloud) best = { pass: batch[k], c };
    }
  }
  signal?.throwIfAborted();
  if (list.length && !answered) throw new Error("No scene map could be read");
  return settle && best && best.c.cloud <= CLOUDY ? best : null;
}

// ── Developing the photo ────────────────────────────────────────────────────────────────────────────────────
type Tone = { bands: boolean; lut: Uint8ClampedArray };
const DN_MAX = 16_000; // reflectance 1.6: nothing on the ground is brighter

/**
 * The ready-made true colour clips at 36% reflectance, which turns snow and pale desert into flat white. Those are
 * developed from the raw red, green and blue bands instead, with the white point set by the scene.
 */
async function read(pass: Pass, bands: boolean, frame: Box, box: Box, mPerPx: number): Promise<Part[]> {
  const parts = await Promise.all(
    (pass.plan ?? []).map(async ({ item: it, r: q }) => {
      const s = partOf(frame, q);
      const win = { x0: Math.max(s.x0, box.x0), y0: Math.max(s.y0, box.y0), x1: Math.min(s.x1, box.x1), y1: Math.min(s.y1, box.y1) };
      if (win.x1 <= win.x0 || win.y1 <= win.y0) return null;
      if (!bands) return readPart(`${it.base}/TCI.tif`, box, mPerPx, win);
      const rgb = await Promise.all(["B04", "B03", "B02"].map((b) => readPart(`${it.base}/${b}.tif`, box, mPerPx, win)));
      const [r, g, b] = rgb;
      if (!r || !g || !b) return null;
      const data = new Uint16Array(r.w * r.h * 3);
      for (let i = 0; i < r.w * r.h; i++) {
        data[i * 3] = r.data[i];
        data[i * 3 + 1] = g.data[i];
        data[i * 3 + 2] = b.data[i];
      }
      return { ...r, data, bands: 3 };
    }),
  );
  return parts.filter((p): p is Part => !!p);
}

/** Brightness at some shares (0–1) of the pixels, darkest first; and the share of true colour that is (nearly) white. */
function measure(parts: Part[], shares: number[], white = 254) {
  const v: number[] = [];
  let clipped = 0;
  for (const p of parts) {
    const n = p.w * p.h;
    const step = Math.max(1, Math.floor(n / 40_000));
    for (let i = 0; i < n; i += step) {
      const r = p.data[i * p.bands], g = p.data[i * p.bands + 1], b = p.data[i * p.bands + 2];
      if (!(r || g || b)) continue;
      if (r >= white && g >= white) clipped++;
      v.push(0.3 * r + 0.59 * g + 0.11 * b);
    }
  }
  v.sort((a, b) => a - b);
  return { at: shares.map((s) => v[Math.min(v.length - 1, Math.floor(s * v.length))] ?? 0), clipped: v.length ? clipped / v.length : 0 };
}

function toneFor(parts: Part[], bands: boolean): Tone {
  if (bands) {
    const [white] = measure(parts, [0.99]).at;
    const w = Math.min(DN_MAX, Math.max(3500, white * 1.08));
    const lut = new Uint8ClampedArray(DN_MAX + 1);
    for (let i = 0; i <= DN_MAX; i++) lut[i] = 255 * Math.pow(Math.min(1, i / w), 0.68);
    return { bands, lut };
  }
  // Low winter sun and dark roofs: lift the middle a little, never the other way.
  const [mid] = measure(parts, [0.5]).at;
  const g = Math.min(1, Math.max(0.6, Math.log(104 / 255) / Math.log(Math.min(250, Math.max(8, mid)) / 255)));
  const lut = new Uint8ClampedArray(256);
  for (let i = 0; i < 256; i++) lut[i] = 255 * Math.pow(i / 255, g);
  return { bands, lut };
}

function draw(parts: Part[], tone: Tone, w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, w, h);
  ctx.imageSmoothingQuality = "high";
  const top = tone.lut.length - 1;
  for (const p of parts) {
    const t = document.createElement("canvas");
    t.width = p.w;
    t.height = p.h;
    const tc = t.getContext("2d")!;
    const img = tc.createImageData(p.w, p.h);
    const d = img.data;
    for (let i = 0, n = p.w * p.h; i < n; i++) {
      const r = p.data[i * p.bands], g = p.data[i * p.bands + 1], b = p.data[i * p.bands + 2];
      if (!(r || g || b)) continue; // outside the swath: stays transparent, so the next tile shows
      d[i * 4] = tone.lut[Math.min(top, r)];
      d[i * 4 + 1] = tone.lut[Math.min(top, g)];
      d[i * 4 + 2] = tone.lut[Math.min(top, b)];
      d[i * 4 + 3] = 255;
    }
    tc.putImageData(img, 0, 0);
    ctx.drawImage(t, p.at.x0 * w, p.at.y0 * h, (p.at.x1 - p.at.x0) * w, (p.at.y1 - p.at.y0) * h);
  }
  return c;
}

const shots = new Map<string, Promise<NightShot>>();

/**
 * The newest clear photo of a place, or the one of `day` (a day that `closeStep` or an earlier photo gave). Phones
 * get the 20 m copy first and the full 10 m when zoomed in.
 */
export async function loadCloseShot(place: Place, day: string | null, signal?: AbortSignal, onTry?: (sat: string, day: string) => void): Promise<NightShot> {
  const f = await finderFor(place);
  signal?.throwIfAborted();
  if (!f.passes.length) throw new CloseUpError("Sentinel-2 has no recent photo here: it covers land and coasts, and needs daylight");
  const list = day ? f.passes.filter((p) => p.day === day) : f.passes;
  const hit = await firstClear(f, list, true, signal, (p) => onTry?.(p.sat, p.day));
  if (!hit) throw new CloseUpError(`No clear view of ${place.name} in the last ${Math.round(BACK_DAYS / 30)} months: clouds every time`);
  const { pass, c } = hit;
  onTry?.(pass.sat, pass.day);

  const small = window.innerWidth < 768 || (navigator.hardwareConcurrency ?? 8) <= 4;
  const key = `${placeKey(place)}|${pass.day}|${pass.epsg}|${small ? "s" : "l"}`;
  const had = shots.get(key);
  if (had) return had;
  // Not tied to `signal`: closed halfway, the photo still arrives, ready for the next look.
  const p = (async (): Promise<NightShot> => {
    const box = frameOf(place, pass.epsg);
    const m = small ? 20 : 10;
    // Snow, or ground so pale that true colour would clip it (seen on a tiny copy first; passing clouds don't count).
    const bands = c.snow > 0.08 || measure(await read(pass, false, box, box, 160), [], 222).clipped > 0.05 + c.cloud * 1.5;
    const parts = await read(pass, bands, box, box, m);
    if (!parts.length) throw new Error("Nothing read");
    const tone = toneFor(parts, bands);
    const canvas = small ? draw(parts, tone, 1280, 800) : draw(parts, tone, 1920, 1200);
    const from = new Date(pass.time);
    return {
      canvas,
      time: "close",
      day: pass.day,
      sat: pass.sat,
      gaps: c.gaps,
      takenAt: pass.time,
      cloud: c.cloud,
      worldview: `https://browser.dataspace.copernicus.eu/?${new URLSearchParams({
        zoom: "13",
        lat: place.lat.toFixed(4),
        lng: place.lon.toFixed(4),
        themeId: "DEFAULT-THEME",
        datasetId: "S2_L2A_CDAS",
        fromTime: `${from.toISOString().slice(0, 10)}T00:00:00.000Z`,
        toTime: `${from.toISOString().slice(0, 10)}T23:59:59.999Z`,
        layerId: "1_TRUE_COLOR",
      })}`,
      title: place.name,
      zoom: {
        kmTall: FRAME.h / 1000,
        max: MAX_ZOOM,
        // The large photo already holds every pixel the satellite took.
        part: small
          ? async (r, w, h) => draw(await read(pass, bands, box, partOf(box, r), 10), tone, w, h)
          : null,
      },
    };
  })();
  shots.set(key, p);
  p.catch(() => shots.delete(key));
  return p;
}

/** The next clear day before (-1) or after (1) `day`; null when there is none. */
export async function closeStep(place: Place, day: string, dir: number, signal?: AbortSignal): Promise<string | null> {
  const f = await finderFor(place);
  const list = dir < 0 ? f.passes.filter((p) => p.day < day) : f.passes.filter((p) => p.day > day).reverse();
  return (await firstClear(f, list, false, signal))?.pass.day ?? null;
}
