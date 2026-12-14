"use client";

import { motion } from "framer-motion";
import type { KpPoint, Place } from "@/types/weather";
import { bestSpot, kpLevel, levelColor, nearbyAurora, peakChance, reachFor, upcomingKp, type AuroraLive, type AuroraOutlook } from "@/lib/aurora";
import { fmtDay, fmtTime } from "@/lib/format";
import { IconAurora, IconDayPhoto, IconNightPhoto } from "./icons";
import { useAppStore } from "@/store/useAppStore";
import { SectionHeader, SourceBadge } from "./primitives";
import { AuroraSpaceStrip } from "./AuroraSpace";

/**
 * The northern lights in the interface: the landing's "Aurora now" readout, the 3-day Kp outlook strip, the place
 * card's "Can I see it?" section and the one-line verdict under a place's name. All from NOAA SWPC (lib/aurora.ts).
 */

const HOUR = 3_600_000;
const kpText = (kp: number) => (Math.round(kp * 10) / 10).toFixed(kp >= 9.95 ? 0 : 1);
const browserOffset = () => -new Date().getTimezoneOffset() * 60;

/** A Kp bar's colour, NOAA's way: green while quiet, yellow when active, red in a storm. */
const kpColor = (kp: number) => (kp >= 5 ? "#ff5a4a" : kp >= 4 ? "#ffdb26" : "var(--color-aurora)");

// ── the 3-day Kp strip ─────────────────────────────────────────────────────

/**
 * NOAA's Kp forecast for the next three days, one bar per 3 hours, with a line at Kp 5 (a G1 storm) and day labels in
 * `offsetSec` time. `need` marks the Kp a place needs to see the aurora on its horizon.
 */
export function KpStrip({ a, offsetSec = browserOffset(), need, now = Date.now(), className = "" }: { a: AuroraLive; offsetSec?: number; need?: number; now?: number; className?: string }) {
  const slots = a.kp.filter((p) => p.time + 3 * HOUR > now).slice(0, 24);
  if (!slots.length) return null;
  const H = 40;
  const y = (kp: number) => H - (Math.min(9, Math.max(0, kp)) / 9) * H;
  // Each new day; "Now" over the first bar when the first day label is far enough away to leave it room.
  const starts = slots.filter((p, i) => i > 0 && fmtDay(p.time, offsetSec) !== fmtDay(slots[i - 1].time, offsetSec));
  const days = starts.length && slots.indexOf(starts[0]) < 3 ? starts : [slots[0], ...starts];
  const tip = (p: KpPoint) => `${fmtDay(p.time, offsetSec)} ${fmtTime(p.time, offsetSec)} · Kp ${kpText(p.kp)}${p.kind === "predicted" ? " forecast" : ""}${p.scale ? ` · ${p.scale}` : ""}`;
  return (
    <div className={className}>
      <div className="relative" style={{ height: H }}>
        {/* G1 line */}
        <div className="absolute inset-x-0 border-t border-dashed border-[#ff5a4a]/35" style={{ top: y(5) }}>
          <span className="absolute -top-[13px] right-0 font-mono text-[8.5px] tracking-[0.12em] text-[#ff5a4a]/70">G1</span>
        </div>
        {need !== undefined && need > 0 && need <= 9 && (
          <div className="absolute inset-x-0 border-t border-aurora/40" style={{ top: y(need) }} title={`Kp ${kpText(need)} needed here`} />
        )}
        <div className="absolute inset-0 flex items-end gap-[2px]">
          {slots.map((p, i) => (
            <div key={p.time} title={tip(p)} className="relative flex-1" style={{ height: "100%" }}>
              <div
                className="absolute inset-x-0 bottom-0 rounded-t-[1px]"
                style={{
                  height: Math.max(2, H - y(p.kp)),
                  background: kpColor(p.kp),
                  opacity: p.kind === "predicted" ? (i === 0 ? 0.95 : 0.6) : 0.95,
                  boxShadow: i === 0 ? `0 0 10px ${kpColor(p.kp)}` : undefined,
                }}
              />
            </div>
          ))}
        </div>
      </div>
      <div className="relative mt-1.5 h-3 font-mono text-[9px] uppercase tracking-[0.12em] text-mute">
        {days.map((p) => {
          const i = slots.indexOf(p);
          const x = (i / slots.length) * 100;
          return (
            <span key={p.time} className="absolute" style={x > 85 ? { right: 0 } : { left: `${x}%` }}>
              {i === 0 ? "Now" : fmtDay(p.time, offsetSec)}
            </span>
          );
        })}
      </div>
    </div>
  );
}

// ── the landing readout ─────────────────────────────────────────────────────

function reachLine(kp: number) {
  const r = reachFor(kp);
  const names = [r.eu, r.na].filter(Boolean);
  return names.length ? `Tonight it could reach ${names.join(" & ")}` : "Tonight it stays near the Arctic";
}

/**
 * "Aurora now": Kp, its level, how far south the lights reach tonight, the 3-day outlook and the best aurora town
 * to watch from right now ("Watch the lights" flies there). `compact` is the phones' one-button version.
 */
export function AuroraHero({ a, now, onWatch, compact = false }: { a: AuroraLive | null; now: number; onWatch: (p: Place) => void; compact?: boolean }) {
  if (!a) return null;
  const level = kpLevel(a.kpNow);
  const next = upcomingKp(a, 12, now);
  const spot = bestSpot(a, now);
  const near = nearbyAurora(a, spot, 400).chance;
  const peak = peakChance(a, now).chance;

  if (compact) {
    return (
      <button onClick={() => onWatch(spot)} className="flex items-center gap-3 text-left">
        <IconAurora className="h-7 w-7 shrink-0 text-aurora drop-shadow-[0_0_10px_rgba(92,242,166,0.7)]" strokeWidth={1.5} />
        <span>
          <span className="block font-mono text-[10px] uppercase tracking-[0.14em] text-ink/90">
            <span className="mr-1.5 inline-block h-1.5 w-1.5 rounded-full bg-aurora live-dot align-middle" />
            Aurora now · <span className="text-aurora">Kp {kpText(a.kpNow)}</span> · {level.g ?? level.word}
          </span>
          <span className="mt-0.5 block font-mono text-[10px] uppercase tracking-[0.14em] text-mute">
            {reachLine(next.max).replace("Tonight it could reach", "Tonight to")} <span className="text-aurora">→</span>
          </span>
        </span>
      </button>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.8, delay: 0.2, ease: [0.2, 0.8, 0.2, 1] }}
      className="relative flex w-[400px] max-w-[38vw] flex-col items-end text-right before:pointer-events-none before:absolute before:-inset-x-16 before:-inset-y-8 before:-z-10 before:bg-[radial-gradient(closest-side,rgba(2,3,6,0.8),rgba(2,3,6,0.5)_60%,transparent)]"
    >
      <div className="flex items-center gap-2 font-mono text-[12px] uppercase tracking-[0.18em] text-ink">
        <span className="live-dot h-2 w-2 rounded-full bg-aurora" />
        Aurora now <span className="text-mute">· NOAA SWPC</span>
      </div>
      <div className="mt-2 flex items-baseline gap-3">
        <span className="font-mono text-[13px] uppercase tracking-[0.16em]" style={{ color: level.tone === "storm" ? "#ff5a4a" : level.tone === "active" ? "#ffdb26" : "var(--color-aurora)" }}>
          {level.g ? `${level.g} · ` : ""}
          {level.word}
        </span>
        <span className="font-display text-[clamp(40px,6.4vh,72px)] font-semibold leading-[0.85] tracking-[-0.01em] text-[#ece8e0] [font-stretch:78%] [text-shadow:0_0_28px_rgba(92,242,166,0.35)]">
          Kp {kpText(a.kpNow)}
        </span>
      </div>
      <div className="mt-2 text-[15px] leading-snug text-[#d4d9df]">
        {reachLine(next.max)}
        <br />
        <span className="text-mute">{peak >= 1 ? `up to ${Math.round(peak)}% chance overhead right now` : "the oval is faint right now"}</span>
      </div>
      <KpStrip a={a} now={now} className="mt-4 w-[260px] max-w-full" />
      <div className="mt-4 flex w-full items-center justify-end gap-4 border-t border-white/12 pt-3.5">
        <div className="min-w-0 text-right">
          <div className="font-mono text-[10.5px] uppercase tracking-[0.16em] text-mute">Brightest lights now</div>
          <div className="mt-1 text-[15px] leading-snug text-[#d4d9df]">
            <span className="text-ink">{spot.name}</span>
            {near >= 1 && <span className="text-aurora"> · {Math.round(near)}%</span>}
          </div>
        </div>
        <button
          onClick={() => onWatch(spot)}
          className="shrink-0 border border-aurora/50 bg-aurora/10 px-3 py-2 font-mono text-[11px] uppercase tracking-[0.16em] text-aurora transition-colors hover:bg-aurora/20"
        >
          Watch the lights →
        </button>
      </div>
    </motion.div>
  );
}

// ── a place: "Can I see it?" ────────────────────────────────────────────────

/** One line for the deck under the place's name, e.g. "✦ Aurora · Good chance tonight". */
export function auroraShort(o: AuroraOutlook | null) {
  if (!o) return null;
  return o.level === "none" ? `Aurora · ${o.title.toLowerCase().replace(/^./, (c) => c.toUpperCase())}` : `Aurora · ${o.title}`;
}

export function AuroraDeckLine({ o }: { o: AuroraOutlook | null }) {
  const text = auroraShort(o);
  if (!o || !text) return null;
  return (
    <span className="font-mono text-[10px] uppercase tracking-[0.14em]" style={{ color: levelColor(o.level) }}>
      ✦ {text}
    </span>
  );
}

function Stat({ label, value, sub }: { label: string; value: React.ReactNode; sub?: React.ReactNode }) {
  return (
    <div>
      <div className="label">{label}</div>
      <div className="mt-1 font-mono text-[15px] text-ink">{value}</div>
      {sub && <div className="mt-0.5 font-mono text-[9.5px] uppercase tracking-[0.1em] text-mute">{sub}</div>}
    </div>
  );
}

/** The place card's aurora section: the verdict, why, when to look, and the 3-day outlook. */
export function AuroraSection({ a, o, offsetSec, index }: { a: AuroraLive | null; o: AuroraOutlook | null; offsetSec: number; index: string }) {
  if (!a || !o) {
    return (
      <section>
        <SectionHeader index={index} title="Aurora tonight" />
        <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-mute">{a === null ? "Asking NOAA…" : ""}</div>
      </section>
    );
  }
  const color = levelColor(o.level);
  const dark = o.dark ? `${fmtTime(o.dark.start, offsetSec)}–${fmtTime(o.dark.end, offsetSec)}` : o.polar === "day" ? "None" : "—";
  return (
    <section>
      <SectionHeader index={index} title="Aurora tonight" right={<SourceBadge source="noaa-swpc" title="Live data from NOAA's Space Weather Prediction Center" />} />
      <div className="flex items-start gap-4">
        <ScoreRing score={o.score} color={color} />
        <div className="min-w-0 flex-1">
          <div className="font-display text-[22px] font-semibold leading-tight [font-stretch:85%]" style={{ color }}>
            {o.title}
          </div>
          <p className="mt-1 text-[12.5px] leading-snug text-[#c9d0d8]">{o.detail}</p>
          {o.best !== null && o.level !== "none" && (
            <div className="mt-2 font-mono text-[10.5px] uppercase tracking-[0.14em] text-ink">
              Best around <span style={{ color }}>{fmtTime(o.best, offsetSec)}</span>{o.cloud !== null ? " · clearest hour" : ""}
            </div>
          )}
        </div>
      </div>
      <div className="mt-4 grid grid-cols-3 gap-x-4 gap-y-3">
        <Stat label="Kp tonight" value={kpText(o.kpTonight)} sub={o.need.horizon > 9 ? "needs > 9" : o.need.horizon <= 0 ? "any Kp will do" : `needs ${kpText(o.need.horizon)}`} />
        <Stat label="Overhead now" value={`${o.nowChance}%`} sub={o.nearChance > o.nowChance ? `${Math.round(o.nearChance)}% nearby` : "NOAA OVATION"} />
        <Stat label="Dark sky" value={dark} sub={o.polar === "night" ? "polar night" : o.polar === "day" ? "midnight sun" : "sun −12°"} />
        <Stat label="Cloud" value={o.cloud === null ? "—" : `${Math.round(o.cloud)}%`} sub="dark hours" />
        <Stat label="Moon" value={`${Math.round(o.moon * 100)}%`} sub={o.moon > 0.6 ? "bright" : "lit"} />
        <Stat label="Mag. lat" value={`${Math.round(o.mlat)}°`} sub="geomagnetic" />
      </div>
      <div className="mt-4">
        <div className="mb-2 flex items-center justify-between font-mono text-[9.5px] uppercase tracking-[0.14em] text-mute">
          <span>Kp · next 3 days</span>
          {o.need.horizon > 0 && o.need.horizon <= 9 && (
            <span>
              <span className="mr-1 inline-block h-px w-3 bg-aurora/60 align-middle" /> needed here
            </span>
          )}
        </div>
        <KpStrip a={a} offsetSec={offsetSec} need={o.need.horizon} />
      </div>
      <NightPhotoLink />
      <AuroraSpaceStrip />
    </section>
  );
}

/** Opens NASA's VIIRS photo of the place from orbit: last night (the aurora's own footprint, when it was out) or today. */
function NightPhotoLink() {
  const open = useAppStore((s) => s.setNightOpen);
  const links = [
    { time: "night", title: "Last night from space", sub: "NASA VIIRS night photo", Icon: IconNightPhoto },
    { time: "day", title: "Today from space", sub: "NASA VIIRS true colour", Icon: IconDayPhoto },
  ] as const;
  return (
    <div className="mt-4 grid grid-cols-2 gap-2">
      {links.map(({ time, title, sub, Icon }) => (
        <button
          key={time}
          onClick={() => open(true, time)}
          aria-haspopup="dialog"
          className="group flex min-w-0 items-center gap-2.5 border border-line px-3 py-2.5 text-left transition-colors hover:border-white/30"
        >
          <Icon width={18} height={18} className="shrink-0 text-accent" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[12.5px] text-ink">{title}</span>
            <span className="block truncate font-mono text-[9px] uppercase tracking-[0.12em] text-mute">{sub}</span>
          </span>
          <span aria-hidden className="text-mute transition-colors group-hover:text-ink">↗</span>
        </button>
      ))}
    </div>
  );
}

function ScoreRing({ score, color }: { score: number; color: string }) {
  const r = 24, c = 2 * Math.PI * r;
  return (
    <div className="relative h-[60px] w-[60px] shrink-0">
      <svg viewBox="0 0 60 60" className="h-full w-full -rotate-90">
        <circle cx="30" cy="30" r={r} fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth="3" />
        <circle cx="30" cy="30" r={r} fill="none" stroke={color} strokeWidth="3" strokeLinecap="round" strokeDasharray={`${(score / 100) * c} ${c}`} style={{ filter: `drop-shadow(0 0 4px ${color})` }} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="font-mono text-[16px] leading-none text-ink">{score}</span>
        <span className="mt-0.5 font-mono text-[7.5px] uppercase tracking-[0.1em] text-mute">/ 100</span>
      </div>
    </div>
  );
}
