/**
 * One place for what the site says about itself: used by the page metadata, the structured data (JSON-LD), the
 * sitemap, robots.txt and the link-preview card, so they never disagree.
 */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || process.env.URL || "https://stormwatch.earth").replace(/\/$/, "");
export const SITE_NAME = "StormWatch Earth";
export const SHORT_NAME = "StormWatch";
export const REPO_URL = "https://github.com/vpanevv/stormwatch-earth";
export const INSTAGRAM_URL = "https://www.instagram.com/stormwatch.earth/";
export const INSTAGRAM_HANDLE = "@stormwatch.earth";
/** The maker, credited on the landing ("Built by …"), and the Buy Me a Coffee page that keeps StormWatch free. */
export const MAKER = { handle: "@vladi_panev", url: "https://www.instagram.com/vladi_panev/" };
export const SUPPORT_URL = "https://buymeacoffee.com/vpanev";
/** Umami Cloud website id (public: it is in every page). Anonymous, cookieless visit counts. */
export const UMAMI_WEBSITE_ID = "44c99a46-2be2-4677-99be-bebd20d30d35";
export const AUTHOR = { name: "vpanevv", url: "https://github.com/vpanevv" };

/** ≤ 60 characters: what people search for, then the brand. */
export const TITLE = "Live Lightning Map, Weather Radar & 3D Globe | StormWatch";
/** ≤ 160 characters. */
export const DESCRIPTION =
  "Watch live lightning, weather radar and the northern lights on a real-time 3D Earth. Aurora and 7-day forecast for any city. Free, no sign-up.";
export const TAGLINE = "Every storm, watched live from orbit.";

/**
 * The link-preview card (src/app/opengraph-image.tsx) for pages that set their own Open Graph image. Facebook and
 * LinkedIn cache a preview by its image URL, so bump `v` whenever the card changes. (The home page's own tags get a
 * content hash from Next and need nothing.)
 */
const CARD_VERSION = 2;
export const OG_IMAGE = {
  url: `/opengraph-image?v=${CARD_VERSION}`,
  width: 1200,
  height: 630,
  alt: "StormWatch: Every storm and weather, watched live from orbit",
};
export const TWITTER_IMAGE = `/twitter-image?v=${CARD_VERSION}`;

export const KEYWORDS = [
  "live lightning map",
  "lightning tracker",
  "real-time lightning strikes",
  "weather radar",
  "live weather radar map",
  "rain radar",
  "3D weather globe",
  "storm tracker",
  "thunderstorm map",
  "snow forecast",
  "7-day weather forecast",
  "48-hour forecast",
  "weather map",
  "cloud map",
  "sunrise and sunset times",
  "weather from space",
  "aurora lights",
  "aurora lights tonight",
  "northern lights",
  "northern lights tonight",
  "northern lights forecast",
  "aurora forecast",
  "aurora forecast tonight",
  "aurora borealis",
  "aurora borealis tonight",
  "aurora borealis map",
  "live aurora map",
  "aurora tracker",
  "Kp index",
  "geomagnetic storm",
  "space weather",
  "can I see the northern lights tonight",
  "earth at night from space",
];

export const FEATURES = [
  "Northern lights live on the globe from NOAA's aurora forecast, with the Kp index, a 3-day outlook and a \u201cCan I see it tonight?\u201d score for any place",
  "Live lightning strike counts from Xweather, for the most active storm on Earth and for any place you pick",
  "Live weather radar (RainViewer) for rain and snow, played back over the last two hours",
  "A photoreal 3D Earth with clouds, snow cover, temperature and wind layers, lit by the real sun",
  "Current conditions, a 48-hour chart and a 7-day forecast for any city (Open-Meteo)",
  "Click anywhere on the globe to see the nearest town and its weather",
  "Share a forecast as an image with yesterday's real NASA satellite view of the place",
  "Last night's photo from NASA's VIIRS satellite of any place, the Arctic's aurora oval or the whole Earth at night, to download",
  "Any city up close from space: the newest clear photo from the Sentinel-2 satellites, sharp enough to see its streets",
];
