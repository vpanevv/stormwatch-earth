import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MonthlyChart } from "@/components/seo/MonthlyChart";
import { breadcrumbLd, Faq, faqLd, H2, JsonLd, linkCls, SeoPage, Stat } from "@/components/seo/SeoPage";
import { COUNTRY_PAGES, countryBySlug, fmt, level, MONTHS, peakMonth, perKm2Month, regionLabel, season, type LightningPlace } from "@/lib/lightningPlaces";
import { SITE_NAME, SITE_URL } from "@/lib/site";

/** A country's lightning page: its cities with a page, stormiest first, and the months its thunderstorms come. */

export const dynamicParams = false;
export function generateStaticParams() {
  return COUNTRY_PAGES.map((c) => ({ country: c.slug }));
}

type Props = { params: Promise<{ country: string }> };

function facts(slug: string) {
  const c = countryBySlug(slug);
  if (!c) notFound();
  // The country's cities averaged month by month: a fair picture of when its storms come.
  const avg: LightningPlace = {
    ...c.places[0],
    name: c.name,
    monthly: c.places[0].monthly.map((_, i) => c.places.reduce((s, p) => s + p.monthly[i], 0) / c.places.length),
    perKm2Year: c.places.reduce((s, p) => s + p.perKm2Year, 0) / c.places.length,
  };
  return { c, avg, pk: peakMonth(avg), s: season(avg), top: c.places[0], low: c.places[c.places.length - 1] };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { c, s, top } = facts((await params).country);
  const title = `Lightning Map ${c.name}: Live Strikes & Thunderstorm Season`;
  const description = `Live lightning strikes and weather radar across ${c.name}. NASA's 20-year lightning record for ${c.places.length} cities${
    s && s.months < 12 ? `; thunderstorm season ${s.text}` : ""
  }. Most lightning: ${top.name}. Free.`;
  const url = `/lightning/country/${c.slug}`;
  return {
    title,
    description,
    keywords: [`lightning map ${c.name}`, `live lightning ${c.name}`, `lightning strikes ${c.name}`, `${c.name} thunderstorm`, `${c.name} weather radar`, `${c.name} storm tracker`],
    alternates: { canonical: url },
    openGraph: {
      type: "article",
      url,
      title: `${title} | ${SITE_NAME}`,
      description,
      images: [{ url: "/opengraph-image", width: 1200, height: 630, alt: "StormWatch: the real Earth with a lightning strike" }],
    },
    twitter: { card: "summary_large_image", title: `${title} | ${SITE_NAME}`, description, images: ["/twitter-image"] },
  };
}

export default async function CountryLightning({ params }: Props) {
  const { c, avg, pk, s, top, low } = facts((await params).country);
  const months = perKm2Month(avg);
  const crumbs = [
    { name: "StormWatch", href: "/" },
    { name: "Lightning", href: "/lightning" },
    { name: c.name, href: `/lightning/country/${c.slug}` },
  ];
  const faq: [string, string][] = [
    [
      `Where does lightning strike most in ${c.name}?`,
      `Of the ${c.places.length} cities here, ${top.name} gets the most lightning, about ${fmt(top.perKm2Year)} flashes per km² a year, and ${low.name} the least, about ${fmt(low.perKm2Year)} (NASA LIS/OTD, 1995–2014).`,
    ],
    [
      `When is thunderstorm season in ${c.name}?`,
      s
        ? s.months === 12
          ? `Thunderstorms come all year round in ${c.name}, most of all in ${MONTHS[pk]}.`
          : `Across these cities, lightning is most frequent ${s.text}, peaking in ${MONTHS[pk]}.`
        : `Thunderstorms are rare in these cities of ${c.name}; ${MONTHS[pk]} gets the most.`,
    ],
    [
      `How can I track lightning in ${c.name} live?`,
      `Open StormWatch's live lightning map and pick any place in ${c.name}: it counts the strikes within 100 km in the last 5 minutes, plays the latest weather radar and gives a 7-day forecast. Free, no sign-up.`,
    ],
  ];
  const ld = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "CollectionPage",
        "@id": `${SITE_URL}/lightning/country/${c.slug}#page`,
        url: `${SITE_URL}/lightning/country/${c.slug}`,
        name: `Lightning in ${c.name}`,
        isPartOf: { "@id": `${SITE_URL}/#website` },
        about: { "@type": "Country", name: c.name, identifier: c.cc },
        inLanguage: "en",
      },
      breadcrumbLd(crumbs),
      faqLd(faq),
    ],
  };

  return (
    <SeoPage crumbs={crumbs}>
      <JsonLd data={ld} />
      <h1 className="mt-4 font-display text-[clamp(36px,6vw,62px)] font-semibold leading-[0.98] text-[#ece8e0] [font-stretch:80%]">
        Lightning in {c.name}: <span className="font-serif font-normal italic text-accent">live map</span> &amp; storm season
      </h1>
      <p className="mt-6 text-[19px] text-[#d4d9df]">
        {s ? (s.months === 12 ? `Thunderstorms strike ${c.name} all year round, most of all in ${MONTHS[pk]}.` : `Thunderstorm season in ${c.name} runs ${s.text}, peaking in ${MONTHS[pk]}.`) : `Lightning is rare across ${c.name}.`}{" "}
        {top.name} gets the most lightning of its cities. Pick a city for its month-by-month record, or open the live
        map to watch the strikes and radar over {c.name} right now.
      </p>

      <div className="mt-10 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat value={fmt(avg.perKm2Year)} label="Flashes per km² a year, city average" />
        <Stat value={MONTHS[pk]} label="Stormiest month" />
        <Stat value={top.name} label={`Most lightning · ${fmt(top.perKm2Year)} /km²`} />
        <Stat value={level(avg.perKm2Year).word} label="Lightning activity" />
      </div>

      <H2>Lightning in {c.name} by month</H2>
      <p className="mt-4">Lightning flashes per km² in each month, the average of the cities below.</p>
      <MonthlyChart values={months} peak={pk} label={`Lightning flashes per square kilometre in ${c.name} for each month, highest in ${MONTHS[pk]}`} />

      <H2>Cities in {c.name}, most lightning first</H2>
      <table className="mt-5 w-full border-collapse text-left text-[15px]">
        <thead>
          <tr className="border-b border-white/15 font-mono text-[11px] uppercase tracking-[0.14em] text-mute">
            <th className="py-2 pr-4 font-normal">City</th>
            <th className="py-2 pr-4 font-normal">Flashes / km² / yr</th>
            <th className="hidden py-2 font-normal sm:table-cell">Thunderstorm season</th>
          </tr>
        </thead>
        <tbody>
          {c.places.map((p) => {
            const ps = season(p);
            return (
              <tr key={p.slug} className="border-b border-white/10">
                <td className="py-2 pr-4">
                  <a href={`/lightning/${p.slug}`} className={linkCls}>
                    {p.name}
                  </a>
                  {regionLabel(p) && <span className="text-mute">, {regionLabel(p)}</span>}
                </td>
                <td className="py-2 pr-4 tabular-nums">{fmt(p.perKm2Year)}</td>
                <td className="hidden py-2 sm:table-cell">{ps ? ps.text.replace(/^from /, "").replace(/^in /, "") : "rare"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <H2>Questions</H2>
      <Faq items={faq} />

      <p className="mt-14 text-[14px] text-mute">
        Source: NASA LIS/OTD 0.5° High Resolution Monthly Climatology V2.3.2015 (1995–2014), GHRC DAAC, averaged over 100 km
        around each city. Live strikes: Xweather and NOAA GOES.{" "}
        <a href="/lightning" className={linkCls}>
          All countries
        </a>
        .
      </p>
    </SeoPage>
  );
}
