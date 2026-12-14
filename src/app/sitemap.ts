import type { MetadataRoute } from "next";
import { COUNTRY_PAGES, PLACES } from "@/lib/lightningPlaces";
import { SITE_URL } from "@/lib/site";

/**
 * Every page that should be in search results: the live app, the aurora page, the explainer, the lightning hub and one page per
 * country and city (/lightning/…). Shared place links (/?q=…) are the home page, not separate pages.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  // The lightning pages change only when their data is rebuilt: the data file's build is their last change.
  const data = new Date("2026-12-05");
  return [
    { url: `${SITE_URL}/`, lastModified: now, changeFrequency: "hourly", priority: 1 },
    { url: `${SITE_URL}/aurora`, lastModified: now, changeFrequency: "hourly", priority: 0.9 },
    { url: `${SITE_URL}/lightning`, lastModified: data, changeFrequency: "monthly", priority: 0.8 },
    { url: `${SITE_URL}/how-it-works`, lastModified: data, changeFrequency: "monthly", priority: 0.6 },
    ...COUNTRY_PAGES.map((c) => ({ url: `${SITE_URL}/lightning/country/${c.slug}`, lastModified: data, changeFrequency: "yearly" as const, priority: 0.6 })),
    ...PLACES.map((p) => ({ url: `${SITE_URL}/lightning/${p.slug}`, lastModified: data, changeFrequency: "yearly" as const, priority: 0.5 })),
  ];
}
