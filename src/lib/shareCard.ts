"use client";

import type { Place, WeatherBundle } from "@/types/weather";
import { codeGlyph, describeCode } from "@/lib/weatherCodes";
import { compass, formatLat, formatLon } from "@/lib/geo";
import { fmtDate, fmtDay, fmtTime } from "@/lib/format";
import { nextSunEvent } from "@/lib/sun";
import { litLabel, moonInSky, moonPhase, moonSvg } from "@/lib/moon";
import { fetchMoon, phaseLabel } from "@/lib/moonClient";
import { notable, type AuroraOutlook } from "@/lib/aurora";

export const CARD_W = 1200;
export const CARD_H = 630;
const SCALE = 2;
const HALF_KM = 160;

export type OrbitImage = { img: HTMLImageElement; label: string; credit: string; halfKm: number };

const GIBS = "https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi";

function gibsUrl(layer: string, time: string, lat: number, lon: number, px: number) {
  const dLat = HALF_KM / 110.57;
  const dLon = HALF_KM / (111.32 * Math.max(0.05, Math.cos((lat * Math.PI) / 180)));
  const q = new URLSearchParams({
    SERVICE: "WMS",
    REQUEST: "GetMap",
    VERSION: "1.3.0",
    LAYERS: layer,
    STYLES: "",
    FORMAT: "image/jpeg",
    CRS: "EPSG:4326",
    BBOX: [lat - dLat, lon - dLon, lat + dLat, lon + dLon].map((v) => v.toFixed(4)).join(","),
    WIDTH: String(px),
    HEIGHT: String(px),
    TIME: time,
  });
  return `${GIBS}?${q}`;
}

/** The app icon (scripts/build-icons.mjs), same origin so the canvas stays exportable. */
const APP_ICON = "/brand/icon-192.png";

function loadImage(url: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("image failed"));
    img.src = url;
  });
}

/** Share of near-black pixels: daily swaths leave gaps, which we'd rather not put on a card. */
function gapFraction(img: HTMLImageElement) {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, 64, 64);
  const d = ctx.getImageData(0, 0, 64, 64).data;
  let dark = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] < 24) dark++;
  return dark / (64 * 64);
}

/** Mean brightness (0–255) of an image: a Day/Night Band tile over a place in daylight comes back black. */
function meanLuma(img: HTMLImageElement) {
  const c = document.createElement("canvas");
  c.width = c.height = 32;
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, 32, 32);
  const d = ctx.getImageData(0, 0, 32, 32).data;
  let sum = 0;
  for (let i = 0; i < d.length; i += 4) sum += (d[i] + d[i + 1] + d[i + 2]) / 3;
  return sum / (32 * 32);
}

/**
 * The most recent complete true-colour look at the place from NASA GIBS: yesterday's VIIRS (NOAA-20, then
 * Suomi NPP), falling back to the Blue Marble composite when the swaths have gaps.
 */
export async function loadOrbitImage(place: Place, night = false): Promise<OrbitImage | null> {
  const y = new Date(Date.now() - 86_400_000);
  const day = y.toISOString().slice(0, 10);
  const label = `${fmtDate(y.getTime()).toUpperCase()}`;
  // For an aurora card: last night from orbit (VIIRS Day/Night Band), when the place was in the dark.
  if (night) {
    for (const sat of ["NOAA20", "NOAA21"]) {
      try {
        const img = await loadImage(gibsUrl(`VIIRS_${sat}_DayNightBand_At_Sensor_Radiance`, day, place.lat, place.lon, 1024));
        if (meanLuma(img) > 6) return { img, label: `NIGHT FROM ORBIT · ${label} · ${sat.replace("NOAA", "NOAA-")} VIIRS`, credit: "NASA GIBS / EOSDIS", halfKm: HALF_KM };
      } catch {
        /* try the next source */
      }
    }
  }
  const tries: [string, string, string, string][] = [
    ["VIIRS_NOAA20_CorrectedReflectance_TrueColor", day, `FROM ORBIT · ${label} · NOAA-20 VIIRS`, "NASA GIBS / EOSDIS"],
    ["VIIRS_SNPP_CorrectedReflectance_TrueColor", day, `FROM ORBIT · ${label} · SUOMI NPP VIIRS`, "NASA GIBS / EOSDIS"],
    ["BlueMarble_NextGeneration", "2004-08-01", "BLUE MARBLE · NASA", "NASA GIBS / EOSDIS"],
  ];
  for (const [layer, time, lab, credit] of tries) {
    try {
      const img = await loadImage(gibsUrl(layer, time, place.lat, place.lon, 1024));
      if (layer.startsWith("VIIRS") && gapFraction(img) > 0.12) continue;
      return { img, label: lab, credit, halfKm: HALF_KM };
    } catch {
      /* try the next source */
    }
  }
  return null;
}

function fontFamilies() {
  const probe = document.createElement("span");
  probe.className = "font-mono";
  document.body.appendChild(probe);
  const mono = getComputedStyle(probe).fontFamily;
  probe.remove();
  return { sans: getComputedStyle(document.body).fontFamily, mono };
}

function tracked(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, spacing: number, align: "left" | "right" = "left") {
  // Canvas letterSpacing is supported in modern Chromium/Safari; fall back silently elsewhere.
  (ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = `${spacing}px`;
  ctx.textAlign = align;
  ctx.fillText(text, x, y);
  (ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = "0px";
  ctx.textAlign = "left";
}

export function headline(place: Place, w: WeatherBundle) {
  return `${Math.round(w.current.temperature)}° · ${describeCode(w.current.weatherCode).toLowerCase()}`;
}

/** One-line summary of what's coming, used on the card and in the share text. */
export function outlook(w: WeatherBundle) {
  const days = w.daily.slice(0, 5);
  const snowDay = days.filter((d) => d.snowfallSum >= 0.5).sort((a, b) => b.snowfallSum - a.snowfallSum)[0];
  if (snowDay) return `❄ ${snowDay.snowfallSum.toFixed(1)} cm of snow ${snowDay === w.daily[0] ? "today" : `on ${fmtDay(snowDay.time + 43_200_000, w.utcOffsetSeconds)}`}`;
  const wet = days.filter((d) => d.precipSum >= 2).sort((a, b) => b.precipSum - a.precipSum)[0];
  if (wet) return `☂ ${wet.precipSum.toFixed(0)} mm of rain ${wet === w.daily[0] ? "today" : `on ${fmtDay(wet.time + 43_200_000, w.utcOffsetSeconds)}`}`;
  const hot = Math.max(...days.map((d) => d.tMax));
  return `Dry week ahead · highs up to ${Math.round(hot)}°`;
}

/** The aurora card's headline for a verdict worth sharing. */
export function auroraHeadline(o: AuroraOutlook) {
  return o.level === "now" ? "Northern lights now" : o.level === "great" ? "Northern lights tonight" : o.level === "good" ? "Good aurora chance" : "Aurora possible tonight";
}

/**
 * The card: the place from orbit on the left, the forecast on the right. With an aurora verdict worth sharing
 * (`notable`), the northern lights lead: their headline in aurora green, Kp / chance / cloud / Moon as the stats.
 */
export async function renderShareCard(place: Place, w: WeatherBundle, orbit: OrbitImage | null, aurora: AuroraOutlook | null = null): Promise<HTMLCanvasElement> {
  const au = notable(aurora) ? aurora : null;
  await document.fonts.ready;
  const { sans, mono } = fontFamilies();
  const c = document.createElement("canvas");
  c.width = CARD_W * SCALE;
  c.height = CARD_H * SCALE;
  const ctx = c.getContext("2d")!;
  ctx.scale(SCALE, SCALE);
  ctx.textBaseline = "alphabetic";

  const INK = "#07090c", BONE = "#ece8e0", MUTE = "#c9cfd6", FAINT = "#929ba6", LINE = "rgba(255,255,255,0.12)";
  const ACCENT = au ? "#5cf2a6" : "#ff7a1a";
  ctx.fillStyle = INK;
  ctx.fillRect(0, 0, CARD_W, CARD_H);

  // ── left: the place from orbit
  const S = CARD_H;
  if (orbit) {
    ctx.drawImage(orbit.img, 0, 0, S, S);
    const g = ctx.createLinearGradient(0, 0, 0, S);
    g.addColorStop(0, "rgba(7,9,12,0.35)");
    g.addColorStop(0.25, "rgba(7,9,12,0)");
    g.addColorStop(0.8, "rgba(7,9,12,0)");
    g.addColorStop(1, "rgba(7,9,12,0.45)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
  } else {
    ctx.fillStyle = "#0d1117";
    ctx.fillRect(0, 0, S, S);
  }
  // reticle
  const cx = S / 2, cy = S / 2;
  ctx.strokeStyle = ACCENT;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, 24, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    ctx.moveTo(cx + dx * 30, cy + dy * 30);
    ctx.lineTo(cx + dx * 46, cy + dy * 46);
  }
  ctx.stroke();
  ctx.fillStyle = ACCENT;
  ctx.beginPath();
  ctx.arc(cx, cy, 3.5, 0, Math.PI * 2);
  ctx.fill();

  const chip = (text: string, x: number, y: number, align: "left" | "right" = "left") => {
    ctx.font = `400 12px ${mono}`;
    (ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = "1.6px";
    const wdt = ctx.measureText(text).width + 20;
    const x0 = align === "left" ? x : x - wdt;
    ctx.fillStyle = "rgba(7,9,12,0.78)";
    ctx.fillRect(x0, y - 18, wdt, 28);
    ctx.fillStyle = BONE;
    ctx.fillText(text, x0 + 10, y + 1);
    (ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = "0px";
  };
  chip(orbit?.label ?? "NO IMAGE", 24, 40);
  if (orbit) {
    // scale bar: 50 km
    const kmPerPx = (2 * orbit.halfKm) / S;
    const bar = 50 / kmPerPx;
    ctx.fillStyle = "rgba(7,9,12,0.78)";
    ctx.fillRect(S - 24 - bar - 74, 22, bar + 74, 28);
    ctx.strokeStyle = BONE;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    const bx = S - 24 - bar - 64;
    ctx.moveTo(bx, 36);
    ctx.lineTo(bx + bar, 36);
    ctx.moveTo(bx, 31);
    ctx.lineTo(bx, 41);
    ctx.moveTo(bx + bar, 31);
    ctx.lineTo(bx + bar, 41);
    ctx.stroke();
    ctx.fillStyle = BONE;
    ctx.font = `400 12px ${mono}`;
    ctx.fillText("50 km", bx + bar + 10, 41);
    chip(orbit.credit.toUpperCase(), 24, S - 28);
  }
  // Tonight's moon, bottom right of the picture: NASA's picture of it for this hour (as seen from the place's
  // hemisphere), how much is lit, and the next new or full moon (USNO). Drawn in the browser if those can't be had.
  {
    const info = await fetchMoon(place.lat, place.lon, w.utcOffsetSeconds);
    const local = moonPhase();
    const lit = info?.nasa?.illumination ?? local.illumination;
    const nasaImg = info?.nasa?.image ?? null; // celestial north up, turned to this place's sky below
    const tilt = info?.nasa ? moonInSky(place.lat, place.lon, info.nasa.ra, info.nasa.dec).parallactic : 0;
    const icon =
      (nasaImg && (await loadImage(nasaImg).catch(() => null))) ||
      (await loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(moonSvg(local, { size: 128, south: place.lat < 0, id: "card" }))}`).catch(() => null));
    const ev = info?.phases?.find((p) => p.phase === "New Moon" || p.phase === "Full Moon");
    const line1 = `${local.name.toUpperCase()} · ${litLabel(lit)}`;
    const line2 = ev ? `${phaseLabel(ev.phase).toUpperCase()} ${fmtDate(ev.time, w.utcOffsetSeconds).toUpperCase()}` : `${local.age.toFixed(1)} DAYS OLD`;
    const spacing = (v: string) => ((ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = v);
    ctx.font = `400 12px ${mono}`;
    spacing("1.6px");
    const w1 = ctx.measureText(line1).width;
    ctx.font = `400 11px ${mono}`;
    spacing("1.4px");
    const w2 = ctx.measureText(line2).width;
    const M = 44; // moon size
    const iw = icon ? M + 12 : 0;
    const H = 58;
    const wdt = 8 + iw + Math.max(w1, w2) + 12;
    const x0 = S - 24 - wdt, y0 = S - 18 - H;
    ctx.fillStyle = "rgba(7,9,12,0.82)";
    ctx.fillRect(x0, y0, wdt, H);
    if (icon) {
      ctx.save();
      const mx = x0 + 8 + M / 2, my = y0 + H / 2;
      if (nasaImg && icon.naturalWidth > 200) {
        // NASA's frame: the Moon on black, filling 84–96 % of it. Clip to the frame's circle (no black corners) and
        // turn it the way it stands in this place's sky now.
        ctx.beginPath();
        ctx.arc(mx, my, M / 2, 0, Math.PI * 2);
        ctx.clip();
        ctx.translate(mx, my);
        ctx.rotate((tilt * Math.PI) / 180);
        ctx.drawImage(icon, -M / 2, -M / 2, M, M);
      } else ctx.drawImage(icon, mx - M / 2, my - M / 2, M, M);
      ctx.restore();
    }
    ctx.fillStyle = BONE;
    ctx.font = `400 12px ${mono}`;
    spacing("1.6px");
    ctx.fillText(line1, x0 + 8 + iw, y0 + 25);
    ctx.fillStyle = MUTE;
    ctx.font = `400 11px ${mono}`;
    spacing("1.4px");
    ctx.fillText(line2, x0 + 8 + iw, y0 + 43);
    spacing("0px");
  }
  ctx.strokeStyle = LINE;
  ctx.lineWidth = 1;
  ctx.strokeRect(0.5, 0.5, S - 1, S - 1);

  // ── right: the forecast
  const X = S + 48, R = CARD_W - 48;
  // App icon + wordmark
  const mark = await loadImage(APP_ICON).catch(() => null);
  const WX = mark ? X + 48 : X;
  if (mark) ctx.drawImage(mark, X, 44, 38, 38);
  ctx.fillStyle = BONE;
  ctx.font = `300 28px ${sans}`;
  ctx.fillText("StormWatch", WX, 74);
  const wm = ctx.measureText("StormWatch").width;
  ctx.fillStyle = ACCENT;
  ctx.fillText(".", WX + wm + 1, 74);
  ctx.fillStyle = MUTE;
  ctx.font = `400 12px ${mono}`;
  tracked(ctx, `${fmtDate(Date.now(), w.utcOffsetSeconds).toUpperCase()} · ${fmtTime(Date.now(), w.utcOffsetSeconds)} LOCAL`, R, 72, 1.6, "right");
  ctx.fillStyle = LINE;
  ctx.fillRect(X, 100, R - X, 1);

  // headline (shrinks to fit long names)
  const maxW = R - X;
  let size = 64;
  ctx.font = `300 ${size}px ${sans}`;
  const h1 = au ? auroraHeadline(au) : headline(place, w);
  while (ctx.measureText(h1).width > maxW && size > 34) ctx.font = `300 ${(size -= 2)}px ${sans}`;
  ctx.fillStyle = BONE;
  ctx.fillText(h1, X - 3, 172);
  let size2 = 52;
  const h2 = `in ${place.name}.`;
  ctx.font = `300 ${size2}px ${sans}`;
  while (ctx.measureText(h2).width > maxW && size2 > 28) ctx.font = `300 ${(size2 -= 2)}px ${sans}`;
  ctx.fillStyle = ACCENT;
  ctx.fillText(h2, X - 2, 234);

  const today = w.daily[0];
  ctx.fillStyle = MUTE;
  ctx.font = `400 17px ${sans}`;
  const kp1 = (k: number) => (Math.round(k * 10) / 10).toString();
  const sub = (
    au
      ? [`${Math.round(w.current.temperature)}° · ${describeCode(w.current.weatherCode).toLowerCase()}`, `Kp ${kp1(au.kpTonight)} forecast`, au.best !== null ? `best ${fmtTime(au.best, w.utcOffsetSeconds)}` : ""]
      : [`Feels ${Math.round(w.current.feelsLike)}°`, today ? `H ${Math.round(today.tMax)}° L ${Math.round(today.tMin)}°` : "", place.context ?? ""]
  )
    .filter(Boolean)
    .join("  ·  ");
  ctx.fillText(sub.length > 60 ? sub.slice(0, 58) + "…" : sub, X, 270);
  // Outlook on the left, the next sun event (local time) on the right of the same row.
  const sunEv = nextSunEvent(w.daily, w.current.isDay);
  let sunW = 0;
  if (sunEv) {
    const rise = sunEv.kind === "sunrise" || sunEv.kind === "polar-night";
    const label = sunEv.kind === "sunrise" || sunEv.kind === "sunset" ? sunEv.kind.toUpperCase() : sunEv.kind === "polar-day" ? "MIDNIGHT SUN" : "POLAR NIGHT";
    const time = sunEv.kind === "sunrise" || sunEv.kind === "sunset" ? fmtTime(sunEv.time, w.utcOffsetSeconds) : "";
    ctx.font = `500 19px ${mono}`;
    const tw = time ? ctx.measureText(time).width : 0;
    ctx.font = `400 12px ${mono}`;
    const lw = trackedWidth(ctx, label, 1.6);
    sunW = 26 + 8 + lw + (time ? 10 + tw : 0);
    let x = R - sunW;
    drawSunIcon(ctx, x, 300 - 6, rise, rise ? "#fde68a" : ACCENT);
    x += 34;
    ctx.fillStyle = MUTE;
    ctx.font = `400 12px ${mono}`;
    tracked(ctx, label, x, 299, 1.6);
    if (time) {
      ctx.fillStyle = BONE;
      ctx.font = `500 19px ${mono}`;
      ctx.fillText(time, x + lw + 10, 301);
    }
  }
  ctx.fillStyle = "#e3e8ee";
  ctx.font = `400 17px ${sans}`;
  let look = au?.dark ? `Dark ${fmtTime(au.dark.start, w.utcOffsetSeconds)}–${fmtTime(au.dark.end, w.utcOffsetSeconds)} · look ${au.look}` : outlook(w);
  const room = R - X - (sunW ? sunW + 24 : 0);
  while (look.length > 4 && ctx.measureText(look).width > room) look = look.slice(0, -2).trimEnd() + "…";
  ctx.fillText(look, X, 300);

  // stats
  const next24 = w.hourly.filter((h) => h.time > Date.now() && h.time <= Date.now() + 86_400_000);
  const rain24 = next24.reduce((s, h) => s + Math.max(0, h.precipitation - h.snowfall), 0);
  const snow24 = next24.reduce((s, h) => s + h.snowfall, 0);
  const stats: [string, string, string][] = au
    ? [
        ["AURORA", `${au.score}`, "/100"],
        ["KP TONIGHT", kp1(au.kpTonight), au.need.horizon > 0 ? `needs ${kp1(au.need.horizon)}` : ""],
        ["CLOUD", `${Math.round(au.cloud ?? w.current.cloudCover)}`, "%"],
        ["MOON", `${Math.round(au.moon * 100)}`, "% lit"],
      ]
    : [
        ["RAIN 24H", `${rain24.toFixed(1)}`, "mm"],
        ["SNOW 24H", `${snow24.toFixed(1)}`, "cm"],
        ["WIND", `${Math.round(w.current.windSpeed)}`, `km/h ${compass(w.current.windDirection)}`],
        ["CLOUD", `${Math.round(w.current.cloudCover)}`, "%"],
      ];
  const colW = (R - X) / 4;
  ctx.fillStyle = LINE;
  ctx.fillRect(X, 326, R - X, 1);
  stats.forEach(([label, value, unit], i) => {
    const x = X + i * colW;
    if (i) {
      ctx.fillStyle = LINE;
      ctx.fillRect(x - 10, 340, 1, 58);
    }
    ctx.fillStyle = FAINT;
    ctx.font = `400 11px ${mono}`;
    tracked(ctx, label, x, 352, 1.4);
    ctx.fillStyle = BONE;
    ctx.font = `300 30px ${mono}`;
    ctx.fillText(value, x, 390);
    const vw = ctx.measureText(value).width;
    ctx.fillStyle = MUTE;
    ctx.font = `400 12px ${mono}`;
    ctx.fillText(unit, x + vw + 6, 390);
  });
  ctx.fillStyle = LINE;
  ctx.fillRect(X, 414, R - X, 1);

  // 5-day strip
  const days = w.daily.slice(0, 5);
  const dw = (R - X) / days.length;
  days.forEach((d, i) => {
    const x = X + i * dw;
    const mid = d.time + 43_200_000;
    ctx.fillStyle = i === 0 ? ACCENT : MUTE;
    ctx.font = `400 11px ${mono}`;
    tracked(ctx, i === 0 ? "TODAY" : fmtDay(mid, w.utcOffsetSeconds).toUpperCase(), x, 446, 1.4);
    ctx.font = `26px ${sans}`;
    ctx.fillStyle = d.snowfallSum > 0 ? "#dfeaff" : "#ffb27a";
    ctx.fillText(codeGlyph(d.weatherCode), x, 486);
    ctx.fillStyle = BONE;
    ctx.font = `300 20px ${sans}`;
    const hi = `${Math.round(d.tMax)}°`;
    ctx.fillText(hi, x, 520);
    const hw = ctx.measureText(hi).width;
    ctx.fillStyle = MUTE;
    ctx.font = `300 15px ${sans}`;
    ctx.fillText(`${Math.round(d.tMin)}°`, x + hw + 6, 520);
    ctx.font = `400 11px ${mono}`;
    if (d.snowfallSum > 0) {
      ctx.fillStyle = "#cfe0ff";
      ctx.fillText(`❄ ${d.snowfallSum.toFixed(1)}cm`, x, 544);
    } else {
      ctx.fillStyle = d.precipProbMax >= 50 ? "#7cc0ff" : FAINT;
      // Columns are ~100 px: show the amount when it rains, otherwise the chance.
      ctx.fillText(d.precipSum >= 0.1 ? `☂ ${d.precipSum.toFixed(1)}mm` : `☂ ${Math.round(d.precipProbMax)}%`, x, 544);
    }
  });

  ctx.fillStyle = LINE;
  ctx.fillRect(X, 574, R - X, 1);
  ctx.fillStyle = MUTE;
  ctx.font = `400 11px ${mono}`;
  tracked(ctx, au ? "STORMWATCH EARTH · AURORA DATA: NOAA SWPC" : "STORMWATCH EARTH · LIVE WEATHER FROM ORBIT", X, 602, 1.4);
  tracked(ctx, `${formatLat(place.lat, 2)} ${formatLon(place.lon, 2)}`, R, 602, 1.4, "right");

  ctx.strokeStyle = LINE;
  ctx.strokeRect(0.5, 0.5, CARD_W - 1, CARD_H - 1);
  return c;
}

export function shareLink(place: Place) {
  const u = new URL(window.location.origin + window.location.pathname);
  u.searchParams.set("q", `${place.lat.toFixed(4)},${place.lon.toFixed(4)}`);
  u.searchParams.set("n", place.name);
  if (place.context) u.searchParams.set("c", place.context);
  return u.toString();
}

/** The post text. `moonLit` is NASA's lit fraction when the share card has it. */
export function shareText(place: Place, w: WeatherBundle, moonLit?: number, aurora: AuroraOutlook | null = null) {
  const ev = nextSunEvent(w.daily, w.current.isDay);
  const sun =
    ev && (ev.kind === "sunrise" || ev.kind === "sunset")
      ? ` ${ev.kind === "sunrise" ? "Sunrise" : "Sunset"} at ${fmtTime(ev.time, w.utcOffsetSeconds)}.`
      : ev?.kind === "polar-night"
        ? " Polar night."
        : ev?.kind === "polar-day"
          ? " Midnight sun."
          : "";
  const moon = moonPhase();
  const moonLine = ` ${/moon$/.test(moon.name) ? moon.name : `${moon.name} moon`}, ${litLabel(moonLit ?? moon.illumination)} lit.`;
  const lights = notable(aurora)
    ? `${auroraHeadline(aurora!)} in ${place.name}: ${aurora!.score}/100, Kp ${(Math.round(aurora!.kpTonight * 10) / 10).toString()} forecast${aurora!.best !== null ? `, best around ${fmtTime(aurora!.best, w.utcOffsetSeconds)}` : ""}, look ${aurora!.look}. `
    : "";
  return `${lights}${Math.round(w.current.temperature)}° and ${describeCode(w.current.weatherCode).toLowerCase()} in ${place.name} right now. ${outlook(w)}.${sun}${moonLine}`;
}

export function cardFileName(place: Place) {
  const slug = place.name.toLowerCase().normalize("NFD").replace(/[^\w]+/g, "-").replace(/^-|-$/g, "") || "place";
  return `stormwatch-${slug}-${new Date().toISOString().slice(0, 10)}.png`;
}

/** Width of tracked (letter-spaced) text as `tracked` draws it. */
function trackedWidth(ctx: CanvasRenderingContext2D, text: string, spacing: number) {
  return ctx.measureText(text).width + spacing * Math.max(0, text.length - 1);
}

/** The sunrise/sunset icon (ui/icons.tsx SunHorizon) drawn on the card: 26 px wide, centred on y. */
function drawSunIcon(ctx: CanvasRenderingContext2D, x: number, y: number, up: boolean, color: string) {
  const k = 26 / 24;
  ctx.save();
  ctx.translate(x, y - 13);
  ctx.scale(k, k);
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.6;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.arc(12, 17, 5, Math.PI, 0); // the sun on the horizon
  ctx.moveTo(3, 17); ctx.lineTo(21, 17);
  ctx.moveTo(5, 21); ctx.lineTo(19, 21);
  ctx.moveTo(12, 7); ctx.lineTo(12, 8.5);
  ctx.moveTo(5.6, 10.6); ctx.lineTo(6.7, 11.7);
  ctx.moveTo(18.4, 10.6); ctx.lineTo(17.3, 11.7);
  ctx.moveTo(3.5, 14); ctx.lineTo(5, 14);
  ctx.moveTo(20.5, 14); ctx.lineTo(19, 14);
  ctx.moveTo(12, 2); ctx.lineTo(12, 6);
  if (up) { ctx.moveTo(10.2, 3.8); ctx.lineTo(12, 2); ctx.lineTo(13.8, 3.8); }
  else { ctx.moveTo(10.2, 4.2); ctx.lineTo(12, 6); ctx.lineTo(13.8, 4.2); }
  ctx.stroke();
  ctx.restore();
}
