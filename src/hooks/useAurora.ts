"use client";

import { useEffect, useMemo, useState } from "react";
import { useAppStore } from "@/store/useAppStore";
import { auroraOutlook, type AuroraLive, type AuroraOutlook } from "@/lib/aurora";

/** NOAA's aurora data once it has loaded (null while loading or when NOAA is unreachable). */
export function useAuroraLive(): AuroraLive | null {
  const a = useAppStore((s) => s.aurora);
  return a?.available ? a : null;
}

/** A clock that ticks once a minute: aurora outlooks depend on darkness, which moves slowly. */
export function useMinute() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

/** "Can I see it?" for the selected place: NOAA's forecast, the dark hours, the cloud forecast and the Moon. */
export function useAuroraOutlook(): AuroraOutlook | null {
  const a = useAuroraLive();
  const selection = useAppStore((s) => s.selection);
  const weather = useAppStore((s) => s.weather.data);
  const now = useMinute();
  return useMemo(() => {
    if (!a || !selection) return null;
    // The forecast only counts once it is this place's (it lags the selection while it loads).
    const w = weather && Math.abs(weather.location.lat - selection.lat) < 0.2 && Math.abs(weather.location.lon - selection.lon) < 0.2 ? weather : null;
    return auroraOutlook(selection, a, w, now);
  }, [a, selection, weather, now]);
}
