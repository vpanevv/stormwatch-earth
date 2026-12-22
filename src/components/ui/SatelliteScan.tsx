"use client";

import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "framer-motion";

type Props = {
  /** "NOAA-20" / "NOAA-21" / "Sentinel-2A"…: the satellite whose pass is being fetched. */
  sat: string;
  time: "night" | "day" | "close";
  /** What the photo frames: a place's name and coordinates, the Arctic or the whole Earth. */
  target: { name: string; lat?: number; lon?: number; kind: "place" | "arctic" | "world" };
  /** "13 Dec" etc. */
  dayText: string;
};

const fmtLat = (v: number) => `${Math.abs(v).toFixed(2)}°${v >= 0 ? "N" : "S"}`;
const fmtLon = (v: number) => `${Math.abs(v).toFixed(2)}°${v >= 0 ? "E" : "W"}`;

// Small smooth value noise, so the raw "signal" that builds up under the scan has cloud-like patches.
function hash(x: number, y: number, s: number) {
  const h = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453;
  return h - Math.floor(h);
}
function noise(x: number, y: number, s: number) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi, s);
  const b = hash(xi + 1, yi, s);
  const c = hash(xi, yi + 1, s);
  const d = hash(xi + 1, yi + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

const PASS_S = 2.6; // one sweep down the frame
const WHISK_S = 0.22; // VIIRS's rotating telescope sweeps across the track, like this dot

/**
 * The loading screen of the photo from orbit: the satellite's scan line sweeping down the frame, raw signal building
 * up behind it, with the satellite, its orbit and the target on a small HUD.
 */
export function SatelliteScan({ sat, time, target, dayText }: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  const data = useRef<HTMLCanvasElement>(null);
  const beam = useRef<HTMLCanvasElement>(null);
  const scanNo = useRef<HTMLSpanElement>(null);
  const reduce = useReducedMotion();
  const [elapsed, setElapsed] = useState(0);
  const close = time === "close";
  const isDay = time !== "night";

  // The status steps start again whenever the loader moves on to the other satellite or an older pass.
  useEffect(() => {
    const t0 = performance.now();
    setElapsed(0);
    const id = window.setInterval(() => setElapsed((performance.now() - t0) / 1000), 500);
    return () => window.clearInterval(id);
  }, [sat, dayText]);

  useEffect(() => {
    const el = wrap.current;
    const dc = data.current;
    const bc = beam.current;
    if (!el || !dc || !bc) return;
    const dctx = dc.getContext("2d");
    const bctx = bc.getContext("2d");
    if (!dctx || !bctx) return;

    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    let w = 0;
    let h = 0;
    let block = 8;
    let row = 0;
    let raf = 0;
    const size = () => {
      const r = el.getBoundingClientRect();
      w = Math.max(1, Math.round(r.width));
      h = Math.max(1, Math.round(r.height));
      block = Math.max(5, Math.round(w / 110));
      for (const c of [dc, bc]) {
        c.width = Math.round(w * dpr);
        c.height = Math.round(h * dpr);
        c.style.width = `${w}px`;
        c.style.height = `${h}px`;
      }
      dctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      bctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    size();
    const ro = new ResizeObserver(() => {
      size();
      row = 0;
      if (reduce) drawAll();
    });

    // One row of raw blocks: dim cloud-like signal, and at night sparse amber city lights.
    let seed = Math.random() * 100;
    const drawRow = (r: number) => {
      const y = r * block;
      const cols = Math.ceil(w / block);
      for (let c = 0; c < cols; c++) {
        const n = noise(c / 9, r / 9, seed) * 0.65 + noise(c / 3.5, r / 3.5, seed + 9) * 0.35;
        if (isDay) {
          const a = 0.04 + Math.max(0, n - 0.35) * 0.42;
          const g = 150 + Math.round(n * 90);
          dctx.fillStyle = `rgba(${g - 20},${g},${g + 18},${a.toFixed(3)})`;
          dctx.fillRect(c * block, y, block - 1, block - 1);
        } else {
          if (n > 0.62) {
            dctx.fillStyle = `rgba(150,160,175,${((n - 0.62) * 0.35).toFixed(3)})`;
            dctx.fillRect(c * block, y, block - 1, block - 1);
          }
          // Towns cluster: lights only where a broad "land" noise is high, densest at its peaks.
          const land = noise(c / 7, r / 7, seed + 20);
          const l = hash(c, r, seed + 3);
          if (land > 0.55 && l > 1 - (land - 0.55) * 0.9) {
            const k = Math.min(1, (land - 0.55) * 2.6);
            const s2 = Math.max(2, Math.round(block * (0.35 + k * 0.4)));
            const o = (block - s2) / 2;
            dctx.fillStyle = `rgba(255,${160 + Math.round(k * 60)},80,${(0.3 + k * 0.6).toFixed(3)})`;
            dctx.fillRect(c * block + o, y + o, s2, s2);
          }
        }
      }
    };

    const drawAll = () => {
      for (let r = 0; r * block < h; r++) drawRow(r);
    };
    ro.observe(el);
    if (reduce) {
      drawAll();
      return () => ro.disconnect();
    }

    let pass = -1;
    const start = performance.now();
    const frame = (now: number) => {
      const t = (now - start) / 1000;
      const p = (t % PASS_S) / PASS_S;
      const thisPass = Math.floor(t / PASS_S);
      if (thisPass !== pass) {
        // A new pass: the old signal fades back, fresh noise builds over it.
        pass = thisPass;
        row = 0;
        seed = Math.random() * 100;
        dctx.fillStyle = "rgba(0,0,0,0.55)";
        dctx.fillRect(0, 0, w, h);
      }
      const y = p * h;
      while ((row + 1) * block <= y) drawRow(row++);

      bctx.clearRect(0, 0, w, h);
      // Glow trailing behind the scan line.
      const trail = bctx.createLinearGradient(0, y - 46, 0, y);
      trail.addColorStop(0, "rgba(255,122,26,0)");
      trail.addColorStop(1, "rgba(255,122,26,0.16)");
      bctx.fillStyle = trail;
      bctx.fillRect(0, y - 46, w, 46);
      bctx.fillStyle = "rgba(255,170,110,0.85)";
      bctx.shadowColor = "rgba(255,122,26,0.9)";
      bctx.shadowBlur = 10;
      bctx.fillRect(0, y - 1, w, 1.5);
      // The cross-track sweep: a bright point running along the line.
      const wx = ((t % WHISK_S) / WHISK_S) * w;
      const dash = bctx.createLinearGradient(wx - 90, 0, wx, 0);
      dash.addColorStop(0, "rgba(255,230,200,0)");
      dash.addColorStop(1, "rgba(255,230,200,0.9)");
      bctx.fillStyle = dash;
      bctx.fillRect(wx - 90, y - 1.5, 90, 2.5);
      bctx.beginPath();
      bctx.arc(wx, y, 2.4, 0, Math.PI * 2);
      bctx.fillStyle = "#fff";
      bctx.fill();
      bctx.shadowBlur = 0;

      if (scanNo.current) scanNo.current.textContent = String(Math.floor(t / 1.78) + 1).padStart(4, "0");
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [isDay, reduce]);

  const status = close
    ? elapsed < 1.5
      ? "Looking for the newest clear day"
      : elapsed < 5
        ? `Checking the pass of ${dayText} for clouds`
        : elapsed < 12
          ? "Receiving 10 m detail"
          : "Still downloading from Copernicus"
    : elapsed < 1.5
      ? `Locking on to ${sat}`
      : elapsed < 4
        ? `Receiving the ${isDay ? "daytime" : "night"} pass of ${dayText}`
        : elapsed < 8
          ? isDay
            ? "Stitching the swaths, true colour"
            : "Stitching the swaths, calibrating the light"
          : "Still downloading from NASA";

  const where =
    target.kind === "place" && target.lat != null && target.lon != null
      ? `${fmtLat(target.lat)}  ${fmtLon(target.lon)}`
      : target.kind === "arctic"
        ? "60°N – 90°N"
        : "≈14 orbits a day, stitched";

  return (
    <div
      ref={wrap}
      className="absolute inset-0 overflow-hidden"
      style={{
        backgroundImage:
          "linear-gradient(rgba(255,255,255,0.035) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.035) 1px, transparent 1px)",
        backgroundSize: "10% 12.5%",
      }}
    >
      <canvas ref={data} className="absolute inset-0" aria-hidden />
      <canvas ref={beam} className="absolute inset-0" aria-hidden />

      {/* Reticle corners */}
      {["left-2 top-2 border-l border-t", "right-2 top-2 border-r border-t", "bottom-2 left-2 border-b border-l", "bottom-2 right-2 border-b border-r"].map((c) => (
        <span key={c} className={`pointer-events-none absolute h-4 w-4 border-accent/60 ${c}`} aria-hidden />
      ))}

      <div className="pointer-events-none absolute inset-0 p-3 font-mono text-[9px] uppercase leading-relaxed tracking-[0.16em] text-mute [text-shadow:0_1px_4px_#000] md:p-4 md:text-[10px]" aria-hidden>
        <div className="absolute left-4 top-3 md:left-6 md:top-4">
          <div className="flex items-center gap-1.5 text-ink">
            <span className="inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-accent" />
            {sat} · {close ? "MSI" : "VIIRS"}
          </div>
          <div>{isDay ? "True colour" : "Day/Night Band"}</div>
        </div>
        <div className="absolute right-4 top-3 text-right md:right-6 md:top-4">
          <div>Alt {close ? 786 : 824} km · 7.4 km/s</div>
          <div>{close ? "Swath 290 km · 10:30" : `Swath 3,040 km · ${isDay ? "13:30" : "01:30"}`} local</div>
        </div>
        <div className="absolute bottom-3 left-4 md:bottom-4 md:left-6">
          <div className="text-ink">Target · {target.name}</div>
          <div>{where}</div>
        </div>
        <div className="absolute bottom-3 right-4 text-right md:bottom-4 md:right-6">
          <div>
            Scan <span ref={scanNo}>0001</span>
          </div>
          <div>{close ? "Copernicus" : "NASA GIBS"}</div>
        </div>
      </div>

      <div className="absolute inset-x-0 top-1/2 flex -translate-y-1/2 justify-center px-6">
        <div role="status" aria-live="polite" className="label bg-black/60 px-3 py-1.5 text-center !text-ink backdrop-blur-[2px]">
          {status}…
        </div>
      </div>
    </div>
  );
}
