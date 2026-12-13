import "server-only";
import { fetchJson } from "./http";
import type { AuroraData, KpPoint } from "@/types/weather";

/** NOAA Space Weather Prediction Center: public domain, no key. */
const SWPC = "https://services.swpc.noaa.gov";
/** OVATION refreshes every ~5 minutes. */
const REVALIDATE_S = 300;

type Ovation = { "Observation Time": string; "Forecast Time": string; coordinates: [number, number, number][] };
type Kp1m = { time_tag: string; kp_index: number; estimated_kp: number }[];
type KpForecast = { time_tag: string; kp: number; observed: string; noaa_scale: string | null }[];

const utc = (s: string) => Date.parse(s.endsWith("Z") ? s : `${s}Z`);

/** The northern hemisphere of OVATION's grid as `w` × `h` bytes (row = latitude 0…90°N, column = longitude 0…359°E). */
function packNorth(o: Ovation) {
  const w = 360, h = 91;
  const bytes = new Uint8Array(w * h);
  for (const [lon, lat, v] of o.coordinates) {
    if (lat < 0 || lat > 90) continue;
    const c = ((Math.round(lon) % 360) + 360) % 360;
    bytes[Math.round(lat) * w + c] = Math.max(0, Math.min(100, Math.round(v)));
  }
  return { width: w, height: h, data: Buffer.from(bytes).toString("base64") };
}

export async function loadAurora(): Promise<Extract<AuroraData, { available: true }>> {
  const [ovation, kp1m, kpf] = await Promise.all([
    fetchJson<Ovation>(`${SWPC}/json/ovation_aurora_latest.json`, { revalidate: REVALIDATE_S, timeoutMs: 12_000 }),
    fetchJson<Kp1m>(`${SWPC}/json/planetary_k_index_1m.json`, { revalidate: 60 }).catch(() => [] as Kp1m),
    fetchJson<KpForecast>(`${SWPC}/products/noaa-planetary-k-index-forecast.json`, { revalidate: REVALIDATE_S }),
  ]);
  const now = Date.now();
  const kp: KpPoint[] = kpf
    .map((r) => ({
      time: utc(r.time_tag),
      kp: Number(r.kp),
      kind: (r.observed === "observed" || r.observed === "estimated" ? r.observed : "predicted") as KpPoint["kind"],
      scale: r.noaa_scale || null,
    }))
    .filter((p) => Number.isFinite(p.time) && Number.isFinite(p.kp) && p.time >= now - 27 * 3_600_000);
  const last = kp1m.at(-1);
  // The 1-minute estimate when it's fresh and live, else the latest 3-hour slot that has started. (The 1-minute feed
  // sometimes flatlines at 0 while the 3-hour index is still running; a 0 there is treated as missing.)
  const fresh = last && now - utc(last.time_tag) < 30 * 60_000 && last.estimated_kp > 0;
  const slot = [...kp].reverse().find((p) => p.time <= now) ?? kp[0];
  return {
    available: true,
    source: "noaa-swpc",
    observed: utc(ovation["Observation Time"]),
    forecastFor: utc(ovation["Forecast Time"]),
    grid: packNorth(ovation),
    kpNow: fresh ? Math.round(last.estimated_kp * 100) / 100 : (slot?.kp ?? 0),
    kpNowTime: fresh ? utc(last.time_tag) : (slot?.time ?? now),
    kp,
    fetchedAt: now,
  };
}
