import { NextResponse } from "next/server";
import { loadAurora } from "@/lib/server/swpc";
import { safeMessage } from "@/lib/server/stormHotspot";
import type { AuroraData } from "@/types/weather";

export const dynamic = "force-dynamic";

/** GET /api/aurora  →  NOAA's aurora forecast (OVATION, northern hemisphere) and the Kp index, refreshed every 5 minutes. */
export async function GET() {
  try {
    const body: AuroraData = await loadAurora();
    // The CDN may hand out a copy up to 30 minutes stale while it refreshes in the background: the landing's aurora
    // never waits on NOAA, and the app polls again within 5 minutes anyway.
    return NextResponse.json(body, { headers: { "Cache-Control": "public, max-age=120, s-maxage=300, stale-while-revalidate=1800" } });
  } catch (e) {
    console.error("[aurora]", safeMessage(e));
    const body: AuroraData = { available: false, reason: "upstream error" };
    return NextResponse.json({ ...body, detail: safeMessage(e) }, { headers: { "Cache-Control": "public, max-age=60" } });
  }
}
