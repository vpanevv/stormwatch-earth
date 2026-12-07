import { NextResponse, type NextRequest } from "next/server";
import { readLatLon } from "@/lib/server/http";
import { moonInfo } from "@/lib/server/moon";

/** GET /api/moon?lat=..&lon=..&tz=<UTC offset in seconds>: the Moon for a place (lib/server/moon.ts). */
export async function GET(req: NextRequest) {
  const params = req.nextUrl.searchParams;
  const p = readLatLon(params);
  const tz = Number(params.get("tz") ?? 0);
  if (!p || !Number.isFinite(tz) || Math.abs(tz) > 14 * 3600) {
    return NextResponse.json({ error: "lat and lon are required and must be in range; tz is the UTC offset in seconds" }, { status: 400 });
  }
  const info = await moonInfo(+p.lat.toFixed(2), +p.lon.toFixed(2), Math.round(tz));
  const ok = info.sources.length > 0;
  return NextResponse.json(info, {
    status: ok ? 200 : 502,
    // NASA's frame is hourly; a 30-minute cache keeps it within the hour it shows.
    headers: { "Cache-Control": ok ? "public, max-age=900, s-maxage=1800" : "no-store", "Netlify-Vary": "query=lat|lon|tz" },
  });
}
