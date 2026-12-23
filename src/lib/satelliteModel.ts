import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/**
 * The spacecraft on the photo's loading screen: a round white body with a big dish at the front, copper plumbing, a navy
 * engine section behind and a blue solar wing on each side. All of it is built here from simple shapes, then merged into
 * one mesh per material, so hundreds of parts cost about a dozen draw calls.
 *
 * Units are metres-ish: the body lies along y with the dish looking down −y, the wings reach out along ±x, and +z is the
 * side the viewer sees, where the best details are.
 */

export function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

/** Repeatable random numbers, so the spacecraft looks the same every time. */
export function rng(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

const colourMap = (c: HTMLCanvasElement) => {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
};

/** White hull plating: panels of slightly different whites, dark seams, rows of rivets. Colour, and height for the bumps. */
function hull() {
  const W = 1024, H = 512;
  const c = canvas(W, H), b = canvas(W, H);
  const x = c.getContext("2d")!, y = b.getContext("2d")!;
  const rand = rng(23);
  x.fillStyle = "#d9d8d2";
  x.fillRect(0, 0, W, H);
  y.fillStyle = "#999";
  y.fillRect(0, 0, W, H);
  const rows = [0, 90, 210, 300, 420, 512];
  for (let r = 0; r < rows.length - 1; r++) {
    const top = rows[r], h = rows[r + 1] - top;
    for (let px = 0; px < W; ) {
      const w = Math.min(W - px, 44 + Math.floor(rand() * 4) * 32);
      const l = 200 + rand() * 24;
      x.fillStyle = `rgb(${l},${l - 1},${l - 6})`;
      x.fillRect(px, top, w, h);
      const lift = 140 + rand() * 40;
      y.fillStyle = `rgb(${lift},${lift},${lift})`;
      y.fillRect(px, top, w, h);
      x.strokeStyle = "rgba(60,62,68,0.75)";
      y.strokeStyle = "#222";
      x.lineWidth = y.lineWidth = 2;
      x.strokeRect(px + 0.5, top + 0.5, w, h);
      y.strokeRect(px + 0.5, top + 0.5, w, h);
      for (let i = 8; i < w - 4; i += 12)
        for (const ry of [top + 7, top + h - 7]) {
          x.fillStyle = "rgba(90,90,95,0.6)";
          x.fillRect(px + i, ry, 2, 2);
          y.fillStyle = "#fff";
          y.fillRect(px + i, ry, 3, 3);
        }
      if (rand() < 0.35) {
        x.fillStyle = "rgba(110,110,112,0.35)";
        y.fillStyle = "#666";
        for (let i = 0; i < 5; i++) {
          x.fillRect(px + 12, top + 18 + i * 9, w * 0.45, 4);
          y.fillRect(px + 12, top + 18 + i * 9, w * 0.45, 4);
        }
      }
      px += w;
    }
  }
  const bump = new THREE.CanvasTexture(b);
  bump.wrapS = bump.wrapT = THREE.RepeatWrapping;
  return { map: colourMap(c), bump };
}

/** The dish: pale panels, faint seams running out from the middle. */
function dishSkin() {
  const c = canvas(1024, 256);
  const x = c.getContext("2d")!;
  const g = x.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, "#dcdbd5");
  g.addColorStop(1, "#c3c2bc");
  x.fillStyle = g;
  x.fillRect(0, 0, 1024, 256);
  x.fillStyle = "rgba(70,72,78,0.4)";
  for (let i = 0; i < 24; i++) x.fillRect((i * 1024) / 24, 0, 2.5, 256);
  for (const v of [70, 150, 215]) x.fillRect(0, v, 1024, 1.6);
  return colourMap(c);
}

/** One solar wing: 8 by 3 bright blue panels in white frames, each a fine weave of cells. */
function solarSkin() {
  const W = 1536, H = 768;
  const c = canvas(W, H);
  const x = c.getContext("2d")!;
  const rand = rng(7);
  const cw = W / 8, ch = H / 3;
  for (let j = 0; j < 3; j++)
    for (let i = 0; i < 8; i++) {
      const l = 0.92 + rand() * 0.16;
      const g = x.createLinearGradient(i * cw, j * ch, (i + 1) * cw, (j + 1) * ch);
      g.addColorStop(0, `rgb(${84 * l},${134 * l},${226 * l})`);
      g.addColorStop(1, `rgb(${50 * l},${96 * l},${196 * l})`);
      x.fillStyle = g;
      x.fillRect(i * cw, j * ch, cw, ch);
    }
  x.strokeStyle = "rgba(12,28,84,0.55)";
  x.lineWidth = 1.5;
  x.beginPath();
  for (let i = 0; i <= 48; i++) {
    x.moveTo((i * W) / 48, 0);
    x.lineTo((i * W) / 48, H);
  }
  for (let j = 0; j <= 24; j++) {
    x.moveTo(0, (j * H) / 24);
    x.lineTo(W, (j * H) / 24);
  }
  x.stroke();
  x.fillStyle = "rgba(190,215,255,0.5)";
  for (let j = 0; j < 72; j++) for (let i = 0; i < 144; i++) if ((i + j) % 2) x.fillRect((i * W) / 144 + 4, (j * H) / 72 + 4, 2.4, 2.4);
  x.fillStyle = "#e9edf2";
  for (let i = 0; i <= 8; i++) x.fillRect(i * cw - 2.5, 0, 5, H);
  for (let j = 0; j <= 3; j++) x.fillRect(0, j * ch - 4, W, 8);
  return colourMap(c);
}

type Mat = "hull" | "white" | "grey" | "navy" | "copper" | "black" | "steel" | "dish" | "cells";

export type Satellite = {
  root: THREE.Group;
  /** Both solar wings: turn about x to follow the sun. */
  wings: THREE.Group;
  /** Tip of the antenna's feed, where the beam starts. */
  feed: THREE.Vector3;
  /** Running lights: `at` is when in each cycle it flashes, 0..1. */
  lamps: { sprite: THREE.Sprite; at: number }[];
};

export function buildSatellite(): Satellite {
  const skin = hull();
  const M: Record<Mat, THREE.MeshStandardMaterial> = {
    hull: new THREE.MeshStandardMaterial({ map: skin.map, color: 0xc8c8c8, bumpMap: skin.bump, bumpScale: 1.4, metalness: 0.12, roughness: 0.5 }),
    white: new THREE.MeshStandardMaterial({ color: 0xb4b3ae, metalness: 0.12, roughness: 0.48 }),
    grey: new THREE.MeshStandardMaterial({ color: 0x9d9d9a, metalness: 0.35, roughness: 0.45 }),
    navy: new THREE.MeshStandardMaterial({ color: 0x1c3158, metalness: 0.45, roughness: 0.38 }),
    copper: new THREE.MeshStandardMaterial({ color: 0xd07a48, metalness: 0.9, roughness: 0.34 }),
    black: new THREE.MeshStandardMaterial({ color: 0x07080b, metalness: 0.4, roughness: 0.35 }),
    steel: new THREE.MeshStandardMaterial({ color: 0xb9bdc3, metalness: 0.9, roughness: 0.3 }),
    dish: new THREE.MeshStandardMaterial({ map: dishSkin(), color: 0xd8d8d8, metalness: 0.15, roughness: 0.45, side: THREE.DoubleSide }),
    cells: new THREE.MeshStandardMaterial({ map: solarSkin(), color: 0x93a8d0, metalness: 0.1, roughness: 0.55, envMapIntensity: 0.6 }),
  };

  // Every part goes into a bag for its group and material; the bags become single meshes at the end.
  type Bag = Map<Mat, THREE.BufferGeometry[]>;
  const body: Bag = new Map(), wing: Bag = new Map();
  let bag = body;
  const put = (m: Mat, g: THREE.BufferGeometry, at?: THREE.Matrix4) => {
    const flat = g.index ? g.toNonIndexed() : g;
    if (flat !== g) g.dispose();
    if (at) flat.applyMatrix4(at);
    bag.set(m, [...(bag.get(m) ?? []), flat]);
  };
  const move = (x: number, y: number, z: number) => new THREE.Matrix4().makeTranslation(x, y, z);
  const SEG = 72;
  const uv = (g: THREE.BufferGeometry, u: number, v: number) => {
    const a = g.getAttribute("uv");
    for (let i = 0; i < a.count; i++) a.setXY(i, a.getX(i) * u, a.getY(i) * v);
    return g;
  };
  /** A round section of the body from y0 to y1. */
  const drum = (m: Mat, r0: number, r1: number, y0: number, y1: number, open = false, u = 1, v = 1) =>
    put(m, uv(new THREE.CylinderGeometry(r1, r0, y1 - y0, SEG, 1, open), u, v), move(0, (y0 + y1) / 2, 0));
  const ring = (m: Mat, r: number, y: number, tube: number) => put(m, new THREE.TorusGeometry(r, tube, 10, SEG).rotateX(Math.PI / 2), move(0, y, 0));
  /** A place on the skin of a round section: x runs around it, y along the body, z straight out. a = 0 faces the viewer. */
  const skinAt = (a: number, y: number, r: number, turn = 0) =>
    new THREE.Matrix4().makeRotationY(a).multiply(move(0, y, r)).multiply(new THREE.Matrix4().makeRotationZ(turn));
  const block = (m: Mat, a: number, y: number, r: number, w: number, h: number, d: number) => put(m, new THREE.BoxGeometry(w, h, d), skinAt(a, y, r));
  const knob = (m: Mat, a: number, y: number, r: number, s: number, h: number) => put(m, new THREE.CylinderGeometry(s * 0.85, s, h, 14).rotateX(Math.PI / 2), skinAt(a, y, r + h / 2));
  const dome = (m: Mat, a: number, y: number, r: number, s: number) => put(m, new THREE.SphereGeometry(s, 16, 10), skinAt(a, y, r));
  const rod = (m: Mat, p: THREE.Vector3, q: THREE.Vector3, r: number, sides = 6) => {
    const k = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), q.clone().sub(p).normalize());
    put(m, new THREE.CylinderGeometry(r, r, p.distanceTo(q), sides), new THREE.Matrix4().compose(p.clone().lerp(q, 0.5), k, new THREE.Vector3(1, 1, 1)));
  };
  const polar = (a: number, y: number, r: number) => new THREE.Vector3(Math.sin(a) * r, y, Math.cos(a) * r);
  /** A pipe lying on the skin through [angle, y, radius] points. */
  const pipe = (m: Mat, pts: [number, number, number][], r: number) =>
    put(m, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(([a, y, q]) => polar(a, y, q)), false, "catmullrom", 0.3), 40, r, 8));
  /** A ribbed radiator. */
  const radiator = (m: Mat, a: number, y: number, r: number, w: number, h: number, n: number) => {
    block(m, a, y, r, w, h, 0.07);
    for (let i = 0; i < n; i++)
      put(m, new THREE.CylinderGeometry((w / n) * 0.4, (w / n) * 0.4, h * 0.94, 10), skinAt(a, y, r + 0.04).multiply(move(((i + 0.5) / n - 0.5) * w, 0, 0)));
  };
  /** A block of dark square windows. */
  const windows = (a: number, y: number, r: number, cols: number, rows: number, s: number) => {
    for (let i = 0; i < cols; i++)
      for (let j = 0; j < rows; j++) block("black", a + ((i - (cols - 1) / 2) * s * 1.4) / r, y + (j - (rows - 1) / 2) * s * 1.4, r, s, s, 0.03);
  };
  const rand = rng(311);

  // ── The dish, its feed on three legs, and the lattice behind it ──
  const VERTEX = -2.05, RIM = 1.62, DEPTH = 0.72;
  const bowl = (r: number) => VERTEX - DEPTH * (r / RIM) ** 2;
  put("dish", new THREE.LatheGeometry(Array.from({ length: 25 }, (_, i) => new THREE.Vector2((i / 24) * RIM + 0.001, bowl((i / 24) * RIM))), 96));
  ring("white", RIM, bowl(RIM), 0.028);
  ring("grey", 0.34, bowl(0.34) - 0.015, 0.018);
  const feed = new THREE.Vector3(0, -3.95, 0);
  for (let i = 0; i < 3; i++) {
    const a = 0.5 + (i * Math.PI * 2) / 3;
    rod("white", polar(a, bowl(1.22), 1.22), polar(a, -3.6, 0.1), 0.026, 8);
    put("grey", new THREE.SphereGeometry(0.055, 10, 8), move(...(polar(a, bowl(1.22), 1.22).toArray() as [number, number, number])));
  }
  drum("white", 0.17, 0.17, -3.72, -3.52);
  drum("grey", 0.2, 0.2, -3.78, -3.72);
  drum("white", 0.11, 0.15, -3.92, -3.78);
  drum("copper", 0.07, 0.09, -3.97, -3.92);
  for (let i = 0; i < 6; i++) knob("grey", (i * Math.PI) / 3, -3.62, 0.16, 0.035, 0.05);
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    rod("grey", polar(a, bowl(RIM) + 0.02, RIM), polar(a, bowl(1.36) + 0.17, 1.4), 0.012, 4);
    rod("grey", polar(a, bowl(1.36) + 0.17, 1.4), polar(a + 0.065, bowl(RIM) + 0.02, RIM), 0.012, 4);
  }
  ring("grey", 1.4, bowl(1.36) + 0.17, 0.016);
  ring("grey", 1.0, bowl(1.0) + 0.2, 0.018);
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2, b = a + Math.PI / 24;
    rod("grey", polar(a, -1.72, 0.7), polar(b, bowl(1.0) + 0.2, 1.0), 0.016, 5);
    rod("grey", polar(b, bowl(1.0) + 0.2, 1.0), polar(a, bowl(1.36) + 0.17, 1.4), 0.014, 5);
    rod("grey", polar(b, bowl(1.0) + 0.2, 1.0), polar(b, bowl(1.0), 1.0), 0.016, 5);
  }

  // ── The neck ──
  drum("grey", 0.5, 0.62, -2.12, -1.95);
  drum("hull", 0.64, 0.64, -1.95, -0.9, false, 1, 0.8);
  ring("white", 0.66, -1.94, 0.035);
  ring("white", 0.67, -1.62, 0.028);
  ring("grey", 0.66, -1.05, 0.05);
  windows(0.1, -1.33, 0.645, 8, 3, 0.085);
  windows(2.6, -1.33, 0.645, 6, 3, 0.085);
  block("navy", -0.85, -1.33, 0.66, 0.22, 0.26, 0.08);
  block("navy", 1.15, -1.36, 0.66, 0.2, 0.3, 0.07);
  for (let i = 0; i < 14; i++) dome(i % 3 ? "white" : "copper", (i / 14) * Math.PI * 2, -1.78, 0.65, 0.032);

  // ── The open ring at the front of the main body ──
  drum("white", 1.07, 1.07, -1.28, -0.92, true);
  put("white", new THREE.RingGeometry(0.93, 1.07, SEG).rotateX(Math.PI / 2), move(0, -1.28, 0));
  put("grey", new THREE.CylinderGeometry(0.93, 0.93, 0.36, SEG, 1, true).scale(-1, 1, 1), move(0, -1.1, 0));
  drum("grey", 1.0, 1.0, -0.97, -0.9);
  ring("white", 1.07, -1.27, 0.035);
  ring("white", 1.09, -0.94, 0.045);
  for (let i = 0; i < 40; i++) block("black", (i / 40) * Math.PI * 2, -1.1, 1.07, 0.085, 0.13, 0.02);

  // ── The main body ──
  drum("hull", 1.0, 1.0, -0.92, 0.78, false, 2, 1);
  ring("white", 1.02, -0.62, 0.03);
  ring("white", 1.03, 0.62, 0.035);
  ring("grey", 1.02, 0.76, 0.05);
  // Facing the viewer: dark windows, navy radiators, a perforated plate, copper patches, white tanks.
  windows(-0.52, 0.22, 1.01, 5, 3, 0.115);
  radiator("navy", -0.62, -0.3, 1.0, 0.5, 0.34, 8);
  radiator("navy", -1.25, 0.05, 1.0, 0.34, 0.5, 5);
  radiator("navy", 0.72, -0.36, 1.0, 0.3, 0.36, 5);
  radiator("navy", 0.62, 0.38, 1.0, 0.26, 0.3, 4);
  block("navy", -0.08, -0.32, 1.0, 0.22, 0.24, 0.09);
  block("white", 0.27, 0.02, 0.985, 0.62, 0.72, 0.09);
  block("grey", 0.27, 0.05, 1.0, 0.44, 0.46, 0.1);
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 4; j++)
      put("black", new THREE.CylinderGeometry(0.021, 0.021, 0.02, 10).rotateX(Math.PI / 2), skinAt(0.27, 0.05, 1.052).multiply(move((i - 1.5) * 0.1, (j - 1.5) * 0.105, 0)));
  const patch = (a: number, y: number, r: number, s: number) => {
    block("copper", a, y, r, s, s, 0.05);
    for (let i = 0; i < 5; i++) put("copper", new THREE.BoxGeometry(s * 0.9, s * 0.07, 0.03), skinAt(a, y, r + 0.035).multiply(move(0, ((i - 2) * s) / 5.4, 0)));
  };
  patch(0.98, 0.3, 1.0, 0.24);
  patch(1.0, -0.04, 1.0, 0.18);
  patch(-1.0, 0.5, 1.0, 0.16);
  patch(2.4, 0.1, 1.0, 0.3);
  for (const [a, y] of [[-0.12, 0.45], [0.03, 0.45]]) put("white", new THREE.CapsuleGeometry(0.075, 0.22, 6, 14), skinAt(a, y, 1.03, Math.PI / 2));
  for (const [a, y, s] of [[0.62, -0.02, 0.055], [0.5, -0.52, 0.06], [-0.3, -0.52, 0.045], [-0.95, -0.5, 0.06], [1.25, -0.4, 0.07], [-0.18, 0.0, 0.05]]) dome("copper", a, y, 1.01, s);
  for (const [a, y] of [[0.02, -0.08], [0.55, 0.12], [-0.28, -0.08]]) knob("navy", a, y, 1.0, 0.05, 0.05);
  // The rest of the way round.
  for (const a of [1.9, 2.9, 3.9, 4.6]) radiator("navy", a, 0.12, 1.0, 0.42, 0.5, 7);
  windows(3.4, -0.35, 1.01, 5, 2, 0.115);
  // Copper plumbing.
  pipe("copper", [[-0.2, -1.2, 1.1], [0.1, -1.0, 1.13], [0.35, -0.86, 1.07], [0.8, -0.8, 1.06], [1.2, -0.84, 1.07], [1.6, -1.0, 1.13], [1.75, -1.24, 1.1]], 0.026);
  pipe("copper", [[-1.75, -1.2, 1.1], [-1.5, -0.95, 1.13], [-1.3, -0.75, 1.06], [-0.9, -0.72, 1.05], [-0.7, -0.74, 1.05]], 0.03);
  pipe("copper", [[1.15, -0.7, 1.04], [1.12, -0.2, 1.06], [1.18, 0.2, 1.05], [1.1, 0.7, 1.08], [1.0, 1.0, 1.08], [0.9, 1.35, 1.0]], 0.024);
  pipe("white", [[-1.45, -0.7, 1.03], [-1.5, -0.1, 1.06], [-1.42, 0.55, 1.05]], 0.03);
  // Small fittings everywhere, thicker towards the ends and the sides.
  for (let i = 0; i < 260; i++) {
    const a = rand() * Math.PI * 2, front = Math.min(a, Math.PI * 2 - a) < 1.05;
    const y = front || rand() < 0.4 ? (rand() < 0.5 ? -0.86 + rand() * 0.2 : 0.52 + rand() * 0.2) : -0.8 + rand() * 1.4;
    const s = 0.02 + rand() ** 2 * 0.05, m: Mat = rand() < 0.68 ? "white" : rand() < 0.6 ? "grey" : "copper";
    if (rand() < 0.5) knob(m, a, y, 1.0, s, 0.02 + rand() * 0.07);
    else block(m, a, y, 1.01, s * (1 + rand() * 3), s * (1 + rand() * 1.5), 0.04 + rand() * 0.08);
  }

  // ── The band of navy louvres, then the white collar the wings hang from ──
  drum("grey", 0.96, 0.96, 0.78, 1.14);
  for (let i = 0; i < 52; i++) {
    const a = (i / 52) * Math.PI * 2;
    if (i % 13 === 5) patch(a + 0.06, 0.96, 0.97, 0.2);
    else if (i % 13 !== 6) block("navy", a, 0.96, 0.98, 0.082, 0.27, 0.13);
  }
  ring("white", 1.0, 1.15, 0.045);
  drum("hull", 0.95, 0.95, 1.14, 1.78, false, 2, 0.4);
  ring("copper", 0.965, 1.27, 0.022);
  ring("grey", 0.96, 1.76, 0.03);
  for (const a of [-0.35, 0.75, 2.3, 4.1]) patch(a, 1.5, 0.95, 0.24);
  radiator("navy", 0.28, 1.5, 0.95, 0.26, 0.26, 5);
  dome("copper", 0.02, 1.52, 0.95, 0.055);
  for (let i = 0; i < 60; i++) knob(rand() < 0.8 ? "white" : "copper", rand() * Math.PI * 2, 1.22 + rand() * 0.48, 0.95, 0.018 + rand() * 0.03, 0.02 + rand() * 0.05);

  // ── The navy engine section ──
  drum("white", 0.95, 0.76, 1.78, 2.02);
  drum("navy", 0.76, 0.76, 2.02, 3.0);
  for (const y of [2.06, 2.55, 2.96]) ring("navy", 0.775, y, 0.035);
  windows(0.15, 2.3, 0.765, 3, 3, 0.09);
  patch(0.62, 2.32, 0.76, 0.2);
  patch(-1.3, 2.3, 0.76, 0.2);
  for (let i = 0; i < 9; i++) block("navy", -0.72 + i * 0.075, 2.3, 0.78, 0.035, 0.36, 0.1);
  for (let i = 0; i < 9; i++) block("navy", 1.5 + i * 0.09, 2.3, 0.78, 0.04, 0.36, 0.1);
  for (const a of [-0.95, 0.95, 2.4, 3.9]) put("navy", new THREE.CapsuleGeometry(0.1, 0.3, 6, 14), skinAt(a, 2.76, 0.8));
  for (let i = 0; i < 90; i++) {
    const a = rand() * Math.PI * 2, y = 2.62 + rand() * 0.3, s = 0.02 + rand() * 0.04;
    if (rand() < 0.5) knob("navy", a, y, 0.76, s, 0.03 + rand() * 0.07);
    else block(rand() < 0.93 ? "navy" : "copper", a, y, 0.77, s * 2.4, s * 1.5, 0.05 + rand() * 0.08);
  }
  drum("navy", 0.6, 0.6, 3.0, 3.34);
  for (let i = 0; i < 26; i++) block("black", (i / 26) * Math.PI * 2, 3.17, 0.6, 0.07, 0.14, 0.03);
  drum("navy", 0.7, 0.7, 3.34, 3.46);
  for (let i = 0; i < 18; i++) block("navy", (i / 18) * Math.PI * 2, 3.5, 0.63, 0.12, 0.12, 0.1);
  drum("steel", 0.3, 0.46, 3.46, 3.78, true);
  put("steel", new THREE.CylinderGeometry(0.45, 0.29, 0.32, 40, 1, true).scale(-1, 1, 1), move(0, 3.62, 0));

  // ── The wings ──
  const HINGE = 1.3, LONG = 4.15, WIDE = 2.55, ROOT = 1.62;
  bag = wing;
  for (const side of [-1, 1]) {
    const across = (x0: number, x1: number, r: number, m: Mat) => rod(m, new THREE.Vector3(side * x0, 0, 0), new THREE.Vector3(side * x1, 0, 0), r, 20);
    across(0.9, 1.18, 0.2, "white");
    across(1.18, 1.24, 0.24, "copper");
    across(1.24, 1.42, 0.15, "steel");
    rod("steel", new THREE.Vector3(side * 1.4, 0, -0.08), new THREE.Vector3(side * (ROOT + LONG), 0, -0.08), 0.045, 12);
    across(1.42, ROOT, 0.06, "steel");
    for (const y of [-1, 1]) rod("steel", new THREE.Vector3(side * 1.36, 0, -0.03), new THREE.Vector3(side * ROOT, y * WIDE * 0.4, -0.03), 0.03, 8);
    const mid = side * (ROOT + LONG / 2);
    put("white", new THREE.BoxGeometry(LONG + 0.05, WIDE + 0.05, 0.045), move(mid, 0, -0.005));
    put("cells", new THREE.PlaneGeometry(LONG, WIDE), move(mid, 0, 0.02));
    for (let i = 0; i <= 8; i++) put("grey", new THREE.BoxGeometry(0.035, WIDE, 0.04), move(side * (ROOT + (i / 8) * LONG), 0, -0.045));
    for (const y of [-0.32, 0.32]) put("grey", new THREE.BoxGeometry(LONG, 0.04, 0.05), move(mid, y * WIDE, -0.05));
  }

  const root = new THREE.Group(), wings = new THREE.Group();
  wings.position.y = HINGE;
  root.add(wings);
  for (const [group, parts] of [[root, body], [wings, wing]] as const)
    for (const [m, list] of parts) {
      const mesh = new THREE.Mesh(mergeGeometries(list), M[m]);
      for (const g of list) g.dispose();
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
    }

  // ── Running lights: red and green on the wing tips, white strobes fore and aft ──
  const g = canvas(64, 64), gx = g.getContext("2d")!;
  const glow = gx.createRadialGradient(32, 32, 0, 32, 32, 32);
  glow.addColorStop(0, "#fff");
  glow.addColorStop(0.12, "rgba(255,255,255,0.85)");
  glow.addColorStop(0.35, "rgba(255,255,255,0.18)");
  glow.addColorStop(1, "rgba(255,255,255,0)");
  gx.fillStyle = glow;
  gx.fillRect(0, 0, 64, 64);
  const spark = new THREE.CanvasTexture(g);
  const lamp = (group: THREE.Group, color: number, x: number, y: number, z: number, s: number, at: number) => {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: spark, color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    sprite.position.set(x, y, z);
    sprite.scale.setScalar(s);
    group.add(sprite);
    return { sprite, at };
  };
  const tip = ROOT + LONG + 0.04;
  const lamps = [
    lamp(wings, 0xff3a24, -tip, WIDE / 2, 0.08, 0.8, 0),
    lamp(wings, 0x39ff7a, tip, WIDE / 2, 0.08, 0.8, 0.08),
    lamp(root, 0xffffff, 0, 3.4, 0.76, 0.9, 0.5),
    lamp(root, 0xffb066, 0, -4.02, 0, 0.8, 0.5),
  ];
  return { root, wings, feed, lamps };
}
