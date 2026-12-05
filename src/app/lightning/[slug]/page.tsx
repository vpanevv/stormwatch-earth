import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MonthlyChart } from "@/components/seo/MonthlyChart";
import { breadcrumbLd, Faq, faqLd, H2, JsonLd, linkCls, SeoPage, Stat } from "@/components/seo/SeoPage";
import {
  countryHref,
  countryOf,
  fmt,
  level,
  liveHref,
  MONTHS,
  nearby,
  peakMonth,
  per5min,
  perKm2Month,
  placeBySlug,
  placeContext,
  PLACES,
  quietestMonth,
  RADIUS_KM,
  season,
  timesWorld,
  WORLD_PER_KM2_YEAR,
} from "@/lib/lightningPlaces";
import { SHORT_NAME, SITE_NAME, SITE_URL } from "@/lib/site";

/**
 * One city's lightning page: NASA's 20-year satellite record of lightning around it (how much, which months), with a
 * link into the live map for the strikes and radar right now. Static HTML, one page per city in
 * src/data/lightning-places.json, built at deploy.
 */

export const dynamicParams = false;
export function generateStaticParams() {
  return PLACES.map((p) => ({ slug: p.slug }));
}

type Props = { params: Promise<{ slug: string }> };

function facts(slug: string) {
  const p = placeBySlug(slug);
  if (!p) notFound();
  const pk = peakMonth(p);
  return { p, pk, s: season(p), lv: level(p.perKm2Year), quiet: quietestMonth(p), x: timesWorld(p.perKm2Year), months: perKm2Month(p) };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { p, s } = facts((await params).slug);
  const title = `${p.name} Lightning Map: Live Strikes & Storm Season`;
  const description = `Live lightning strikes and weather radar near ${p.name}, ${p.country}, and NASA's 20-year record: ${fmt(p.perKm2Year)} flashes per km² a year${
    s && s.months < 12 ? `, thunderstorm season ${s.text}` : ""
  }. Free, no sign-up.`;
  const url = `/lightning/${p.slug}`;
  // With " | StormWatch" the title would pass ~65 characters (cut off in results): long names drop the suffix.
  const full = `${title} | ${SHORT_NAME}`;
  return {
    title: full.length > 65 ? { absolute: title } : title,
    description,
    keywords: [
      `${p.name} lightning map`,
      `lightning ${p.name}`,
      `live lightning ${p.name}`,
      `lightning strikes ${p.name}`,
      `${p.name} thunderstorm`,
      `${p.name} weather radar`,
      `${p.name} storm tracker`,
      `lightning ${p.country}`,
    ],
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

export default async function CityLightning({ params }: Props) {
  const { p, pk, s, lv, quiet, x, months } = facts((await params).slug);
  const country = countryOf(p);
  const near = nearby(p, 8);
  const sameCountry = country.places.filter((q) => q !== p).slice(0, 12);
  const peak5 = per5min(p.monthly[pk]);
  const live = liveHref(p);
  const where = placeContext(p);
  const xWorld = x >= 1.15 ? `${fmt(x)} times the world average` : x <= 0.87 ? `${fmt(1 / x)} times less than the world average` : "about the world average";

  const crumbs = [
    { name: "StormWatch", href: "/" },
    { name: "Lightning", href: "/lightning" },
    ...(country.places.length >= 2 ? [{ name: country.name, href: countryHref(country) }] : []),
    { name: p.name, href: `/lightning/${p.slug}` },
  ];

  const faq: [string, string][] = [
    [
      `How often does lightning strike in ${p.name}?`,
      `NASA's lightning satellites recorded an average of ${fmt(p.perKm2Year)} lightning flashes per square kilometre per year within ${RADIUS_KM} km of ${p.name} (1995–2014), ${xWorld} of ${fmt(WORLD_PER_KM2_YEAR)}. That makes ${p.name} ${lv.sentence}.`,
    ],
    [
      `When is thunderstorm season in ${p.name}?`,
      s
        ? `Lightning around ${p.name} is most frequent ${s.text}, peaking in ${MONTHS[pk]} with about ${fmt(months[pk])} flashes per km². ${MONTHS[quiet]} is the quietest month${months[quiet] < 0.005 ? ", with almost no lightning" : ""}.`
        : `Thunderstorms are rare around ${p.name} in every month; ${MONTHS[pk]} gets the most, with about ${fmt(months[pk], 2)} flashes per km².`,
    ],
    [
      `Where can I see live lightning strikes near ${p.name}?`,
      `Open ${p.name} on StormWatch's live lightning map: it counts the lightning strikes within 100 km in the last 5 minutes, shows live weather radar for rain and snow, and gives the current weather, a 48-hour chart and a 7-day forecast. It's free and needs no sign-up.`,
    ],
    [
      `How many lightning strikes are normal near ${p.name}?`,
      `In ${MONTHS[pk]}, the busiest month, about ${fmt(peak5)} lightning flashes hit within ${RADIUS_KM} km of ${p.name} in an average 5 minutes, day and night together. During a thunderstorm the live count can be far higher; on a dry day it is zero.`,
    ],
  ];

  const ld = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebPage",
        "@id": `${SITE_URL}/lightning/${p.slug}#page`,
        url: `${SITE_URL}/lightning/${p.slug}`,
        name: `${p.name} lightning map and thunderstorm season`,
        isPartOf: { "@id": `${SITE_URL}/#website` },
        about: {
          "@type": "City",
          name: p.name,
          address: { "@type": "PostalAddress", addressRegion: p.region || undefined, addressCountry: p.cc },
          geo: { "@type": "GeoCoordinates", latitude: p.lat, longitude: p.lon },
        },
        inLanguage: "en",
      },
      breadcrumbLd(crumbs),
      faqLd(faq),
    ],
  };

  return (
    <SeoPage crumbs={crumbs} liveHref={live} liveLabel="Live map →">
      <JsonLd data={ld} />
      <h1 className="mt-4 font-display text-[clamp(36px,6vw,62px)] font-semibold leading-[0.98] text-[#ece8e0] [font-stretch:80%]">
        Lightning in {p.name}: <span className="font-serif font-normal italic text-accent">live map</span> &amp; storm season
      </h1>
      <p className="mt-6 text-[19px] text-[#d4d9df]">
        {p.name}, {where}, gets about <strong className="font-medium text-[#ece8e0]">{fmt(p.perKm2Year)} lightning flashes per km² a year</strong>,{" "}
        {xWorld}. {s ? (s.months === 12 ? `Thunderstorms come all year round, most of all in ${MONTHS[pk]}.` : `Thunderstorm season runs ${s.text}, peaking in ${MONTHS[pk]}.`) : "Thunderstorms are rare here."}{" "}
        Watch the strikes hitting around {p.name} right now on the live lightning map, with weather radar and a 7-day forecast.
      </p>

      <p className="mt-7">
        <a href={live} className="inline-block border border-accent/60 bg-accent/10 px-4 py-2.5 font-mono text-[12px] uppercase tracking-[0.16em] text-accent hover:bg-accent/20">
          Watch live lightning over {p.name} →
        </a>
      </p>

      <div className="mt-10 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat value={fmt(p.perKm2Year)} label="Flashes per km² a year" />
        <Stat value={MONTHS[pk]} label="Stormiest month" />
        <Stat value={fmt(peak5)} label={`Typical flashes / 5 min within ${RADIUS_KM} km in ${MONTHS[pk].slice(0, 3)}`} />
        <Stat value={`#${p.rank}`} label={`Of ${PLACES.length} cities, most lightning first`} />
      </div>

      <H2>Lightning in {p.name} by month</H2>
      <p className="mt-4">
        Lightning flashes per km² in each month, averaged over {RADIUS_KM} km around {p.name}. Activity is {lv.word} overall.
      </p>
      <MonthlyChart values={months} peak={pk} label={`Lightning flashes per square kilometre in ${p.name} for each month, highest in ${MONTHS[pk]}`} />
      <details className="mt-4 text-[15px]">
        <summary className="cursor-pointer font-mono text-[11px] uppercase tracking-[0.16em] text-mute hover:text-ink">The numbers</summary>
        <table className="mt-3 w-full border-collapse text-left">
          <thead>
            <tr className="border-b border-white/15 font-mono text-[11px] uppercase tracking-[0.14em] text-mute">
              <th className="py-2 pr-4 font-normal">Month</th>
              <th className="py-2 pr-4 font-normal">Flashes per km²</th>
              <th className="py-2 font-normal">Typical flashes / 5 min within {RADIUS_KM} km</th>
            </tr>
          </thead>
          <tbody>
            {MONTHS.map((m, i) => (
              <tr key={m} className="border-b border-white/10">
                <td className="py-2 pr-4 text-[#ece8e0]">{m}</td>
                <td className="py-2 pr-4 tabular-nums">{fmt(months[i], 2)}</td>
                <td className="py-2 tabular-nums">{fmt(per5min(p.monthly[i]), 2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>

      <H2>Live lightning, radar and forecast for {p.name}</H2>
      <p className="mt-4">
        The numbers above are what is normal. For what is happening now, StormWatch&apos;s{" "}
        <a href={live} className={linkCls}>
          live map of {p.name}
        </a>{" "}
        counts the lightning strikes within 100 km in the last 5 minutes (from Xweather&apos;s global detection network),
        plays the last two hours of weather radar, and shows clouds, snow and wind on a 3D Earth, next to the current
        weather, a 48-hour chart and a 7-day forecast. When the live count is far above the typical {fmt(peak5)}, a real
        thunderstorm is over {p.name}.
      </p>

      <H2>Questions</H2>
      <Faq items={faq} />

      {near.length > 0 && (
        <>
          <H2>Lightning near {p.name}</H2>
          <ul className="mt-4 grid gap-x-6 gap-y-1.5 sm:grid-cols-2">
            {near.map(({ place: q, km }) => (
              <li key={q.slug} className="flex justify-between gap-3 border-b border-white/[0.06] py-1.5">
                <a href={`/lightning/${q.slug}`} className={linkCls}>
                  {q.name}
                  <span className="text-mute no-underline">, {q.country}</span>
                </a>
                <span className="shrink-0 font-mono text-[13px] tabular-nums text-mute">
                  {fmt(q.perKm2Year)} /km² · {Math.round(km)} km
                </span>
              </li>
            ))}
          </ul>
        </>
      )}

      {sameCountry.length > 0 && (
        <>
          <H2>More cities in {country.name}</H2>
          <p className="mt-4 flex flex-wrap gap-x-4 gap-y-2">
            {sameCountry.map((q) => (
              <a key={q.slug} href={`/lightning/${q.slug}`} className={linkCls}>
                {q.name}
              </a>
            ))}
            {country.places.length >= 2 && (
              <a href={countryHref(country)} className="text-accent hover:underline">
                Lightning in {country.name} →
              </a>
            )}
          </p>
        </>
      )}

      <p className="mt-14 text-[14px] text-mute">
        Source: NASA LIS/OTD 0.5° High Resolution Monthly Climatology V2.3.2015 (lightning seen by the OTD and LIS
        satellites, 1995–2014), GHRC DAAC. Numbers are averages over {RADIUS_KM} km around {p.name} and count all
        lightning flashes, cloud-to-ground and in-cloud. Live strikes: Xweather and NOAA GOES.{" "}
        <a href="/how-it-works" className={linkCls}>
          How StormWatch works
        </a>
        .
      </p>
    </SeoPage>
  );
}
