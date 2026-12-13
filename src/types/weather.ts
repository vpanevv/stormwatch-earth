export type LatLon = { lat: number; lon: number };

export type PlaceKind = "city" | "region" | "country" | "coords" | "device" | "place";

export type Place = {
  id: string;
  name: string;
  /** Secondary line, e.g. "Blagoevgrad, Bulgaria" */
  context?: string;
  kind: PlaceKind;
  lat: number;
  lon: number;
  countryCode?: string;
};

/** Where a piece of data came from. Shown in the UI so live and simulated data are never confused. */
export type DataSource =
  | "openweather"
  | "open-meteo"
  | "rainviewer"
  | "nominatim"
  | "blitzortung"
  | "mock"
  | "model"
  | "xweather"
  | "noaa-swpc"
  | "nasa-gibs";

export type CurrentWeather = {
  time: number; // epoch ms
  temperature: number; // °C
  feelsLike: number;
  humidity: number; // %
  cloudCover: number; // %
  windSpeed: number; // km/h
  windGust: number; // km/h
  windDirection: number; // deg, meteorological (from)
  pressure: number; // hPa
  precipitation: number; // mm/h
  snowfall: number; // cm/h
  snowDepth: number; // cm on the ground
  weatherCode: number; // WMO code
  isDay: boolean;
};

export type HourlyPoint = {
  time: number; // epoch ms
  temperature: number;
  precipitation: number;
  snowfall: number; // cm
  snowDepth: number; // cm
  precipProbability: number;
  cloudCover: number;
  windSpeed: number;
  windGust: number;
  weatherCode: number;
  cape: number;
};

export type DailyPoint = {
  time: number; // epoch ms, local midnight
  tMax: number;
  tMin: number;
  precipSum: number;
  snowfallSum: number; // cm
  precipProbMax: number;
  windMax: number;
  /** Local sunrise and sunset (epoch ms); absent in polar day or night, or when the provider doesn't say. */
  sunrise?: number;
  sunset?: number;
  weatherCode: number;
};

export type WarningLevel = "advisory" | "watch" | "warning";

export type WeatherWarning = {
  id: string;
  level: WarningLevel;
  title: string;
  detail: string;
  from: number;
  to: number;
  /** "derived" = computed from forecast thresholds, not an official bulletin */
  origin: "derived" | "provider";
};

export type WeatherBundle = {
  location: LatLon;
  timezone: string;
  utcOffsetSeconds: number;
  current: CurrentWeather;
  /** Roughly the last 24 h plus the next 48 h */
  hourly: HourlyPoint[];
  daily: DailyPoint[];
  warnings: WeatherWarning[];
  sources: { current: DataSource; forecast: DataSource };
  fetchedAt: number;
};

export type RadarFrame = { time: number; path: string };

export type RadarIndex = {
  host: string;
  frames: RadarFrame[];
  source: DataSource;
};

export type LightningStrike = { lat: number; lon: number; time: number };

export type StormKind = "rain" | "thunderstorm" | "severe";

export type StormCell = {
  id: string;
  kind: StormKind;
  lat: number;
  lon: number;
  radiusKm: number;
  /** 0..1 */
  intensity: number;
  headingDeg: number;
  speedKmh: number;
  strikesPerMin: number;
  source: DataSource;
};

export type AppConfig = {
  openweather: boolean;
  lightningSource: DataSource;
  /** Xweather is configured: live strike counts for places and the landing page. */
  liveLightning?: boolean;
};

/** Live strikes from Xweather within `radiusKm` of a point, over its window (the last 5 minutes on the free plan). */
export type LiveStrikes = { count: number; cg: number; ic: number; from: number; to: number; radiusKm: number };

export type LiveLightning =
  | { available: true; source: "xweather"; windowMin: number; strikes: LiveStrikes; fetchedAt: number }
  | { available: false; reason: string };

/** The most active storm right now (landing page). */
export type LightningHotspot =
  | {
      available: true;
      source: "xweather";
      windowMin: number;
      place: Place;
      strikes: LiveStrikes;
      thunderstormPoints: number;
      sampled: number;
      /** When the strikes were counted; checkedAt is the latest round (later when it fell back to a busy storm). */
      fetchedAt: number;
      checkedAt?: number;
    }
  | { available: false; reason: string };

/** Lightning flashes seen from orbit by NOAA's GOES Lightning Mappers (GOES-19 and GOES-18): real, not estimated. */
export type SatelliteLightning =
  | {
      available: true;
      source: "noaa-goes-glm";
      region: string;
      flashes: number;
      windowMin: number;
      from: number;
      to: number;
      satellites: { name: string; flashes: number; error?: string }[];
      /** The busiest 100 km circles: flashes within 100 km of each point. */
      clusters: { lat: number; lon: number; flashes: number; /** the busiest one only, when it's near a named place */ name?: string }[];
      fetchedAt: number;
    }
  | { available: false; reason: string };

/** A new, quarter or full moon (US Naval Observatory). */
export type MoonPhaseEvent = { phase: "New Moon" | "First Quarter" | "Full Moon" | "Last Quarter"; time: number };

/** The Moon for a place (GET /api/moon): NASA's picture and numbers for this hour, USNO's times for the place. */
export type MoonInfo = {
  lat: number;
  lon: number;
  /** The place's local date the rise and set times are for (YYYY-MM-DD). */
  localDate: string;
  nasa?: {
    /** The hour NASA's frame shows (ms, UTC). */
    time: number;
    /** Lit fraction, 0…1. */
    illumination: number;
    /** Days since new moon. */
    age: number;
    distanceKm: number;
    /** Apparent diameter in arcseconds (~1,760 to ~2,010). */
    diameterArcsec: number;
    posAngle: number;
    /** Where the Moon is on the sky at that hour (J2000, geocentric): right ascension in hours, declination in degrees. */
    ra: number;
    dec: number;
    /** Same-origin URLs of NASA's 730 px rendering, celestial north up (and south up). */
    image: string | null;
    imageSouthUp: string | null;
  };
  /** Local times (HH:MM) on localDate; null when the Moon doesn't rise or set that day. */
  today?: { rise: string | null; set: string | null; transit: string | null; phase: string | null };
  /** The next new, quarter and full moons. */
  phases?: MoonPhaseEvent[];
  sources: string[];
  fetchedAt: number;
};

/** One 3-hour slot of NOAA's planetary Kp index (0–9): observed, estimated, or forecast. */
export type KpPoint = { time: number; kp: number; kind: "observed" | "estimated" | "predicted"; scale: string | null };

/**
 * The aurora right now (GET /api/aurora), from NOAA's Space Weather Prediction Center: the OVATION model's chance of
 * aurora on a 1° grid for the northern hemisphere, valid ~30–90 minutes ahead, and the Kp index (last day + 3-day
 * forecast). The grid is base64 bytes, `width` × `height`: row r is latitude r°N (0…90), column c is longitude c°E
 * (0…359), each value the chance in percent.
 */
export type AuroraData =
  | {
      available: true;
      source: "noaa-swpc";
      observed: number;
      forecastFor: number;
      grid: { width: number; height: number; data: string };
      /** The latest 1-minute estimate of Kp, and when it was taken. */
      kpNow: number;
      kpNowTime: number;
      kp: KpPoint[];
      fetchedAt: number;
    }
  | { available: false; reason: string };
