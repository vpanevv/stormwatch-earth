/**
 * Worked out in the browser, for the moon's name and as the fallback when /api/moon (NASA + USNO) can't answer.
 * The Moon's real phase for a moment: how much of it is lit, whether it is waxing or waning, its name, and when the
 * next full and new moons come. Meeus, Astronomical Algorithms (2nd ed.), ch. 48: the phase angle from the Sun's and
 * Moon's mean anomalies and elongation with the six largest periodic terms, good to ~0.2 % of the lit fraction and
 * ~15 minutes on the times of full and new moon. No network, no API.
 *
 * And its picture (moonSvg): the disc with its seas, lit exactly that much, the dark side faintly visible. Seen from
 * the southern hemisphere the Moon is upside down, so the lit side of a waxing moon is on the left there.
 */

const DEG = Math.PI / 180;
const SYNODIC_DAYS = 29.530588853;
const J2000 = Date.UTC(2000, 0, 1, 12);

export type MoonPhaseName =
  | "New moon"
  | "Waxing crescent"
  | "First quarter"
  | "Waxing gibbous"
  | "Full moon"
  | "Waning gibbous"
  | "Last quarter"
  | "Waning crescent";

export type MoonPhase = {
  /** Lit fraction of the disc, 0…1. */
  illumination: number;
  waxing: boolean;
  /** Sun–Moon elongation as the Moon moves round: 0 new, 90 first quarter, 180 full, 270 last quarter. */
  elongation: number;
  /** Days since new moon. */
  age: number;
  name: MoonPhaseName;
  nextFull: number;
  nextNew: number;
};

/** Sun–Moon elongation (degrees, 0…360, growing through the month) at a time. */
function elongationAt(t: number) {
  const T = (t - J2000) / (86_400_000 * 36525);
  const D = (297.8501921 + 445267.1114034 * T) % 360;
  const M = (357.5291092 + 35999.0502909 * T) % 360;
  const Mp = (134.9633964 + 477198.8675055 * T) % 360;
  const s = (x: number) => Math.sin(x * DEG);
  // Phase angle i (Meeus 48.4): 0 at full moon, 180 at new moon.
  const i = 180 - D - 6.289 * s(Mp) + 2.1 * s(M) - 1.274 * s(2 * D - Mp) - 0.658 * s(2 * D) - 0.214 * s(2 * Mp) - 0.11 * s(D);
  return (((180 - i) % 360) + 360) % 360;
}

/** The next time after `t` the elongation reaches `target` degrees (Newton steps on the mean rate). */
function nextTime(t: number, target: number): number {
  const rate = 360 / SYNODIC_DAYS; // degrees a day
  let x = t + ((((target - elongationAt(t)) % 360) + 360) % 360) / rate * 86_400_000;
  for (let k = 0; k < 5; k++) {
    const d = ((target - elongationAt(x) + 540) % 360) - 180; // −180…180
    x += (d / rate) * 86_400_000;
    if (Math.abs(d) < 1e-4) break;
  }
  // A crossing that has only just happened (within the last minutes) is not "next".
  return x <= t ? nextTime(t + 86_400_000, target) : x;
}

/** Within this many degrees of an exact phase (~14 hours), the day is named after it. */
const EXACT = 7;

export function moonPhase(t = Date.now()): MoonPhase {
  const e = elongationAt(t);
  const illumination = (1 - Math.cos(e * DEG)) / 2;
  const waxing = e < 180;
  const near = (a: number) => Math.abs(((e - a + 540) % 360) - 180) <= EXACT;
  const name: MoonPhaseName = near(0)
    ? "New moon"
    : near(180)
      ? "Full moon"
      : near(90)
        ? "First quarter"
        : near(270)
          ? "Last quarter"
          : e < 90
            ? "Waxing crescent"
            : e < 180
              ? "Waxing gibbous"
              : e < 270
                ? "Waning gibbous"
                : "Waning crescent";
  return { illumination, waxing, elongation: e, age: (e / 360) * SYNODIC_DAYS, name, nextFull: nextTime(t, 180), nextNew: nextTime(t, 0) };
}

/** The lit part of the unit disc (north up, as seen from the northern hemisphere), as an SVG path. */
export function litPath(p: Pick<MoonPhase, "illumination" | "waxing">) {
  const k = p.illumination;
  const rx = Math.abs(1 - 2 * k).toFixed(4);
  // Right half for a waxing moon, left half waning; the terminator is half an ellipse back to the top, bulging
  // toward the lit side for a crescent and away from it for a gibbous moon.
  return p.waxing ? `M0,-1 A1,1 0 0 1 0,1 A${rx},1 0 0 ${k < 0.5 ? 0 : 1} 0,-1Z` : `M0,-1 A1,1 0 0 0 0,1 A${rx},1 0 0 ${k < 0.5 ? 1 : 0} 0,-1Z`;
}

/**
 * The near side's large dark seas, roughly where they are (unit disc, north up, east of the Moon's sky on the
 * right as seen from Earth's north): Imbrium, Serenitatis, Tranquillitatis, Crisium, Procellarum, Nubium,
 * Fecunditatis, Frigoris, Nectaris, Humorum.
 */
const MARIA: [number, number, number, number][] = [
  [-0.3, -0.36, 0.24, 0.2],
  [0.17, -0.36, 0.14, 0.13],
  [0.3, -0.06, 0.17, 0.14],
  [0.64, -0.26, 0.1, 0.09],
  [-0.56, -0.02, 0.2, 0.38],
  [-0.16, 0.36, 0.15, 0.11],
  [0.53, 0.16, 0.1, 0.13],
  [0.02, -0.68, 0.4, 0.07],
  [0.36, 0.33, 0.08, 0.08],
  [-0.48, 0.4, 0.08, 0.08],
];

/**
 * The moon icon as a standalone SVG: the whole disc faintly (earthshine), the lit part bright with its seas, upside
 * down for the southern hemisphere. `id` keeps the gradient and clip ids unique when several are on one page.
 */
export function moonSvg(p: Pick<MoonPhase, "illumination" | "waxing">, opts: { size?: number; south?: boolean; id?: string } = {}) {
  const { size = 24, south = false, id = "moon" } = opts;
  const seas = MARIA.map(([x, y, rx, ry]) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}"/>`).join("");
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="-1.04 -1.04 2.08 2.08">` +
    `<defs>` +
    `<radialGradient id="${id}-g" cx="-0.3" cy="-0.3" r="1.5" gradientUnits="userSpaceOnUse">` +
    `<stop offset="0" stop-color="#f6f3ea"/><stop offset="0.6" stop-color="#d7d2c6"/><stop offset="1" stop-color="#a29d92"/>` +
    `</radialGradient>` +
    `<clipPath id="${id}-c"><path d="${litPath(p)}"/></clipPath>` +
    `<clipPath id="${id}-d"><circle r="1"/></clipPath>` +
    `<filter id="${id}-b" x="-1" y="-1" width="2" height="2"><feGaussianBlur stdDeviation="0.06"/></filter>` +
    `</defs>` +
    `<g${south ? ' transform="rotate(180)"' : ""}>` +
    `<circle r="1" fill="#262a31"/>` +
    `<g clip-path="url(#${id}-d)"><g fill="#1f2228" filter="url(#${id}-b)">${seas}</g></g>` +
    `<g clip-path="url(#${id}-c)"><circle r="1" fill="url(#${id}-g)"/>` +
    `<g clip-path="url(#${id}-d)"><g fill="#7f7c76" fill-opacity="0.5" filter="url(#${id}-b)">${seas}</g></g>` +
    `<circle cx="-0.14" cy="0.7" r="0.045" fill="#fbf9f3" fill-opacity="0.85"/></g>` +
    `<circle r="0.99" fill="none" stroke="#ffffff" stroke-opacity="0.18" stroke-width="0.03"/>` +
    `</g></svg>`
  );
}

/** "74%" with "<1%" and ">99%" at the ends, so a sliver never reads 0 % and a full moon never 100 % too early. */
export function litLabel(k: number) {
  const pc = k * 100;
  return pc > 0 && pc < 1 ? "<1%" : pc > 99 && pc < 100 ? ">99%" : `${Math.round(pc)}%`;
}

/** The next full or new moon, whichever comes first. */
export function nextMoonEvent(p: MoonPhase): { kind: "Full moon" | "New moon"; time: number } {
  return p.nextFull < p.nextNew ? { kind: "Full moon", time: p.nextFull } : { kind: "New moon", time: p.nextNew };
}

/**
 * Where the Moon stands in a place's sky, and how it is turned there. NASA's picture has the sky's north up; an
 * observer sees it with their zenith up, turned by the parallactic angle (Meeus 14.1): a crescent lies on its back
 * near the equator, leans at mid-latitudes and is upside down in the far south, and the angle changes through the
 * night. Geocentric J2000 position from NASA's frame for the hour; good to about a degree, plenty for a picture.
 */
export function moonInSky(lat: number, lon: number, raHours: number, decDeg: number, t = Date.now()) {
  const jd = t / 86_400_000 + 2440587.5;
  const gmst = (280.46061837 + 360.98564736629 * (jd - 2451545)) % 360;
  const H = (gmst + lon - raHours * 15) * DEG; // hour angle, west positive
  const phi = lat * DEG, dec = decDeg * DEG;
  const q = Math.atan2(Math.sin(H), Math.tan(phi) * Math.cos(dec) - Math.sin(dec) * Math.cos(H)) / DEG;
  const alt = Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H)) / DEG;
  // Azimuth from north, clockwise.
  const az = (Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(dec) * Math.cos(phi)) / DEG + 180 + 360) % 360;
  return { parallactic: q, altitude: alt, azimuth: az };
}

const POINTS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
export const compassPoint = (az: number) => POINTS[Math.round(az / 45) % 8];
