import type { Metadata } from "next";
import { breadcrumbLd, Faq, faqLd, H2, JsonLd, linkCls, SeoPage } from "@/components/seo/SeoPage";
import { COUNTRIES, countryHref, fmt, MONTHS, PLACES, season, WORLD_PER_KM2_YEAR } from "@/lib/lightningPlaces";
import { SITE_URL } from "@/lib/site";

/**
 * The lightning hub: where lightning strikes most, and every country and city with its own lightning page. It is the
 * crawlable doorway from the home page to the city pages, and answers "where does lightning strike most" itself.
 */

const TITLE = "Lightning Maps by City & Country: Where Lightning Strikes Most";
const DESCRIPTION = `Where lightning strikes most on Earth, and the thunderstorm season of ${PLACES.length} cities in ${COUNTRIES.length} countries, from NASA's satellite record. Plus a free live lightning map.`;

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  keywords: ["lightning map", "where does lightning strike most", "lightning capital of the world", "thunderstorm season", "lightning by country", "lightning statistics", "live lightning map"],
  alternates: { canonical: "/lightning" },
  openGraph: {
    type: "website",
    url: "/lightning",
    title: TITLE,
    description: DESCRIPTION,
    images: [{ url: "/opengraph-image", width: 1200, height: 630, alt: "StormWatch: the real Earth with a lightning strike" }],
  },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION, images: ["/twitter-image"] },
};

const TOP = PLACES.slice(0, 25);

/** For each month, the three cities with the most lightning. */
const BY_MONTH = MONTHS.map((m, i) => ({
  month: m,
  top: [...PLACES].sort((a, b) => b.monthly[i] - a.monthly[i]).slice(0, 3),
}));

const crumbs = [
  { name: "StormWatch", href: "/" },
  { name: "Lightning", href: "/lightning" },
];

const FAQ: [string, string][] = [
  [
    "Where does lightning strike most on Earth?",
    `Over central Africa's Congo Basin, the Andes of Colombia and Venezuela, the Himalayan foothills of Pakistan and India, and South-East Asia. NASA's satellites found the single stormiest spot is Lake Maracaibo in Venezuela, where night-time storms bring over 200 flashes per km² a year. Of the cities here, ${PLACES[0].name} (${PLACES[0].country}) gets the most, about ${fmt(PLACES[0].perKm2Year)} flashes per km² a year.`,
  ],
  [
    "How many lightning strikes happen on Earth every second?",
    "About 44 lightning flashes a second on average, around 3.8 million a day, according to NASA's Lightning Imaging Sensor and Optical Transient Detector. There are more in the northern summer and in the late afternoon over land.",
  ],
  [
    "What is a live lightning map?",
    "A map of lightning strikes detected in the last few minutes by ground sensor networks and weather satellites. StormWatch's live lightning map counts the strikes within 100 km of any place in the last 5 minutes, finds the most active storm on Earth right now, and shows weather radar and a 7-day forecast on a 3D globe.",
  ],
  [
    "What do the numbers on these pages mean?",
    `They are NASA's 20-year average (1995–2014) of all lightning flashes, cloud-to-ground and in-cloud, per square kilometre, over 100 km around each city. The average for the whole Earth, oceans included, is about ${fmt(WORLD_PER_KM2_YEAR)} flashes per km² a year.`,
  ],
];

const ld = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "CollectionPage",
      "@id": `${SITE_URL}/lightning#page`,
      url: `${SITE_URL}/lightning`,
      name: TITLE,
      description: DESCRIPTION,
      isPartOf: { "@id": `${SITE_URL}/#website` },
      inLanguage: "en",
    },
    {
      "@type": "ItemList",
      name: "Cities with the most lightning",
      itemListOrder: "https://schema.org/ItemListOrderDescending",
      itemListElement: TOP.map((p, i) => ({ "@type": "ListItem", position: i + 1, name: `${p.name}, ${p.country}`, url: `${SITE_URL}/lightning/${p.slug}` })),
    },
    breadcrumbLd(crumbs),
    faqLd(FAQ),
  ],
};

export default function LightningHub() {
  return (
    <SeoPage crumbs={crumbs}>
      <JsonLd data={ld} />
      <h1 className="mt-4 font-display text-[clamp(36px,6vw,62px)] font-semibold leading-[0.98] text-[#ece8e0] [font-stretch:80%]">
        Lightning around the world, <span className="font-serif font-normal italic text-accent">city by city</span>.
      </h1>
      <p className="mt-6 text-[19px] text-[#d4d9df]">
        How much lightning strikes {PLACES.length} cities in {COUNTRIES.length} countries, and in which months, from 20
        years of NASA satellite records. For the strikes hitting right now, open the{" "}
        <a href="/" className={linkCls}>
          live lightning map
        </a>
        : real-time lightning, weather radar and forecasts for any place on a 3D Earth.
      </p>
      <p className="mt-7">
        <a href="/" className="inline-block border border-accent/60 bg-accent/10 px-4 py-2.5 font-mono text-[12px] uppercase tracking-[0.16em] text-accent hover:bg-accent/20">
          Open the live lightning map →
        </a>
      </p>

      <H2>Where lightning strikes most</H2>
      <p className="mt-4">The {TOP.length} cities with the most lightning a year, of all the cities here.</p>
      <table className="mt-5 w-full border-collapse text-left text-[15px]">
        <thead>
          <tr className="border-b border-white/15 font-mono text-[11px] uppercase tracking-[0.14em] text-mute">
            <th className="w-10 py-2 pr-3 font-normal">#</th>
            <th className="py-2 pr-4 font-normal">City</th>
            <th className="py-2 pr-4 font-normal">Flashes / km² / yr</th>
            <th className="hidden py-2 font-normal sm:table-cell">Season</th>
          </tr>
        </thead>
        <tbody>
          {TOP.map((p, i) => {
            const s = season(p);
            return (
              <tr key={p.slug} className="border-b border-white/10">
                <td className="py-2 pr-3 font-mono text-[13px] text-mute">{i + 1}</td>
                <td className="py-2 pr-4">
                  <a href={`/lightning/${p.slug}`} className={linkCls}>
                    {p.name}
                  </a>
                  <span className="text-mute">, {p.country}</span>
                </td>
                <td className="py-2 pr-4 tabular-nums">{fmt(p.perKm2Year)}</td>
                <td className="hidden py-2 sm:table-cell">{s ? s.text.replace(/^from /, "").replace(/^in /, "") : "rare"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <H2>The stormiest cities in each month</H2>
      <ul className="mt-5 grid gap-x-8 gap-y-2 text-[15px] sm:grid-cols-2">
        {BY_MONTH.map(({ month, top }) => (
          <li key={month} className="border-b border-white/[0.06] py-1.5">
            <span className="mr-2 inline-block w-[5.5em] font-mono text-[12px] uppercase tracking-[0.12em] text-mute">{month}</span>
            {top.map((p, i) => (
              <span key={p.slug}>
                {i > 0 && ", "}
                <a href={`/lightning/${p.slug}`} className={linkCls}>
                  {p.name}
                </a>
              </span>
            ))}
          </li>
        ))}
      </ul>

      <H2 id="countries">Lightning by country</H2>
      <p className="mt-4">Every country with a lightning page, A to Z.</p>
      <ul className="mt-5 columns-2 gap-x-8 text-[15px] sm:columns-3">
        {COUNTRIES.map((c) => (
          <li key={c.cc} className="break-inside-avoid py-1">
            <a href={countryHref(c)} className={linkCls}>
              {c.name}
            </a>
            {c.places.length >= 2 && <span className="ml-1.5 font-mono text-[12px] text-mute">{c.places.length}</span>}
          </li>
        ))}
      </ul>

      <H2>Questions</H2>
      <Faq items={FAQ} />

      <p className="mt-14 text-[14px] text-mute">
        Source: NASA LIS/OTD 0.5° High Resolution Monthly Climatology V2.3.2015 (1995–2014), GHRC DAAC; 44 flashes a second:
        Christian et al. (2003), J. Geophys. Res. Live strikes: Xweather and NOAA GOES. Cities: GeoNames.
      </p>
    </SeoPage>
  );
}
