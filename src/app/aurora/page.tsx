import type { Metadata } from "next";
import { breadcrumbLd, Faq, faqLd, H2, JsonLd, linkCls, SeoPage, Stat } from "@/components/seo/SeoPage";
import { loadAurora } from "@/lib/server/swpc";
import { AURORA_SPOTS, geomagLat, kpLevel, kpNeeded, nearbyAurora, peakChance, reachFor, upcomingKp, type AuroraLive } from "@/lib/aurora";
import { OG_IMAGE, SITE_URL, TWITTER_IMAGE } from "@/lib/site";
import { SPACE_PHOTOS, spaceDate, spaceFull, spaceNasaUrl, spaceThumb } from "@/lib/auroraSpace";

/**
 * The aurora page: "aurora lights tonight" in plain, server-rendered HTML for search engines and for people who just
 * want the answer, with NOAA's live numbers (rebuilt every 10 minutes), the Kp each city needs, and the way into the
 * live globe.
 */

export const revalidate = 600;

const TITLE = "Aurora Lights Tonight: Live Northern Lights Forecast & Map";
const DESCRIPTION =
  "Can you see the aurora lights tonight? Live Kp index, NOAA's aurora forecast, a 3-day outlook and the Kp your city needs, on a free live 3D globe.";

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  keywords: [
    "aurora lights",
    "aurora lights tonight",
    "northern lights tonight",
    "aurora forecast",
    "aurora forecast tonight",
    "northern lights forecast",
    "aurora borealis",
    "aurora borealis tonight",
    "aurora borealis forecast",
    "aurora map",
    "live aurora map",
    "aurora tracker",
    "Kp index",
    "Kp index today",
    "geomagnetic storm",
    "space weather",
    "can I see the northern lights tonight",
    "where to see the northern lights",
    "northern lights UK",
    "northern lights USA",
    "aurora alert",
  ],
  alternates: { canonical: "/aurora" },
  openGraph: { type: "website", url: "/aurora", title: TITLE, description: DESCRIPTION, images: [OG_IMAGE] },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION, images: [TWITTER_IMAGE] },
};

const crumbs = [
  { name: "StormWatch", href: "/" },
  { name: "Aurora", href: "/aurora" },
];

/** Cities people search "northern lights in …" for, north to south on each side of the Atlantic. */
const CITIES: { name: string; country: string; lat: number; lon: number }[] = [
  { name: "Tromsø", country: "Norway", lat: 69.6492, lon: 18.9553 },
  { name: "Rovaniemi", country: "Finland", lat: 66.5039, lon: 25.7294 },
  { name: "Reykjavík", country: "Iceland", lat: 64.1466, lon: -21.9426 },
  { name: "Helsinki", country: "Finland", lat: 60.1699, lon: 24.9384 },
  { name: "Oslo", country: "Norway", lat: 59.9139, lon: 10.7522 },
  { name: "Stockholm", country: "Sweden", lat: 59.3293, lon: 18.0686 },
  { name: "Edinburgh", country: "United Kingdom", lat: 55.9533, lon: -3.1883 },
  { name: "Copenhagen", country: "Denmark", lat: 55.6761, lon: 12.5683 },
  { name: "Moscow", country: "Russia", lat: 55.7558, lon: 37.6173 },
  { name: "Dublin", country: "Ireland", lat: 53.3498, lon: -6.2603 },
  { name: "Berlin", country: "Germany", lat: 52.52, lon: 13.405 },
  { name: "Amsterdam", country: "Netherlands", lat: 52.3676, lon: 4.9041 },
  { name: "Warsaw", country: "Poland", lat: 52.2297, lon: 21.0122 },
  { name: "London", country: "United Kingdom", lat: 51.5074, lon: -0.1278 },
  { name: "Paris", country: "France", lat: 48.8566, lon: 2.3522 },
  { name: "Fairbanks", country: "Alaska, USA", lat: 64.8378, lon: -147.7164 },
  { name: "Yellowknife", country: "Canada", lat: 62.454, lon: -114.3718 },
  { name: "Anchorage", country: "Alaska, USA", lat: 61.2181, lon: -149.9003 },
  { name: "Calgary", country: "Canada", lat: 51.0447, lon: -114.0719 },
  { name: "Winnipeg", country: "Canada", lat: 49.8951, lon: -97.1384 },
  { name: "Seattle", country: "USA", lat: 47.6062, lon: -122.3321 },
  { name: "Minneapolis", country: "USA", lat: 44.9778, lon: -93.265 },
  { name: "Toronto", country: "Canada", lat: 43.6532, lon: -79.3832 },
  { name: "Boston", country: "USA", lat: 42.3601, lon: -71.0589 },
  { name: "Chicago", country: "USA", lat: 41.8781, lon: -87.6298 },
  { name: "New York", country: "USA", lat: 40.7128, lon: -74.006 },
  { name: "Denver", country: "USA", lat: 39.7392, lon: -104.9903 },
];

const appLink = (name: string, country: string, lat: number, lon: number) =>
  `/?${new URLSearchParams({ q: `${lat.toFixed(4)},${lon.toFixed(4)}`, n: name, c: country })}`;

const kpText = (kp: number) => (Math.round(kp * 10) / 10).toFixed(1);
const fmtUtc = (t: number) => new Date(t).toISOString().slice(11, 16) + " UTC";
const DAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const fmtDayUtc = (t: number) => {
  const d = new Date(t);
  return `${DAY[d.getUTCDay()]} ${d.getUTCDate()} ${MON[d.getUTCMonth()]}`;
};

/** The highest forecast Kp on each of the next three UTC days. */
function outlook(a: AuroraLive, now: number) {
  const days = new Map<string, { t: number; kp: number; scale: string | null }>();
  for (const p of a.kp) {
    if (p.time + 3 * 3_600_000 <= now) continue;
    const key = new Date(p.time).toISOString().slice(0, 10);
    const cur = days.get(key);
    if (!cur || p.kp > cur.kp) days.set(key, { t: p.time, kp: p.kp, scale: p.scale });
  }
  return [...days.values()].slice(0, 3);
}

const FAQ: [string, string][] = [
  [
    "Can I see the aurora lights tonight?",
    "It depends on three things: how strong the aurora is (the Kp index), how far north you are, and whether your sky is dark and clear. Each city below shows the Kp it needs to see the northern lights low on the northern horizon. If tonight's forecast Kp reaches that number, go somewhere dark, away from street lights, and look north between about 10 pm and 2 am. StormWatch's live globe gives any place a 0–100 score for tonight that also weighs cloud cover and moonlight.",
  ],
  [
    "What are the aurora lights?",
    "The aurora borealis, or northern lights, is light given off high in the atmosphere, 100 to 300 km up, when fast particles from the Sun, steered by Earth's magnetic field, hit oxygen and nitrogen. Oxygen glows green (most of what you see) and, higher up, red; nitrogen adds purple and pink at the lower edge. It forms a ring around each magnetic pole called the auroral oval, which grows toward the equator when the Sun is active.",
  ],
  [
    "What is the Kp index?",
    "Kp measures how disturbed Earth's magnetic field is, from 0 (quiet) to 9 (extreme storm), every three hours. The higher the Kp, the further south the aurora reaches: at Kp 3 it stays over northern Scandinavia, Iceland, Alaska and northern Canada; at Kp 5 (a G1 geomagnetic storm) it can be seen from Scotland and the northern USA; at Kp 7 or more, from London, Germany and much of the USA. Forecasts come from NOAA's Space Weather Prediction Center.",
  ],
  [
    "What is the best time to see the northern lights?",
    "Around local midnight, give or take two hours, on dark nights from late August to mid-April. Near the equinoxes in March and September the aurora is more frequent. In the far north there is no darkness from late May to late July, so the aurora can't be seen then even when it is there.",
  ],
  [
    "Where is the best place to see the aurora borealis?",
    "Under the auroral oval, between about 65° and 70° north: Tromsø and the Lofoten Islands in Norway, Abisko in Sweden, Finnish Lapland, Iceland, Fairbanks in Alaska, Yellowknife and Whitehorse in Canada. There the northern lights are overhead on most clear, dark nights, even when the Kp index is low.",
  ],
  [
    "Why does my phone camera see the aurora better than my eyes?",
    "A phone's night mode collects light for several seconds, and camera sensors are more sensitive to colour in the dark than the eye. A faint aurora that looks like a grey cloud to the eye often comes out green and pink in a photo. Try it whenever the forecast says the aurora is possible.",
  ],
  [
    "How accurate is the aurora forecast?",
    "NOAA's OVATION model, shown live on StormWatch's globe, forecasts the aurora 30 to 90 minutes ahead and is reliable on that timescale. The 3-day Kp forecast depends on predicting solar storms on their way to Earth and can be off by several hours or a Kp point or two, so check again in the evening.",
  ],
  [
    "Is there a live aurora map?",
    "Yes. StormWatch shows NOAA's live aurora forecast as glowing curtains on a real-time 3D globe, with the day-night line, cloud cover and weather. Search any place to see its aurora score for tonight, the Kp it needs, when the sky gets dark, and last night's photo of it from NASA's VIIRS satellite.",
  ],
];

export default async function AuroraPage() {
  const now = Date.now();
  const a = await loadAurora().catch(() => null);
  const next12 = a ? upcomingKp(a, 12, now).max : null;
  const lvl = a ? kpLevel(a.kpNow) : null;
  const reach = next12 !== null ? reachFor(next12) : null;
  const peak = a ? peakChance(a, now) : null;
  const days = a ? outlook(a, now) : [];
  const spots = a
    ? AURORA_SPOTS.map((p) => ({ p, chance: Math.round(nearbyAurora(a, p, 300).chance) })).sort((x, y) => y.chance - x.chance)
    : AURORA_SPOTS.map((p) => ({ p, chance: null as number | null }));
  const cities = CITIES.map((c) => {
    const need = kpNeeded(geomagLat(c.lat, c.lon)).horizon;
    return { ...c, need, tonight: next12 !== null ? (need <= 0 || next12 >= need ? "Possible" : need > 9 ? "Rare" : "Unlikely") : null };
  });

  const ld = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebPage",
        "@id": `${SITE_URL}/aurora#page`,
        url: `${SITE_URL}/aurora`,
        name: TITLE,
        description: DESCRIPTION,
        isPartOf: { "@id": `${SITE_URL}/#website` },
        inLanguage: "en",
        dateModified: new Date(now).toISOString(),
        about: { "@type": "Thing", name: "Aurora borealis", sameAs: "https://en.wikipedia.org/wiki/Aurora" },
      },
      {
        "@type": "ItemList",
        name: "Best places to see the northern lights",
        itemListElement: AURORA_SPOTS.map((p, i) => ({ "@type": "ListItem", position: i + 1, name: `${p.name}, ${p.context}` })),
      },
      ...SPACE_PHOTOS.map((p) => ({
        "@type": "ImageObject",
        contentUrl: `${SITE_URL}${spaceFull(p)}`,
        thumbnailUrl: `${SITE_URL}${spaceThumb(p)}`,
        name: p.title,
        description: p.alt,
        dateCreated: p.date,
        creditText: p.credit,
        copyrightNotice: "Public domain (NASA)",
        acquireLicensePage: spaceNasaUrl(p),
      })),
      breadcrumbLd(crumbs),
      faqLd(FAQ),
    ],
  };

  return (
    <SeoPage crumbs={crumbs} liveHref="/" liveLabel="Live aurora map →">
      <JsonLd data={ld} />
      <h1 className="mt-4 font-display text-[clamp(36px,6vw,62px)] font-semibold leading-[0.98] text-[#ece8e0] [font-stretch:80%]">
        Aurora lights <span className="font-serif font-normal italic text-aurora">tonight</span>.
      </h1>
      <p className="mt-6 text-[19px] text-[#d4d9df]">
        A live northern lights forecast from NOAA&apos;s Space Weather Prediction Center: the Kp index now, the next three
        days, how far south the aurora borealis can reach tonight, and the Kp your city needs. For the aurora moving
        across a live 3D Earth, open the{" "}
        <a href="/" className={linkCls}>
          live aurora map
        </a>
        .
      </p>

      {a && lvl && next12 !== null && reach && peak ? (
        <>
          <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat value={kpText(a.kpNow)} label={`Kp now · ${lvl.g ? `${lvl.g} ${lvl.word.toLowerCase()}` : lvl.word}`} />
            <Stat value={kpText(next12)} label="Highest Kp, next 12 h" />
            <Stat value={`${Math.round(peak.chance)}%`} label="Strongest aurora on the night side" />
            <Stat value={`${Math.round(reach.edgeMlat)}°`} label="Seen as far as (geomagnetic lat.)" />
          </div>
          <p className="mt-5">
            {reach.eu || reach.na ? (
              <>
                Tonight the northern lights could be seen low on the horizon as far south as{" "}
                {[reach.eu, reach.na].filter(Boolean).join(" and ")}, if the sky is dark and clear.
              </>
            ) : (
              <>Tonight the aurora stays over the far north: northern Scandinavia, Iceland, Alaska and northern Canada.</>
            )}{" "}
            <span className="text-mute">Updated {fmtUtc(a.fetchedAt)} from NOAA SWPC.</span>
          </p>
        </>
      ) : (
        <p className="mt-8 border border-white/10 px-4 py-3 text-mute">
          NOAA&apos;s live aurora data is briefly unavailable. The live globe retries every few minutes.
        </p>
      )}
      <p className="mt-7">
        <a href="/" className="inline-block border border-aurora/60 bg-aurora/10 px-4 py-2.5 font-mono text-[12px] uppercase tracking-[0.16em] text-aurora hover:bg-aurora/20">
          See the aurora live on the globe →
        </a>
      </p>

      {days.length > 0 && (
        <>
          <H2 id="outlook">Northern lights forecast: next 3 days</H2>
          <p className="mt-4">The highest Kp NOAA forecasts on each day (UTC). Kp 5 or more is a geomagnetic storm.</p>
          <div className="mt-5 grid gap-3 sm:grid-cols-3">
            {days.map((d) => {
              const l = kpLevel(d.kp);
              return <Stat key={d.t} value={`Kp ${kpText(d.kp)}`} label={`${fmtDayUtc(d.t)} · ${l.g ? `${l.g} ${l.word.toLowerCase()}` : l.word}`} />;
            })}
          </div>
        </>
      )}

      <H2 id="cities">Can I see the northern lights from my city?</H2>
      <p className="mt-4">
        The Kp index each city needs to see the aurora low on the northern horizon on a dark, clear night
        {next12 !== null ? `, and whether tonight's forecast (up to Kp ${kpText(next12)}) gets there` : ""}. Tap a city for its
        full aurora score, cloud cover and dark hours.
      </p>
      <table className="mt-5 w-full border-collapse text-left text-[15px]">
        <thead>
          <tr className="border-b border-white/15 font-mono text-[11px] uppercase tracking-[0.14em] text-mute">
            <th className="py-2 pr-4 font-normal">City</th>
            <th className="py-2 pr-4 font-normal">Kp needed</th>
            {next12 !== null && <th className="py-2 font-normal">Tonight</th>}
          </tr>
        </thead>
        <tbody>
          {cities.map((c) => (
            <tr key={c.name} className="border-b border-white/10">
              <td className="py-2 pr-4">
                <a href={appLink(c.name, c.country, c.lat, c.lon)} className={linkCls}>
                  Northern lights in {c.name}
                </a>
                <span className="text-mute">, {c.country}</span>
              </td>
              <td className="py-2 pr-4 tabular-nums">{c.need <= 0 ? "Any (0+)" : c.need > 9 ? "9 (rare)" : kpText(c.need)}</td>
              {c.tonight && <td className={`py-2 ${c.tonight === "Possible" ? "text-aurora" : "text-mute"}`}>{c.tonight}</td>}
            </tr>
          ))}
        </tbody>
      </table>

      <H2 id="where">Best places to see the aurora borealis</H2>
      <p className="mt-4">
        Towns under the auroral oval, where the northern lights are overhead on most dark, clear nights
        {a ? ", with the strongest aurora within 300 km in NOAA's current forecast" : ""}.
      </p>
      <ul className="mt-5 grid gap-x-8 gap-y-1 text-[15px] sm:grid-cols-2">
        {spots.map(({ p, chance }) => (
          <li key={p.id} className="flex items-baseline justify-between gap-3 border-b border-white/[0.06] py-1.5">
            <span>
              <a href={appLink(p.name, p.context ?? "", p.lat, p.lon)} className={linkCls}>
                {p.name}
              </a>
              <span className="text-mute">, {p.context}</span>
            </span>
            {chance !== null && <span className={`font-mono text-[13px] tabular-nums ${chance >= 20 ? "text-aurora" : "text-mute"}`}>{chance}%</span>}
          </li>
        ))}
      </ul>

      <H2 id="from-space">The aurora from space</H2>
      <p className="mt-4">
        Every night NASA&apos;s VIIRS instrument on the NOAA-20 and NOAA-21 satellites photographs the dark side of the Earth.
        Over the Arctic the auroral oval shows up as a pale ring around the pole. On StormWatch, open any place and choose{" "}
        <em>Night photo</em> to see last night&apos;s picture of it, of the Arctic or of the whole planet, and download it.
      </p>
      <p className="mt-4">
        Astronauts on the International Space Station, about 400 km up, fly above the aurora, so they look down onto its
        curtains. Green comes from oxygen; the red fringe on top is oxygen higher up, where the air is thinnest.
      </p>
      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        {SPACE_PHOTOS.map((p) => (
          <figure key={p.id} className="m-0">
            <a href={spaceFull(p)} className="block overflow-hidden border border-white/10 bg-black">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={spaceThumb(p)}
                srcSet={`${spaceThumb(p)} 640w, ${spaceFull(p)} 1920w`}
                sizes="(min-width: 640px) 360px, 100vw"
                width={640}
                height={427}
                alt={p.alt}
                loading="lazy"
                decoding="async"
                className="aspect-[3/2] h-auto w-full object-cover"
              />
            </a>
            <figcaption className="mt-2 text-[14px] leading-snug">
              <span className="text-ink">{p.title}</span>
              <span className="text-mute">
                {" "}
                · {spaceDate(p)}, {p.where}. Photo:{" "}
                <a href={spaceNasaUrl(p)} className={linkCls} rel="noopener">
                  {p.credit}
                </a>
              </span>
            </figcaption>
          </figure>
        ))}
      </div>

      <H2>Questions</H2>
      <Faq items={FAQ} />

      <p className="mt-14 text-[14px] text-mute">
        Sources: NOAA Space Weather Prediction Center (OVATION aurora forecast, planetary Kp index and 3-day forecast);
        NASA GIBS / EOSDIS (VIIRS Day/Night Band); NASA Image and Video Library (photos from the International Space
        Station). The Kp each city needs uses its corrected geomagnetic latitude and
        NOAA&apos;s aurora viewline, so it is a guide, not a promise.
      </p>
    </SeoPage>
  );
}
