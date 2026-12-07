import { NextResponse, type NextRequest } from "next/server";
import { NASA_FRAME } from "@/lib/server/moon";

/**
 * GET /api/moon/image?u=<NASA Dial-A-Moon frame URL>: NASA's moon picture from this site's own address, so the
 * share card's canvas can use it (NASA's server only allows a few other sites). Only NASA's 730 px moon frames
 * are fetched; a frame never changes, so it is cached for a year.
 */
export async function GET(req: NextRequest) {
  const u = req.nextUrl.searchParams.get("u") ?? "";
  if (!NASA_FRAME.test(u) || !u.startsWith("https://")) return NextResponse.json({ error: "not a NASA moon frame" }, { status: 400 });
  try {
    const r = await fetch(u, { signal: AbortSignal.timeout(8000), next: { revalidate: 31_536_000 } });
    if (!r.ok) return NextResponse.json({ error: `NASA responded ${r.status}` }, { status: 502 });
    return new NextResponse(await r.arrayBuffer(), {
      headers: { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=31536000, immutable", "Netlify-Vary": "query=u" },
    });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "fetch failed" }, { status: 502 });
  }
}
