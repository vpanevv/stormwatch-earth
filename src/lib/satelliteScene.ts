import * as THREE from "three";
import { buildSatellite, canvas, rng } from "./satelliteModel";

/**
 * The satellite on the photo's loading screen: a small 3D scene of the spacecraft flying in over the real map, stopping
 * above the target and scanning it. Drawn in its own canvas, thrown away when the photo arrives.
 *
 * The world is set around the target, in Earth radii: the target is the origin, +y up, +x east, −z north, and the
 * Earth's centre sits at (0, −1, 0). The camera hangs south of the target looking north, so the map reads the right way up.
 */

export type SatelliteKind = "sentinel" | "noaa";
export type SceneOptions = {
  kind: SatelliteKind;
  night: boolean;
  lat: number;
  lon: number;
  /** Fly on along the orbit instead of stopping over one place. */
  roam: boolean;
  /** One still picture instead of a film. */
  still: boolean;
  /** Where the target is on screen (fractions of the frame), once a frame; null when it is out of view. */
  onTarget: (x: number, y: number, on: boolean) => void;
};

const RAD = Math.PI / 180;
/** Both orbits lean about 13° off the meridian here, and fly at ~0.125 Earth radii. */
const TRACK_LEAN = 13 * RAD;
const ALTITUDE = 0.112;
/** Metres of spacecraft to Earth radii: far larger than life, or it would be a dot. */
const MODEL_SCALE = 0.016;
/** Where it hangs seen from the target: to the right and beyond, so its dish looks down at the place and towards us. */
const ASIDE = 0.046;
const BEYOND = 0.05;
/** Half the strip on the ground (radians): VIIRS's real 3,040 km; Sentinel-2's 290 km drawn twice as wide, to be seen. */
const SWATH = { noaa: 0.238, sentinel: 0.046 };
const SWEEP_S = 3.4;
const SWEEP_HALF = 0.1;

const TEX = "/textures/";

// ── The Earth below ─────────────────────────────────────────────────────────────────────────────────────────
const earthVertex = /* glsl */ `
varying vec3 vN;
varying vec3 vP;
void main() {
  vN = normalize(position);
  vP = (modelMatrix * vec4(position, 1.0)).xyz;
  gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
}`;

const earthFragment = /* glsl */ `
uniform sampler2D uBase;    // the whole map
uniform sampler2D uDetail;  // the same, sharper, around the target
uniform sampler2D uClouds;
uniform vec4 uRect;         // detail: left, top, width, height in map fractions
uniform float uDetailOn;
uniform float uBaseOn;
uniform float uCloudsOn;
uniform float uNight;
uniform float uDrift;
uniform mat3 uGeo;          // scene axes to the globe's own
uniform vec3 uSun;
uniform vec3 uTrack;        // the way the satellite flies, at the target
uniform vec3 uCross;
uniform float uScan;        // the line being scanned, radians along the track
uniform float uLo;
uniform float uHi;
uniform float uSwath;
uniform float uScanOn;
uniform float uWhisk;       // VIIRS: where across the strip its telescope looks (-1..1), or 9 for a camera that sees it all
varying vec3 vN;
varying vec3 vP;
const float PI = 3.14159265;
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec2 unwrap(vec2 d) { d.x -= floor(d.x + 0.5); return d; }
void main() {
  vec3 n = normalize(vN);
  vec3 g = uGeo * n;
  vec2 uv = vec2(atan(g.y, g.x) / (2.0 * PI) + 0.5, 0.5 - asin(clamp(g.z, -1.0, 1.0)) / PI);
  vec2 dx = unwrap(dFdx(uv)), dy = unwrap(dFdy(uv));
  vec3 map = textureGrad(uBase, uv, dx, dy).rgb * uBaseOn;
  vec2 q = vec2(fract(uv.x - uRect.x), uv.y - uRect.y) / uRect.zw;
  if (uDetailOn > 0.0 && q.x > 0.0 && q.x < 1.0 && q.y > 0.0 && q.y < 1.0) {
    vec2 e = smoothstep(vec2(0.0), vec2(0.12), q) * smoothstep(vec2(0.0), vec2(0.12), 1.0 - q);
    map = mix(map, textureGrad(uDetail, q, dx / uRect.zw, dy / uRect.zw).rgb, e.x * e.y * uDetailOn);
  }
  vec2 cuv = uv - vec2(uDrift, 0.0);
  float cloud = smoothstep(0.14, 0.85, textureGrad(uClouds, cuv, dx, dy).r) * uCloudsOn;
  vec3 V = normalize(cameraPosition - vP);
  float nl = dot(n, uSun);
  float rim = pow(1.0 - max(dot(n, V), 0.0), 3.0);

  vec3 col;
  if (uNight > 0.5) {
    float l = luma(map);
    float lights = pow(smoothstep(0.03, 0.75, l), 1.25);
    vec3 moon = vec3(0.20, 0.27, 0.42);
    col = map * vec3(0.5, 0.65, 1.0) * 0.5 + moon * 0.02;
    col += mix(vec3(1.0, 0.5, 0.17), vec3(1.0, 0.84, 0.6), lights) * lights * 2.6 * (1.0 - cloud * 0.6);
    col = mix(col, moon * 0.3, cloud * 0.5);
    col = mix(col, vec3(0.05, 0.13, 0.26), rim * 0.8);
  } else {
    float l = luma(map);
    float sea = smoothstep(0.015, 0.06, map.b - map.r * 1.25);
    vec3 land = pow(mix(vec3(l), map, 0.92), vec3(1.14)) * 1.45;
    col = mix(land, mix(vec3(l), map, 0.6) * vec3(0.32, 0.5, 0.72), sea);
    float light = clamp(nl, 0.0, 1.0);
    vec3 H = normalize(uSun + V);
    col *= 1.6 * light * (1.0 - 0.3 * smoothstep(0.14, 0.85, textureGrad(uClouds, cuv + vec2(-0.0012, 0.0010), dx, dy).r) * uCloudsOn);
    col += vec3(1.0, 0.95, 0.86) * pow(max(dot(n, H), 0.0), 60.0) * 0.4 * sea * (1.0 - cloud);
    col = mix(col, vec3(1.05, 1.08, 1.12) * light, cloud * 0.86);
    col = mix(col, vec3(0.32, 0.55, 0.95) * (0.35 + light), rim * rim * 0.4 + rim * 0.3);
  }

  // The strip the satellite is reading: fresh behind the line, dying away until it is read again.
  float s = atan(dot(n, uTrack), n.y);
  float c = asin(clamp(dot(n, uCross), -1.0, 1.0)) / uSwath;
  float in1 = 1.0 - smoothstep(0.985, 1.0, abs(c));
  float len = uHi - uLo;
  float inS = step(uLo, s) * step(s, uHi) * in1;
  float age = fract((uScan - s) / len);
  float fresh = exp(-age * 3.2) * inS * uScanOn;
  vec3 tint = uNight > 0.5 ? vec3(1.0, 0.62, 0.3) : vec3(1.0, 0.72, 0.45);
  vec2 cell = vec2(s, c * uSwath) / 0.0052;
  vec2 fw = fwidth(cell);
  vec2 grid = smoothstep(vec2(0.5) - fw * 1.2, vec2(0.5), abs(fract(cell) - 0.5)) * (1.0 - smoothstep(vec2(0.3), vec2(0.7), fw));
  col *= 1.0 + fresh * 0.55;
  col += tint * fresh * (0.035 + 0.15 * max(grid.x, grid.y));
  float edge = (1.0 - smoothstep(0.0, fwidth(c) * 1.6, abs(abs(c) - 1.0))) * step(uLo, s) * step(s, uHi);
  col += tint * edge * 0.32 * uScanOn;
  float w = fwidth(s);
  float d = abs(s - uScan);
  float across = uWhisk > 5.0 ? 1.0 : 0.3 + 1.5 * smoothstep(0.35, 0.0, uWhisk - c) * step(c, uWhisk);
  col += tint * in1 * across * uScanOn * ((1.0 - smoothstep(w * 0.6, w * 2.0, d)) * 1.7 + exp(-d * 260.0) * 0.55);

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** The thin blue line: brightness by how close each line of sight passes to the ground. */
const airFragment = /* glsl */ `
uniform vec3 uCentre;
uniform vec3 uSun;
uniform float uNight;
varying vec3 vP;
void main() {
  vec3 d = normalize(vP - cameraPosition);
  vec3 o = cameraPosition - uCentre;
  vec3 near = o - dot(o, d) * d;
  float r = length(near);
  float h = max(r - 1.0, 0.0);
  float glow = exp(-h / 0.0055) * 0.85 + exp(-h / 0.016) * 0.2;
  float lit = uNight > 0.5 ? 0.16 : smoothstep(-0.2, 0.5, dot(normalize(near), uSun)) * 1.05;
  vec3 col = mix(vec3(0.16, 0.42, 1.0), vec3(0.6, 0.82, 1.0), exp(-h / 0.005));
  if (uNight > 0.5) col = mix(col, vec3(0.35, 0.9, 0.55), exp(-pow((h - 0.0145) / 0.003, 2.0)) * 0.55);
  gl_FragColor = vec4(col * glow * lit * smoothstep(0.06, 0.03, h), 1.0);
  #include <colorspace_fragment>
}`;

const beamVertex = /* glsl */ `
attribute vec2 aAt;  // across the fan (-1..1), and down it (0 at the lens, 1 on the ground)
varying vec2 vAt;
void main() {
  vAt = aAt;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}`;
const beamFragment = /* glsl */ `
uniform float uOn;
uniform float uWhisk;
uniform float uTime;
uniform float uNight;
varying vec2 vAt;
void main() {
  float x = vAt.x / max(vAt.y, 0.001);
  float edge = smoothstep(1.0, 0.9, abs(x));
  float a;
  if (uWhisk > 5.0) {
    // A camera sees the whole strip at once: an even fan of light.
    a = 0.1 + 0.03 * sin(x * 34.0 + 1.3) * sin(x * 13.0);
    a += 0.16 * smoothstep(0.9, 0.985, abs(x));
  } else {
    // A turning telescope: one ray running across, its trail fading behind it.
    float behind = uWhisk - x;
    a = 0.035 + 0.36 * step(0.0, behind) * exp(-behind * 8.0) + 0.07 * smoothstep(0.95, 0.995, abs(x));
  }
  float down = mix(1.7, 0.6, sqrt(vAt.y)) * (0.92 + 0.08 * sin(vAt.y * 60.0 - uTime * 9.0));
  vec3 col = mix(vec3(1.0, 0.58, 0.24), vec3(1.0, 0.86, 0.68), (1.0 - vAt.y) * 0.7);
  gl_FragColor = vec4(col * a * edge * down * uOn * (uNight > 0.5 ? 0.62 : uWhisk > 5.0 ? 0.85 : 0.65), 1.0);
  #include <colorspace_fragment>
}`;

/** A map file as a texture: resized or cut by the browser off the main thread, so nothing stutters. */
async function mapTexture(file: string, cut: (w: number, h: number) => { x: number; y: number; w: number; h: number } | null, width: number, colour: boolean, signal: AbortSignal) {
  const res = await fetch(TEX + file, { signal, priority: "low" } as RequestInit);
  if (!res.ok) throw new Error(`${file} ${res.status}`);
  const whole = await createImageBitmap(await res.blob());
  signal.throwIfAborted();
  const c = cut(whole.width, whole.height) ?? { x: 0, y: 0, w: whole.width, h: whole.height };
  const w = Math.min(width, Math.round(c.w));
  const h = Math.round((c.h * w) / c.w);
  // Drawn on a canvas rather than asking for a resized bitmap, which Safari does not always honour.
  const cv = canvas(w, h);
  const ctx = cv.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(whole, c.x, c.y, c.w, c.h, 0, 0, w, h);
  if (c.x + c.w > whole.width) ctx.drawImage(whole, c.x - whole.width, c.y, c.w, c.h, 0, 0, w, h); // across the date line
  whole.close();
  const t = new THREE.CanvasTexture(cv);
  t.flipY = false;
  t.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = c.w >= 4 * c.h ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  return { t, rect: new THREE.Vector4(c.x / whole.width || 0, c.y / whole.height || 0, 1, 1), w: c.w, h: c.h };
}

/** What the foil and the solar cells reflect: black sky, the bright Earth below, the sun. */
function surroundings(renderer: THREE.WebGLRenderer, sun: THREE.Vector3, night: boolean) {
  const scene = new THREE.Scene();
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: { uSun: { value: sun }, uNight: { value: night ? 1 : 0 } },
    vertexShader: "varying vec3 vD; void main() { vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: /* glsl */ `
      uniform vec3 uSun; uniform float uNight; varying vec3 vD;
      void main() {
        vec3 d = normalize(vD);
        float down = smoothstep(-0.28, -0.42, d.y);
        float patches = 0.6 + 0.4 * sin(d.x * 9.0 + 1.0) * sin(d.z * 11.0);
        vec3 earth = uNight > 0.5 ? vec3(0.05, 0.05, 0.075) + vec3(0.5, 0.24, 0.08) * pow(patches, 6.0) * 0.5 : mix(vec3(0.12, 0.26, 0.5), vec3(0.75, 0.8, 0.86), patches * patches * 0.7);
        vec3 limb = (uNight > 0.5 ? vec3(0.06, 0.13, 0.24) : vec3(0.45, 0.75, 1.3)) * exp(-pow((d.y + 0.3) / 0.05, 2.0));
        float s = max(dot(d, uSun), 0.0);
        vec3 key = uNight > 0.5 ? vec3(0.55, 0.68, 1.0) * (pow(s, 90.0) * 5.0 + pow(s, 5.0) * 0.3 + 0.03 * smoothstep(-0.5, 0.6, d.z)) : vec3(1.0, 0.95, 0.86) * (pow(s, 260.0) * 34.0 + pow(s, 5.0) * 0.8 + 0.1 * smoothstep(-0.5, 0.6, d.z));
        gl_FragColor = vec4(vec3(0.006, 0.008, 0.013) + earth * down + limb + key, 1.0);
      }`,
  });
  const g = new THREE.SphereGeometry(5, 32, 24);
  scene.add(new THREE.Mesh(g, m));
  const pm = new THREE.PMREMGenerator(renderer);
  const rt = pm.fromScene(scene, 0.012);
  pm.dispose();
  g.dispose();
  m.dispose();
  return rt;
}

const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Starts the scene inside `host`; call the returned function to stop it and free everything. Throws without WebGL. */
export function startSatelliteScene(host: HTMLElement, o: SceneOptions): () => void {
  const small = host.clientWidth < 600;
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = o.night ? 1.05 : 0.95;
  renderer.shadowMap.enabled = true;
  renderer.setClearColor(0x010205);
  const el = renderer.domElement;
  el.className = "absolute inset-0 h-full w-full";
  host.appendChild(el);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(36, 1.6, 0.01, 6);
  const centre = new THREE.Vector3(0, -1, 0);

  // Where the sun really is when each satellite passes: mid-morning, or early afternoon. By night, moonlight.
  const sun = new THREE.Vector3(o.night ? -0.55 : o.kind === "sentinel" ? 0.62 : -0.5, o.night ? 0.75 : 0.72, o.night ? 0.35 : 0.62).normalize();
  const env = surroundings(renderer, sun, o.night);
  scene.environment = env.texture;
  scene.environmentIntensity = o.night ? 1.5 : 1;
  const key = new THREE.DirectionalLight(o.night ? 0xa9c1ff : 0xfff1dc, o.night ? 1.5 : 4.2);
  key.castShadow = true;
  key.shadow.mapSize.setScalar(small ? 1024 : 2048);
  key.shadow.bias = -0.0006;
  key.shadow.normalBias = 0.0004;
  const sc = key.shadow.camera;
  sc.left = sc.bottom = -0.13;
  sc.right = sc.top = 0.13;
  sc.near = 0.1;
  sc.far = 1;
  // Cold light from the far side draws the craft's outline against space.
  const edge = new THREE.DirectionalLight(0x7fb0ff, o.night ? 1.1 : 0.9);
  edge.position.set(-0.7, 0.25, -0.65);
  scene.add(key, key.target, edge);

  // Stars.
  const rand = rng(97);
  const stars = new THREE.BufferGeometry();
  const sp: number[] = [], scol: number[] = [];
  for (let i = 0; i < 1100; i++) {
    const a = rand() * Math.PI * 2, y = rand() * 1.4 - 0.7, r = Math.sqrt(1 - y * y);
    sp.push(Math.cos(a) * r * 4.5, y * 4.5, Math.sin(a) * r * 4.5);
    const b = 0.15 + rand() ** 5 * 0.85, warm = rand();
    scol.push(b * (0.85 + warm * 0.15), b * 0.92, b * (1.05 - warm * 0.2));
  }
  stars.setAttribute("position", new THREE.Float32BufferAttribute(sp, 3));
  stars.setAttribute("color", new THREE.Float32BufferAttribute(scol, 3));
  const dot = canvas(16, 16);
  const dc = dot.getContext("2d")!;
  const dg = dc.createRadialGradient(8, 8, 0, 8, 8, 8);
  dg.addColorStop(0, "#fff");
  dg.addColorStop(0.35, "rgba(255,255,255,0.75)");
  dg.addColorStop(1, "rgba(255,255,255,0)");
  dc.fillStyle = dg;
  dc.fillRect(0, 0, 16, 16);
  scene.add(new THREE.Points(stars, new THREE.PointsMaterial({ map: new THREE.CanvasTexture(dot), size: small ? 2.6 : 3.4, sizeAttenuation: false, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })));

  // The way it flies: Sentinel-2's morning pass and every night pass come down from the north, VIIRS's day pass goes up.
  const down = o.kind === "sentinel" || o.night;
  const track = new THREE.Vector3(-Math.sin(TRACK_LEAN), 0, down ? Math.cos(TRACK_LEAN) : -Math.cos(TRACK_LEAN));
  const up = new THREE.Vector3(0, 1, 0);
  const cross = up.clone().cross(track).normalize();

  const la = o.lat * RAD, lo = o.lon * RAD;
  const east = new THREE.Vector3(-Math.sin(lo), Math.cos(lo), 0);
  const top = new THREE.Vector3(Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la));
  const south = new THREE.Vector3(Math.sin(la) * Math.cos(lo), Math.sin(la) * Math.sin(lo), -Math.cos(la));
  const geo = new THREE.Matrix3().set(east.x, top.x, south.x, east.y, top.y, south.y, east.z, top.z, south.z);

  const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  blank.needsUpdate = true;
  const swath = SWATH[o.kind];
  const E = {
    uBase: { value: blank as THREE.Texture },
    uDetail: { value: blank as THREE.Texture },
    uClouds: { value: blank as THREE.Texture },
    uRect: { value: new THREE.Vector4(0, 0, 1, 1) },
    uDetailOn: { value: 0 },
    uBaseOn: { value: 0 },
    uCloudsOn: { value: 0 },
    uNight: { value: o.night ? 1 : 0 },
    uDrift: { value: 0 },
    uGeo: { value: geo },
    uSun: { value: sun },
    uTrack: { value: track },
    uCross: { value: cross },
    uScan: { value: 0 },
    uLo: { value: -SWEEP_HALF },
    uHi: { value: SWEEP_HALF },
    uSwath: { value: swath },
    uScanOn: { value: 0 },
    uWhisk: { value: 9 },
  };
  const earth = new THREE.Mesh(new THREE.SphereGeometry(1, 192, 128), new THREE.ShaderMaterial({ uniforms: E, vertexShader: earthVertex, fragmentShader: earthFragment }));
  earth.position.copy(centre);
  scene.add(earth);
  const air = new THREE.Mesh(
    new THREE.SphereGeometry(1.07, 96, 64),
    new THREE.ShaderMaterial({
      uniforms: { uCentre: { value: centre }, uSun: { value: sun }, uNight: { value: o.night ? 1 : 0 } },
      vertexShader: earthVertex,
      fragmentShader: airFragment,
      side: THREE.BackSide,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  air.position.copy(centre);
  scene.add(air);

  const { root: craft, wings, feed, lamps } = buildSatellite();
  craft.scale.setScalar(MODEL_SCALE);
  scene.add(craft);

  // The beam: a fan from the dish's feed to the line on the ground, rebuilt as both move.
  const FAN = 48, DEEP = 10;
  const fan = new THREE.BufferGeometry();
  const fp = new Float32Array((FAN + 1) * (DEEP + 1) * 3);
  const fa: number[] = [], fi: number[] = [];
  for (let j = 0; j <= DEEP; j++)
    for (let i = 0; i <= FAN; i++) {
      fa.push(((i / FAN) * 2 - 1) * (j / DEEP), j / DEEP);
      if (i < FAN && j < DEEP) {
        const k = j * (FAN + 1) + i;
        fi.push(k, k + 1, k + FAN + 1, k + 1, k + FAN + 2, k + FAN + 1);
      }
    }
  fan.setAttribute("position", new THREE.BufferAttribute(fp, 3));
  fan.setAttribute("aAt", new THREE.Float32BufferAttribute(fa, 2));
  fan.setIndex(fi);
  const B = { uOn: { value: 0 }, uWhisk: { value: 9 }, uTime: { value: 0 }, uNight: { value: o.night ? 1 : 0 } };
  const beam = new THREE.Mesh(
    fan,
    new THREE.ShaderMaterial({ uniforms: B, vertexShader: beamVertex, fragmentShader: beamFragment, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
  );
  beam.frustumCulled = false;
  scene.add(beam);

  const size = () => {
    const w = Math.max(1, host.clientWidth), h = Math.max(1, host.clientHeight);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // Square (the Arctic) and very wide (the whole Earth) frames keep the satellite whole.
    camera.fov = camera.aspect < 1.35 ? 44 : camera.aspect > 2 ? 37 : 36;
    camera.updateProjectionMatrix();
  };
  size();

  const pos = new THREE.Vector3(), u = new THREE.Vector3(), f = new THREE.Vector3(), r = new THREE.Vector3(), v = new THREE.Vector3(), w = new THREE.Vector3();
  const basis = new THREE.Matrix4();
  const look = new THREE.Vector3(), aim = new THREE.Vector3();
  const fades = { base: 0, detail: 0, clouds: 0 };
  const loaded = { base: false, detail: false, clouds: false };

  const draw = (t: number, dt: number) => {
    for (const k of ["base", "detail", "clouds"] as const) if (loaded[k]) fades[k] = o.still ? 1 : Math.min(1, fades[k] + dt / 0.7);
    E.uBaseOn.value = fades.base;
    E.uDetailOn.value = fades.detail;
    E.uCloudsOn.value = fades.clouds * (o.kind === "sentinel" ? 0.75 : 1);
    E.uDrift.value = t * 0.00006;

    // Flies in, slows over the target and stays with it (or keeps going, for the whole Earth).
    const from = down ? -0.5 : -0.3;
    const arrive = Math.exp(-t / 1.15) * (1 + t / 1.15);
    const beyond = down ? -BEYOND : BEYOND;
    const a = from * arrive + beyond + 0.01 * Math.sin(t * 0.5) * (1 - arrive);
    const side = ASIDE * Math.min(1, camera.aspect / 1.6) * (cross.x < 0 ? -1 : 1);
    pos.copy(up).multiplyScalar(Math.cos(a)).addScaledVector(track, Math.sin(a)).addScaledVector(cross, side).normalize().multiplyScalar(1 + ALTITUDE).add(centre);

    // The scan, once it is nearly there.
    const on = o.still ? 1 : smooth(1.7, 2.6, t);
    const p = o.still ? 0.62 : ((t - 1.7) / SWEEP_S + 1) % 1;
    const s = -SWEEP_HALF + p * 2 * SWEEP_HALF;

    // The dish looks a little to our side of the target and leans after the scan; the wings spread square to that.
    aim.set(0, 0, 0.055).addScaledVector(track, 0.022 * Math.sin((p - 0.25) * Math.PI * 2) * on);
    u.copy(pos).sub(aim).normalize();
    r.set(0.8, -0.24, 0.52).addScaledVector(u, -(0.8 * u.x - 0.24 * u.y + 0.52 * u.z)).normalize();
    f.crossVectors(r, u);
    craft.position.copy(pos);
    craft.quaternion.setFromRotationMatrix(basis.makeBasis(r, u, f));
    craft.rotateY(Math.sin(t * 0.37) * 0.07);
    craft.rotateZ(Math.sin(t * 0.53 + 1) * 0.02);
    craft.updateMatrixWorld();
    // The wings lean towards the sun about their long axis.
    v.copy(sun).applyQuaternion(craft.quaternion.clone().invert());
    wings.rotation.x = THREE.MathUtils.clamp(Math.atan2(-v.y, v.z), -0.5, 0.5) + Math.sin(t * 0.31) * 0.05;
    for (const l of lamps) {
      const q = (t / 1.6 + 1 - l.at) % 1;
      l.sprite.material.opacity = o.still ? 0.7 : 0.12 + 0.88 * Math.exp(-q * 9);
    }
    key.target.position.copy(pos);
    key.position.copy(pos).addScaledVector(sun, 0.5);

    // VIIRS turns about once every 1.8 s, looking at the Earth for a third of it; shown slower than it flies.
    const whisk = o.kind === "noaa" ? (o.still ? 0.35 : ((t * 0.85) % 1) * 2.5 - 1.1) : 9;
    E.uScan.value = s;
    E.uScanOn.value = on;
    E.uWhisk.value = B.uWhisk.value = whisk;
    B.uOn.value = on;
    B.uTime.value = t;
    v.copy(feed);
    craft.localToWorld(v);
    for (let i = 0; i <= FAN; i++) {
      const c = ((i / FAN) * 2 - 1) * swath;
      w.copy(up).multiplyScalar(Math.cos(s)).addScaledVector(track, Math.sin(s)).multiplyScalar(Math.cos(c)).addScaledVector(cross, Math.sin(c)).multiplyScalar(1.0005).add(centre);
      for (let j = 0; j <= DEEP; j++) {
        const k = (j * (FAN + 1) + i) * 3, q = j / DEEP;
        fp[k] = v.x + (w.x - v.x) * q;
        fp[k + 1] = v.y + (w.y - v.y) * q;
        fp[k + 2] = v.z + (w.z - v.z) * q;
      }
    }
    fan.attributes.position.needsUpdate = true;

    // The camera drifts a little, so everything has depth.
    camera.position.set(0.1 + Math.sin(t * 0.16) * 0.035, 0.265 + Math.sin(t * 0.21 + 1) * 0.01, 0.4);
    look.set(0.022, 0.028, -0.03);
    camera.lookAt(look);
    camera.updateMatrixWorld();

    if (o.roam) {
      // The Earth rolls by underneath.
      const m = new THREE.Matrix4().makeRotationAxis(cross, -t * 0.05);
      E.uGeo.value = geo.clone().multiply(new THREE.Matrix3().setFromMatrix4(m));
    }
    v.set(0, 0, 0).project(camera);
    o.onTarget((v.x + 1) / 2, (1 - v.y) / 2, !o.roam && on > 0.4);
    renderer.render(scene, camera);
  };

  // The maps, in order of importance; whatever is late simply fades in.
  const stop = new AbortController();
  const again = () => o.still && draw(4, 0);
  const map = o.night ? "earth-night-4k.webp" : "earth-day-4k.webp";
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const take = (slot: "uBase" | "uDetail" | "uClouds", flag: keyof typeof loaded, t: THREE.Texture) => {
    if (stop.signal.aborted) return t.dispose();
    t.anisotropy = aniso;
    E[slot].value = t;
    loaded[flag] = true;
    again();
  };
  const none = () => null;
  void mapTexture(map, none, o.roam && !small ? 4096 : 2048, true, stop.signal)
    .then(({ t }) => take("uBase", "base", t))
    .catch(() => {});
  void mapTexture("earth-clouds-4k.webp", none, small ? 2048 : 4096, false, stop.signal)
    .then(({ t }) => take("uClouds", "clouds", t))
    .catch(() => {});
  if (!o.roam) {
    const dLat = 24;
    const dLon = Math.min(90, dLat / Math.max(0.2, Math.cos(la)));
    const rect = { x: (((o.lon - dLon + 180) / 360) % 1 + 1) % 1, y: Math.max(0, (90 - o.lat - dLat) / 180), w: (2 * dLon) / 360, h: 0 };
    rect.h = Math.min(1, (90 - o.lat + dLat) / 180) - rect.y;
    E.uRect.value.set(rect.x, rect.y, rect.w, rect.h);
    const file = !o.night && !small ? "earth-day-8k.webp" : map;
    void mapTexture(file, (W, H) => ({ x: rect.x * W, y: rect.y * H, w: rect.w * W, h: rect.h * H }), 2600, true, stop.signal)
      .then(({ t }) => {
        t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
        take("uDetail", "detail", t);
      })
      .catch(() => {});
  }

  const ro = new ResizeObserver(() => {
    size();
    again();
  });
  ro.observe(host);
  let raf = 0;
  if (o.still) draw(4, 0);
  else {
    const t0 = performance.now();
    let last = t0;
    const tick = (now: number) => {
      draw(Math.max(0, now - t0) / 1000, Math.min(0.1, (now - last) / 1000));
      last = now;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  }

  return () => {
    stop.abort();
    cancelAnimationFrame(raf);
    ro.disconnect();
    const seen = new Set<{ dispose: () => void }>();
    scene.traverse((x) => {
      const m = x as THREE.Mesh;
      if (m.geometry) seen.add(m.geometry);
      for (const mat of m.material ? [m.material].flat() : []) {
        seen.add(mat);
        const s = mat as THREE.MeshStandardMaterial;
        if (s.map) seen.add(s.map);
        if (s.bumpMap) seen.add(s.bumpMap);
      }
    });
    for (const k of ["uBase", "uDetail", "uClouds"] as const) seen.add(E[k].value);
    for (const x of seen) x.dispose();
    env.dispose();
    key.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    el.remove();
  };
}
