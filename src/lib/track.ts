/**
 * Anonymous usage counts with Umami Cloud (cookieless, no personal data): page views are automatic; these are the few
 * actions worth counting. Never send names, coordinates or anything typed. A no-op until the script has loaded, in
 * development, and when a blocker stops it.
 */

type Umami = { track: (event: string, data?: Record<string, string | number>) => void };

export function track(event: string, data?: Record<string, string | number>) {
  if (typeof window === "undefined") return;
  try {
    (window as unknown as { umami?: Umami }).umami?.track(event, data);
  } catch {
    /* analytics must never break the app */
  }
}
