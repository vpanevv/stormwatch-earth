import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import og from "./og-view.json";

/**
 * The link preview (Facebook, LinkedIn, X, Slack, iMessage…): 1200×630, rendered once at build time.
 * The landing page's headline in its own type (Instrument Sans semibold at 78% width, "live" in Instrument Serif
 * italic) over the real planet rising from the bottom edge, its upper half showing (scripts/render-og-globe.mjs
 * renders it from the app's Earth textures, since crawlers can't run WebGL).
 *
 * The renderer here can't read variable fonts, so src/assets/og holds a static cut of Instrument Sans (OFL) at the
 * headline's weight and width, made with fontTools:
 *   instantiateVariableFont(instrument-sans-latin-wdth-normal.woff2, { wdth: 78, wght: 600 })
 */
export const alt = "StormWatch: Every storm and weather, watched live from orbit. The real Earth seen from space, over Europe and Africa at dusk.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const dynamic = "force-static";

const W = 1200, H = 630;
const BONE = "#ece8e0", ACCENT = "#ff7a1a", INK = "#03050a", MUTE = "#8f98a3";

const file = (p: string) => readFile(join(process.cwd(), p));
const dataUrl = async (p: string, mime: string) => `data:${mime};base64,${(await file(p)).toString("base64")}`;

export default async function Image() {
  const [globe, icon, display, serif, serifItalic, mono] = await Promise.all([
    dataUrl("public/og/globe.png", "image/png"),
    dataUrl("public/brand/icon-192.png", "image/png"),
    file("src/assets/og/instrument-sans-600-78.ttf"),
    file("node_modules/@fontsource/instrument-serif/files/instrument-serif-latin-400-normal.woff"),
    file("node_modules/@fontsource/instrument-serif/files/instrument-serif-latin-400-italic.woff"),
    file("node_modules/geist/dist/fonts/geist-mono/GeistMono-Regular.ttf"),
  ]);
  const line = { display: "flex", justifyContent: "center", alignItems: "baseline" } as const;
  const live = { fontFamily: "Instrument Serif", fontStyle: "italic", fontWeight: 400, color: ACCENT, letterSpacing: 0, fontSize: 74 } as const;

  return new ImageResponse(
    (
      <div style={{ width: W, height: H, display: "flex", position: "relative", background: INK, color: BONE }}>
        {/* a faint blue haze where the planet's light reaches into space */}
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            backgroundImage: "radial-gradient(ellipse 620px 300px at 600px 640px, rgba(70,120,220,0.20), rgba(3,5,10,0) 100%)",
          }}
        />
        {/* bezel, behind the planet */}
        <div style={{ position: "absolute", left: 20, top: 20, right: 20, bottom: 20, display: "flex", border: "1px solid rgba(255,255,255,0.08)" }} />
        {/* the planet, centred, its upper half above the bottom edge */}
        <img src={globe} width={og.size} height={og.crop} style={{ position: "absolute", left: (W - og.size) / 2, top: og.top }} alt="" />

        {/* corner labels */}
        <div style={{ position: "absolute", left: 44, top: 44, display: "flex", alignItems: "center", fontFamily: "Geist Mono", fontSize: 13, letterSpacing: 2.4, color: "#6ee7a8" }}>
          <div style={{ display: "flex", width: 8, height: 8, borderRadius: 8, background: "#34d399", marginRight: 9 }} />
          LIVE FROM ORBIT
        </div>
        <div style={{ position: "absolute", right: 44, top: 44, display: "flex", fontFamily: "Geist Mono", fontSize: 13, letterSpacing: 2.4, color: MUTE }}>
          STORMWATCH.EARTH
        </div>

        <div style={{ position: "absolute", left: 0, right: 0, top: 36, display: "flex", flexDirection: "column", alignItems: "center" }}>
          {/* the name, as in the app's header */}
          <div style={{ display: "flex", alignItems: "center" }}>
            <img src={icon} width={38} height={38} style={{ borderRadius: 9, marginRight: 12 }} alt="" />
            <div style={{ display: "flex", fontFamily: "Instrument Serif", fontSize: 40, letterSpacing: -0.6, color: BONE }}>
              StormWatch<span style={{ color: ACCENT }}>.</span>
            </div>
          </div>
          {/* the headline, as on the landing page */}
          <div style={{ display: "flex", flexDirection: "column", marginTop: 18, fontFamily: "Instrument Sans", fontWeight: 600, fontSize: 66, lineHeight: 0.98, letterSpacing: -0.7, color: BONE }}>
            <div style={line}>Every storm and weather,</div>
            <div style={line}>
              watched&nbsp;<span style={live}>live</span>&nbsp;from orbit.
            </div>
          </div>
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: "Instrument Sans", data: display, style: "normal", weight: 600 },
        { name: "Instrument Serif", data: serif, style: "normal", weight: 400 },
        { name: "Instrument Serif", data: serifItalic, style: "italic", weight: 400 },
        { name: "Geist Mono", data: mono, style: "normal", weight: 400 },
      ],
    },
  );
}
