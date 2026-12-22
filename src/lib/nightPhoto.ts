"use client";

import type { Place } from "@/types/weather";
import { fmtDate, slugify } from "@/lib/format";

/**
 * NASA's photos from orbit, both from the VIIRS instrument on NOAA-20 / NOAA-21 (NASA GIBS):
 * - night: the Day/Night Band around 1:30 am local time. City lights, moonlit cloud, fires, fishing fleets, and the
 *   aurora near the poles; tinted on a canvas.
 * - day: Corrected Reflectance in true colour around 1:30 pm local time, as the eye would see it: clouds, snow,
 *   deserts, smoke and dust.
 *
 * Fetched only when the popup asks for it, decoded off the main thread, cached per view, time and day.
 */

export type NightView = "place" | "arctic" | "world";
export type NightSat = "NOAA20" | "NOAA21";
export type PhotoTime = "night" | "day";
/** What the popup shows: VIIRS by night or day, or Sentinel-2's sharp photo of the place (see closeUp.ts). */
export type PhotoMode = PhotoTime | "close";

export type NightShot = {
  canvas: HTMLCanvasElement;
  time: PhotoMode;
  day: string; // YYYY-MM-DD (UTC)
  /** NOAA20 / NOAA21, or "Sentinel-2A" etc. up close. */
  sat: string;
  /** Up close: when exactly the satellite passed (ms), and the share of the frame under cloud. */
  takenAt?: number;
  cloud?: number;
  /** Share of the frame the satellite didn't cover (swath gaps, polar day). */
  gaps: number;
  /** NASA Worldview (or the Copernicus Browser), same view, for exploring further. */
  worldview: string;
  title: string;
  /** How to fetch any part of this photo again, sharper, when it is zoomed into. */
  zoom: Zoomable | CloseZoom;
};

/** Zoom for a photo that knows how to read its own parts; no `part` when it is at full detail already. */
export type CloseZoom = {
  kmTall: number;
  max: number;
  part: ((r: PhotoRect, w: number, h: number, signal?: AbortSignal) => Promise<HTMLCanvasElement>) | null;
};

/**
 * A photo's map geometry. "box": the output is the bounding box in the CRS as is. "rot": a polar view turned north-up,
 * centred on (cx, cy) metres, halfW × halfH metres, turned clockwise by `turn`.
 */
type Geom =
  | { kind: "box"; crs: "EPSG:4326" | "EPSG:3413"; bbox: [number, number, number, number] }
  | { kind: "rot"; cx: number; cy: number; halfW: number; halfH: number; turn: number };
export type Zoomable = { base: string; layer: (sat: NightSat) => string; look: Look; geom: Geom; kmTall: number };

const WMS = {
  geo: "https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi",
  arctic: "https://gibs.earthdata.nasa.gov/wms/epsg3413/best/wms.cgi",
};

/** Radiance keeps city lights crisp on a dark ground; the enhanced band brings out moonlit cloud, snow and aurora. */
const LAYER = {
  lights: (sat: NightSat) => `VIIRS_${sat}_DayNightBand_At_Sensor_Radiance`,
  moonlit: (sat: NightSat) => `VIIRS_${sat}_DayNightBand`,
  day: (sat: NightSat) => `VIIRS_${sat}_CorrectedReflectance_TrueColor`,
};
/** How the grey band is coloured: city lights, moonlight, or the Arctic's aurora oval; or the day's true colour as is. */
type Look = "lights" | "moonlit" | "oval" | "true";

/** At and above this latitude, "around the place" switches to the polar projection (north-up, no stretching). */
const POLAR_FROM = 55;
const ARCTIC_HALF_M = 3_600_000;
const PLACE_HALF_KM = { night: 800, day: 500 };

/** The sun's declination on a day (degrees, + when the north has summer). */
function declination(day: string) {
  const t = Date.parse(`${day}T00:00:00Z`);
  const doy = (t - Date.UTC(new Date(t).getUTCFullYear(), 0, 0)) / DAY_MS;
  return 23.44 * Math.sin((2 * Math.PI * (doy - 81)) / 365);
}

/**
 * The whole-Earth frame. At night it is cropped at the summer pole: there the sun never sinks far enough for a night
 * photo and the band comes back saturated (in December everything south of ~53°S). By day it is cropped at the winter
 * pole instead, where the sun is down or too low for a photo.
 */
function worldBox(day: string, time: PhotoTime): [number, number, number, number] {
  const decl = declination(day);
  if (time === "day") {
    const cut = Math.min(78, 90 - Math.abs(decl) - 6);
    return [decl > 0 ? -cut : -72, -180, decl < 0 ? cut : 78, 180];
  }
  const cut = Math.min(78, 90 - Math.abs(decl) - 14);
  return [decl < 0 ? -cut : -58, -180, decl > 0 ? cut : 78, 180];
}

/** The sun doesn't rise here on this day (or barely clears the horizon), so there is no daytime photo. */
export const polarNight = (lat: number, day: string) => {
  const decl = declination(day);
  return decl < 0 ? lat > 90 + decl - 1.5 : lat < -90 + decl + 1.5;
};

/** The Arctic view by day is worth showing only while the sun is up there: roughly March to September. */
export const arcticHasDay = (day: string) => declination(day) > -4;

export const SATS: NightSat[] = ["NOAA20", "NOAA21"];
export const satLabel = (s: string) => s.replace("NOAA", "NOAA-");

const DAY_MS = 86_400_000;
export const isoDay = (t: number) => new Date(t).toISOString().slice(0, 10);
/**
 * The newest day worth showing. At night: yesterday (UTC), today's mosaic is still being stitched together. By day:
 * today, since the satellite's daytime pass over a place is published within hours.
 */
export const latestDay = (time: PhotoTime = "night", now = Date.now()) => isoDay(time === "day" ? now : now - DAY_MS);
export const shiftDay = (day: string, n: number) => isoDay(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS);
export const dayLabel = (day: string) => fmtDate(Date.parse(`${day}T12:00:00Z`));
/** How far back the popup lets you step. */
export const OLDEST_BACK = 30;

// ── EPSG:3413 (NSIDC polar stereographic north, true scale at 70°N, central meridian 45°W) ──────────────────────
const A = 6378137;
const E = 0.0818191908426;
const LAT_C = (70 * Math.PI) / 180;
const LON_0 = (-45 * Math.PI) / 180;
const tOf = (phi: number) => Math.tan(Math.PI / 4 - phi / 2) / Math.pow((1 - E * Math.sin(phi)) / (1 + E * Math.sin(phi)), E / 2);
const M_C = Math.cos(LAT_C) / Math.sqrt(1 - E * E * Math.sin(LAT_C) ** 2);
const T_C = tOf(LAT_C);

export function polarXY(lat: number, lon: number) {
  const phi = (lat * Math.PI) / 180;
  const dl = (lon * Math.PI) / 180 - LON_0;
  const rho = (A * M_C * tOf(phi)) / T_C;
  return { x: rho * Math.sin(dl), y: -rho * Math.cos(dl), turn: dl };
}

type Frame = {
  url: (sat: NightSat, day: string) => string;
  /** Size to request (may be larger than the output when it is drawn rotated). */
  src: { w: number; h: number };
  out: { w: number; h: number };
  /** Clockwise turn (radians) that puts north up. */
  turn: number;
  look: Look;
  worldview: (sat: NightSat, day: string) => string;
  title: string;
  zoom: Zoomable;
};

function wms(base: string, layer: string, crs: string, bbox: number[], w: number, h: number, day: string) {
  const q = new URLSearchParams({
    SERVICE: "WMS",
    REQUEST: "GetMap",
    VERSION: "1.3.0",
    LAYERS: layer,
    STYLES: "",
    FORMAT: "image/jpeg",
    CRS: crs,
    BBOX: bbox.map((v) => (Math.abs(v) > 1000 ? v.toFixed(0) : v.toFixed(4))).join(","),
    WIDTH: String(Math.round(w)),
    HEIGHT: String(Math.round(h)),
    TIME: day,
  });
  return `${base}?${q}`;
}

const worldviewUrl = (v: number[], layer: string, day: string, arctic = false) =>
  `https://worldview.earthdata.nasa.gov/?${arctic ? "p=arctic&" : ""}v=${v.map((n) => n.toFixed(arctic ? 0 : 3)).join(",")}&l=Coastlines_15m,${layer}&t=${day}-T00%3A00%3A00Z`;

/** Output size per view: smaller on phones (faster, still sharp on their screens). */
function sizes(small: boolean) {
  return small
    ? { place: { w: 1280, h: 800 }, arctic: { w: 1100, h: 1100 }, world: { w: 1600 } }
    : { place: { w: 1920, h: 1200 }, arctic: { w: 1600, h: 1600 }, world: { w: 2400 } };
}

function frameFor(view: NightView, place: Place | null, small: boolean, time: PhotoTime): Frame {
  const S = sizes(small);
  const day = time === "day";
  if (view === "world" || (view === "place" && !place)) {
    const [s, w, n, e] = worldBox(latestDay(time), time);
    const out = { w: S.world.w, h: Math.round((S.world.w * (n - s)) / 360) };
    const layer = day ? LAYER.day : LAYER.lights;
    return {
      url: (sat, d) => wms(WMS.geo, layer(sat), "EPSG:4326", [s, w, n, e], out.w, out.h, d),
      src: out,
      out,
      turn: 0,
      look: day ? "true" : "lights",
      worldview: (sat, d) => worldviewUrl([w, s, e, n], layer(sat), d),
      title: "The whole Earth",
      zoom: { base: WMS.geo, layer, look: day ? "true" : "lights", geom: { kind: "box", crs: "EPSG:4326", bbox: [s, w, n, e] }, kmTall: (n - s) * 111.2 },
    };
  }
  if (view === "arctic") {
    const out = S.arctic;
    const b: [number, number, number, number] = [-ARCTIC_HALF_M, -ARCTIC_HALF_M, ARCTIC_HALF_M, ARCTIC_HALF_M];
    // At night the radiance, not the enhanced band: one brightness scale for every swath, so the oval shows as a ring.
    const layer = day ? LAYER.day : LAYER.lights;
    return {
      url: (sat, d) => wms(WMS.arctic, layer(sat), "EPSG:3413", b, out.w, out.h, d),
      src: out,
      out,
      turn: 0,
      look: day ? "true" : "oval",
      worldview: (sat, d) => worldviewUrl(b, layer(sat), d, true),
      title: "The Arctic",
      zoom: { base: WMS.arctic, layer, look: day ? "true" : "oval", geom: { kind: "box", crs: "EPSG:3413", bbox: b }, kmTall: (2 * ARCTIC_HALF_M) / 1000 },
    };
  }
  const p = place!;
  const out = S.place;
  const aspect = out.w / out.h;
  const halfKm = PLACE_HALF_KM[time];
  if (p.lat >= POLAR_FROM) {
    // Square request around the place, big enough to cover the output once turned north-up.
    const { x, y, turn } = polarXY(p.lat, p.lon);
    const halfH = halfKm * 1000;
    const layer = day ? LAYER.day : LAYER.moonlit;
    const mPerPx = (2 * halfH) / out.h;
    const r = halfH * Math.hypot(1, aspect);
    const side = Math.ceil((2 * r) / mPerPx);
    const b = [x - r, y - r, x + r, y + r];
    return {
      url: (sat, d) => wms(WMS.arctic, layer(sat), "EPSG:3413", b, side, side, d),
      src: { w: side, h: side },
      out,
      turn,
      look: day ? "true" : "moonlit",
      worldview: (sat, d) => worldviewUrl([x - halfH * aspect, y - halfH, x + halfH * aspect, y + halfH], layer(sat), d, true),
      title: p.name,
      zoom: { base: WMS.arctic, layer, look: day ? "true" : "moonlit", geom: { kind: "rot", cx: x, cy: y, halfW: halfH * aspect, halfH, turn }, kmTall: 2 * halfKm },
    };
  }
  // Plate carrée around the place, widened by 1/cos(lat) so the middle isn't stretched.
  const layer = day ? LAYER.day : LAYER.lights;
  const dLat = halfKm / 110.57;
  const dLon = Math.min(180, (dLat * aspect) / Math.max(0.2, Math.cos((p.lat * Math.PI) / 180)));
  const s = Math.max(-90, p.lat - dLat);
  const n = Math.min(90, p.lat + dLat);
  const w = p.lon - dLon;
  const e = p.lon + dLon;
  return {
    url: (sat, d) => wms(WMS.geo, layer(sat), "EPSG:4326", [s, w, n, e], out.w, out.h, d),
    src: out,
    out,
    turn: 0,
    look: day ? "true" : "lights",
    worldview: (sat, d) => worldviewUrl([w, s, e, n], layer(sat), d),
    title: p.name,
    zoom: { base: WMS.geo, layer, look: day ? "true" : "lights", geom: { kind: "box", crs: "EPSG:4326", bbox: [s, w, n, e] }, kmTall: 2 * halfKm },
  };
}

// ── Zoom ────────────────────────────────────────────────────────────────────────────────────────────────────
/** A part of a photo, as fractions of its width and height (0–1, from the top left). */
export type PhotoRect = { x0: number; y0: number; x1: number; y1: number };

/** VIIRS's own ground detail: the Day/Night Band sees ~750 m, true colour ~250 m. */
const NATIVE_KM = { night: 0.75, day: 0.25 };

/**
 * How far a photo can be zoomed on a frame `heightPx` tall before NASA has no finer detail to give: powers of two,
 * at least 2×, at most 16×.
 */
export function maxZoom(shot: NightShot, heightPx: number) {
  if ("max" in shot.zoom) return shot.zoom.max;
  const kmPerPx = shot.zoom.kmTall / Math.max(1, heightPx);
  const z = kmPerPx / (NATIVE_KM[shot.time === "night" ? "night" : "day"] * 0.5);
  return Math.min(16, Math.max(2, 2 ** Math.floor(Math.log2(Math.max(1, z)))));
}

/** Whether zooming in can bring out more than the photo already holds. */
export const hasDetail = (shot: NightShot) => !("max" in shot.zoom) || !!shot.zoom.part;

/** The same pass, fetched again for just one part of the photo at `w` × `h` pixels: sharp when zoomed in. */
export async function loadDetail(shot: NightShot, r: PhotoRect, w: number, h: number, signal?: AbortSignal): Promise<HTMLCanvasElement> {
  const z = shot.zoom;
  if ("max" in z) {
    if (!z.part) throw new Error("Already at full detail");
    return z.part(r, w, h, signal);
  }
  const g = z.geom;
  const layer = z.layer(shot.sat as NightSat);
  let f: Frame;
  const base = { look: z.look, worldview: () => "", title: shot.title, zoom: z };
  if (g.kind === "box") {
    let bbox: number[];
    if (g.crs === "EPSG:4326") {
      const [s, wl, n, e] = g.bbox;
      bbox = [n - (n - s) * r.y1, wl + (e - wl) * r.x0, n - (n - s) * r.y0, wl + (e - wl) * r.x1];
    } else {
      const [x0, y0, x1, y1] = g.bbox;
      bbox = [x0 + (x1 - x0) * r.x0, y1 - (y1 - y0) * r.y1, x0 + (x1 - x0) * r.x1, y1 - (y1 - y0) * r.y0];
    }
    f = { ...base, url: (sat, d) => wms(z.base, layer, g.crs, bbox, w, h, d), src: { w, h }, out: { w, h }, turn: 0 };
  } else {
    // The middle of the part, from the photo's centre in metres (y down), turned back into the map's own axes.
    const ox = ((r.x0 + r.x1) / 2 - 0.5) * 2 * g.halfW;
    const oy = ((r.y0 + r.y1) / 2 - 0.5) * 2 * g.halfH;
    const c = Math.cos(-g.turn), sn = Math.sin(-g.turn);
    const cx = g.cx + (ox * c - oy * sn);
    const cy = g.cy - (ox * sn + oy * c);
    const hh = ((r.y1 - r.y0) * 2 * g.halfH) / 2;
    const hw = ((r.x1 - r.x0) * 2 * g.halfW) / 2;
    const rad = Math.hypot(hw, hh);
    const side = Math.min(4000, Math.ceil((rad / hh) * h));
    const bbox = [cx - rad, cy - rad, cx + rad, cy + rad];
    f = { ...base, url: (sat, d) => wms(z.base, layer, "EPSG:3413", bbox, side, side, d), src: { w: side, h: side }, out: { w, h }, turn: g.turn };
  }
  return develop(await fetchBitmap(f.url(shot.sat as NightSat, shot.day), signal), f).canvas;
}

/** Where a place sits on a photo, as fractions of its width and height (0–1, from the top left). */
export type PhotoPin = { x: number; y: number; name: string };

/**
 * The selected place's spot on a photo: the middle of "around the place" (its frame is centred on it, and turned
 * north-up when polar), projected onto the Arctic or the whole Earth otherwise. Null when it falls outside the frame.
 */
export function pinOn(view: NightView, place: Place | null, time: PhotoMode): PhotoPin | null {
  if (!place) return null;
  let x: number, y: number;
  if (view === "place") {
    x = 0.5;
    y = 0.5;
  } else if (view === "arctic") {
    const p = polarXY(place.lat, place.lon);
    x = (p.x + ARCTIC_HALF_M) / (2 * ARCTIC_HALF_M);
    y = (ARCTIC_HALF_M - p.y) / (2 * ARCTIC_HALF_M);
  } else {
    // The world frame is cut for the newest day, whichever day is shown (see frameFor).
    const t = time === "night" ? "night" : "day";
    const [s, w, n, e] = worldBox(latestDay(t), t);
    x = (place.lon - w) / (e - w);
    y = (n - place.lat) / (n - s);
  }
  return x >= 0.01 && x <= 0.99 && y >= 0.01 && y <= 0.99 ? { x, y, name: place.name } : null;
}

/** Width / height of a view's photo, so the popup can size its frame before the photo arrives. */
export const nightRatio = (view: NightView, place: Place | null, time: PhotoTime = "night") => {
  const { out } = frameFor(view, place, false, time);
  return out.w / out.h;
};

// ── Tint ────────────────────────────────────────────────────────────────────────────────────────────────────
type Stop = [number, number, number, number];
const STOPS: Record<Exclude<Look, "true">, Stop[]> = {
  // Navy ground, slate moonlit cloud, sodium-amber towns, white-hot cities.
  lights: [
    [0, 3, 6, 14],
    [0.22, 30, 40, 64],
    [0.42, 120, 112, 118],
    [0.6, 238, 168, 88],
    [0.82, 255, 222, 165],
    [1, 255, 250, 240],
  ],
  // The radiance over the Arctic: the oval's faint glow in aurora green, towns white.
  oval: [
    [0, 3, 6, 14],
    [0.24, 22, 38, 54],
    [0.42, 50, 150, 112],
    [0.62, 120, 236, 170],
    [0.85, 225, 250, 236],
    [1, 255, 255, 250],
  ],
  // Cool moonlight: blue-black to ice white.
  moonlit: [
    [0, 2, 5, 12],
    [0.45, 70, 86, 116],
    [0.8, 190, 206, 230],
    [1, 240, 247, 255],
  ],
};

const LUTS = new Map<Look, Uint8ClampedArray>();
function lut(look: Exclude<Look, "true">) {
  let l = LUTS.get(look);
  if (l) return l;
  l = new Uint8ClampedArray(256 * 3);
  const stops = STOPS[look];
  for (let v = 0; v < 256; v++) {
    // Lift the faint radiance; hold the enhanced band down, or a moonlit Arctic washes out white.
    const t = look === "moonlit" ? Math.pow(v / 255, 1.35) : Math.min(1, Math.pow(v / 255, 0.7) * 1.12);
    let i = 0;
    while (i < stops.length - 2 && t > stops[i + 1][0]) i++;
    const [t0, r0, g0, b0] = stops[i];
    const [t1, r1, g1, b1] = stops[i + 1];
    const k = Math.min(1, Math.max(0, (t - t0) / (t1 - t0)));
    l[v * 3] = r0 + (r1 - r0) * k;
    l[v * 3 + 1] = g0 + (g1 - g0) * k;
    l[v * 3 + 2] = b0 + (b1 - b0) * k;
  }
  LUTS.set(look, l);
  return l;
}

async function fetchBitmap(url: string, signal?: AbortSignal): Promise<ImageBitmap | HTMLImageElement> {
  const res = await fetch(url, { signal, mode: "cors" });
  if (!res.ok) throw new Error(`GIBS ${res.status}`);
  const blob = await res.blob();
  if (!blob.type.startsWith("image/")) throw new Error("GIBS returned no image");
  if ("createImageBitmap" in window) {
    try {
      return await createImageBitmap(blob);
    } catch {
      /* fall through to <img> */
    }
  }
  const src = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = src;
    await img.decode();
    return img;
  } finally {
    setTimeout(() => URL.revokeObjectURL(src), 1000);
  }
}

/** Draw the swath north-up, measure the uncovered share, then tint (one pass over the pixels). */
function develop(src: ImageBitmap | HTMLImageElement, f: Frame): { canvas: HTMLCanvasElement; gaps: number } {
  const c = document.createElement("canvas");
  c.width = f.out.w;
  c.height = f.out.h;
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.imageSmoothingQuality = "high";
  if (f.turn) {
    ctx.translate(c.width / 2, c.height / 2);
    ctx.rotate(f.turn);
    ctx.drawImage(src, -f.src.w / 2, -f.src.h / 2, f.src.w, f.src.h);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  } else {
    ctx.drawImage(src, 0, 0, c.width, c.height);
  }
  if ("close" in src) src.close();
  const img = ctx.getImageData(0, 0, c.width, c.height);
  const d = img.data;
  let empty = 0;
  if (f.look === "true") {
    // True colour stays as the satellite saw it; only count what it didn't cover.
    for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] < 9) empty++;
    return { canvas: c, gaps: empty / (c.width * c.height) };
  }
  const l = lut(f.look);
  for (let i = 0; i < d.length; i += 4) {
    const v = (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8;
    if (v < 2) empty++;
    d[i] = l[v * 3];
    d[i + 1] = l[v * 3 + 1];
    d[i + 2] = l[v * 3 + 2];
  }
  ctx.putImageData(img, 0, 0);
  return { canvas: c, gaps: empty / (c.width * c.height) };
}

const cache = new Map<string, Promise<NightShot>>();

/**
 * One photo from orbit. With no `day`, takes the newest complete-looking pass: at night yesterday from NOAA-20, else
 * NOAA-21, else the night before (whichever left the fewest gaps); by day today's pass over a place if it has been
 * published, else yesterday's (the whole Earth starts from yesterday: today's is never complete). With a `day`, the
 * better of the two satellites.
 */
export function loadNightShot(
  view: NightView,
  place: Place | null,
  day: string | null,
  signal?: AbortSignal,
  time: PhotoTime = "night",
  /** Told which satellite and day is being fetched, for the loading screen. */
  onTry?: (sat: NightSat, day: string) => void,
): Promise<NightShot> {
  const small = window.innerWidth < 768 || (navigator.hardwareConcurrency ?? 8) <= 4;
  const f = frameFor(view, place, small, time);
  const placeKey = view === "place" && place ? `${place.lat.toFixed(2)},${place.lon.toFixed(2)}` : "";
  const key = `${time}|${view}|${placeKey}|${day ?? "auto"}|${small ? "s" : "l"}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const ok = view === "world" ? 0.1 : 0.05;
  const newest = latestDay(time);
  const days = day
    ? [day]
    : time === "day" && view === "world"
      ? [shiftDay(newest, -1), shiftDay(newest, -2)]
      : [newest, shiftDay(newest, -1)];
  const p = (async () => {
    let best: NightShot | null = null;
    let lastErr: unknown = null;
    for (const d of days) {
      for (const sat of SATS) {
        signal?.throwIfAborted();
        onTry?.(sat, d);
        try {
          const { canvas, gaps } = develop(await fetchBitmap(f.url(sat, d), signal), f);
          if (!best || gaps < best.gaps - 0.01) best = { canvas, time, day: d, sat, gaps, worldview: f.worldview(sat, d), title: f.title, zoom: f.zoom };
          if (gaps <= ok) return best;
        } catch (e) {
          if (signal?.aborted) throw e;
          lastErr = e;
        }
      }
    }
    if (best && best.gaps < 0.97) return best;
    throw lastErr ?? new Error(`No ${time} pass for this view`);
  })();
  cache.set(key, p);
  p.catch(() => cache.delete(key));
  return p;
}

/** The photo with a caption strip, as a JPEG file to download or share. */
export async function exportShot(shot: NightShot, pin?: PhotoPin | null): Promise<{ blob: Blob; name: string }> {
  const { canvas: src } = shot;
  const c = document.createElement("canvas");
  c.width = src.width;
  c.height = src.height;
  const ctx = c.getContext("2d")!;
  ctx.drawImage(src, 0, 0);
  const u = Math.max(1, c.width / 1200);
  if (pin) drawPin(ctx, pin.x * c.width, pin.y * c.height, pin.name, u);
  const g = ctx.createLinearGradient(0, c.height - 90 * u, 0, c.height);
  g.addColorStop(0, "rgba(0,0,0,0)");
  g.addColorStop(1, "rgba(0,0,0,0.75)");
  ctx.fillStyle = g;
  ctx.fillRect(0, c.height - 90 * u, c.width, 90 * u);
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#fff";
  ctx.font = `500 ${Math.round(20 * u)}px ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif`;
  const day = shot.time === "day";
  const close = shot.time === "close";
  ctx.fillText(`${shot.title} ${day || close ? "from orbit" : "at night"} · ${dayLabel(shot.day)}`, 24 * u, c.height - 44 * u);
  ctx.fillStyle = "rgba(255,255,255,0.7)";
  ctx.font = `${Math.round(12 * u)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.fillText(
    close
      ? `${shot.sat.toUpperCase()} · CONTAINS MODIFIED COPERNICUS SENTINEL DATA ${shot.day.slice(0, 4)}`
      : `${satLabel(shot.sat)} VIIRS ${day ? "TRUE COLOUR" : "DAY/NIGHT BAND"} · NASA GIBS / EOSDIS`,
    24 * u,
    c.height - 22 * u,
  );
  ctx.textAlign = "right";
  ctx.fillStyle = "#fff";
  ctx.font = `600 ${Math.round(14 * u)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.fillText("STORMWATCH.EARTH", c.width - 24 * u, c.height - 22 * u);
  const blob = await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("export failed"))), "image/jpeg", 0.92));
  return { blob, name: `stormwatch-${shot.time}-${slugify(shot.title, "earth")}-${shot.day}.jpg` };
}

/** A small pin with the place's name, as on screen: a ring and dot, the name in a dark tag beside it. */
function drawPin(ctx: CanvasRenderingContext2D, x: number, y: number, name: string, u: number) {
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.8)";
  ctx.shadowBlur = 6 * u;
  ctx.strokeStyle = "#ff7a1a";
  ctx.lineWidth = 1.6 * u;
  ctx.beginPath();
  ctx.arc(x, y, 7 * u, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = "#ffb27a";
  ctx.beginPath();
  ctx.arc(x, y, 2.6 * u, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;
  const label = name.toUpperCase();
  ctx.font = `600 ${Math.round(12 * u)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  const tw = ctx.measureText(label).width;
  const left = x + 14 * u + tw + 14 * u > ctx.canvas.width;
  const bx = left ? x - 14 * u - tw - 12 * u : x + 14 * u;
  ctx.fillStyle = "rgba(4,6,12,0.78)";
  ctx.fillRect(bx, y - 10 * u, tw + 12 * u, 20 * u);
  ctx.fillStyle = "#fff";
  ctx.textBaseline = "middle";
  ctx.fillText(label, bx + 6 * u, y + 0.5 * u);
  ctx.restore();
}
