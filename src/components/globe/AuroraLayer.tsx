"use client";

import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { useAppStore } from "@/store/useAppStore";
import { auroraGrid } from "@/lib/aurora";
import { COLOR, NOISE } from "./shaders/common";
import { RENDER_ORDER, shared } from "./uniforms";
import { useLayerFade } from "./useLayerFade";
import { LayerGroup } from "./LayerGroup";

/**
 * The northern lights as glowing curtains, where NOAA's OVATION model puts them now.
 *
 * A stack of thin shells over the northern cap, from ~75 km to ~380 km up (the real aurora sits at 100–300 km; a
 * little exaggerated so it reads from orbit). Each shell adds light where the chance of aurora is high, shaped into
 * waving arcs and fine vertical rays that line up through the stack, so seen at an angle the layers read as curtains:
 * a sharp green lower border (oxygen, 557.7 nm) fading upward into violet, and red at the top in strong storms. Only
 * the night side glows; on the day side a faint trace keeps the oval readable from orbit.
 */

/** Shells in the stack: fewer on phones and small GPUs (each shell is a full pass over the polar cap). */
const SHELLS_FULL = 18;
const SHELLS_LITE = 10;
const BASE = 1.012;
const TOP = 1.075;
/** The cap: from the pole down to 32°N (the oval never reaches further in all but the greatest storms). */
const CAP_DEG = 58;
/** The height profile summed over the stack (the shader's smoothstep · exp), so seen from straight above the stack
 *  adds up to one layer's worth of light whatever the shell count; at an angle the curtains add up brighter, as real
 *  ones do. */
const profileSum = (shells: number) =>
  Array.from({ length: shells }, (_, i) => {
    const h = i / (shells - 1), x = Math.min(1, h / 0.07);
    return x * x * (3 - 2 * x) * Math.exp(-h * 2.4);
  }).reduce((a, b) => a + b, 0);

/**
 * How far (degrees of latitude) the curtain line is folded at a longitude: a few slow waves, each a whole number of
 * times round the pole so the oval closes without a seam, drifting at their own pace.
 */
const FOLD_WAVES: [k: number, amp: number, speed: number, phase: number][] = [
  [2, 0.55, 0.021, 0.3],
  [3, 0.45, -0.034, 1.9],
  [5, 0.35, 0.047, 4.2],
  [7, 0.7, 0.11, 0],
  [9, 0.25, -0.063, 2.7],
  [13, 0.15, 0.081, 5.1],
];
function foldAt(lonRad: number, t: number) {
  let f = 0;
  for (const [k, amp, speed, phase] of FOLD_WAVES) f += amp * Math.sin(k * lonRad + phase + speed * t);
  return f;
}

const liteDevice = () =>
  typeof window !== "undefined" &&
  (window.matchMedia("(pointer: coarse)").matches || window.innerWidth < 768 || (navigator.hardwareConcurrency ?? 8) <= 4);

const vertex = /* glsl */ `
attribute float aH;
uniform float uBase;
uniform float uTop;
varying vec3 vN;
varying float vH;
void main() {
  vN = normalize(position);
  vH = aH;
  vec4 wp = modelMatrix * vec4(vN * mix(uBase, uTop, aH), 1.0);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const fragment = /* glsl */ `
${NOISE}
${COLOR}
uniform sampler2D uGrid;
uniform sampler2D uMask;
uniform sampler2D uFold;
uniform float uTime;
uniform vec3 uSunDir;
uniform float uOpacity;
uniform float uGain;
uniform float uShow;
uniform float uLayers;
uniform float uOrbitFade;
varying vec3 vN;
varying float vH;

void main() {
  vec3 n = normalize(vN);
  float latDeg = degrees(asin(clamp(n.y, -1.0, 1.0)));
  float lonDeg = mod(degrees(atan(n.z, -n.x)) - 180.0 + 720.0, 360.0);
  // Most of the cap has no aurora: one look at the grid, widened on the CPU by more than the folds can shift it,
  // and those fragments leave before any noise is computed.
  if (texture2D(uMask, vec2((lonDeg + 0.5) / 360.0, (latDeg + 0.5) / 91.0)).r < 0.03) discard;
  float t = uTime;

  // Folds: the curtain line wanders in latitude, slowly (a function of longitude and time only: built on the CPU
  // once a frame, see foldAt, so the stack doesn't recompute it per fragment and per shell).
  float fold = texture2D(uFold, vec2((lonDeg + 0.5) / 360.0, 0.5)).r * 6.0 - 3.0;
  float p = texture2D(uGrid, vec2((lonDeg + 0.5) / 360.0, (latDeg + fold * 0.5 + 0.5) / 91.0)).r;
  // Brightness follows NOAA's chance; a low floor keeps a quiet night's oval just visible.
  float strength = max(smoothstep(0.03, 0.6, p), 0.22 * smoothstep(0.03, 0.1, p));
  if (strength < 0.003) discard;

  // Arcs inside the oval, drifting; rays along it, coherent through the stack (the same noise at every height).
  float arcs = 0.3 + 0.7 * pow(0.5 + 0.5 * sin((latDeg + fold) * 2.1 - t * 0.18), 5.0);
  float rays = vnoise(vec3(lonDeg * 1.7 + fold * 2.5, latDeg * 0.35, t * 0.32));
  rays = 0.3 + 0.7 * pow(rays, 1.8);
  float shimmer = 0.85 + 0.15 * sin(lonDeg * 9.0 + t * 2.3 + fold * 6.0);

  // Height: a sharp lower border, a long fade upward.
  float h = vH;
  float profile = smoothstep(0.0, 0.07, h) * exp(-h * 2.4);
  float I = strength * arcs * rays * shimmer * profile;

  // Oxygen green below, violet above, red crowns when it's strong.
  vec3 green = vec3(0.2, 1.0, 0.5);
  vec3 crown = mix(vec3(0.58, 0.36, 1.0), vec3(1.0, 0.24, 0.42), smoothstep(0.45, 0.95, p));
  vec3 col = mix(green, crown, smoothstep(0.32, 0.85, h));

  // Night side only (a faint trace by day keeps the oval readable from orbit).
  float night = smoothstep(0.1, -0.14, dot(n, normalize(uSunDir)));
  float vis = mix(0.07, 1.0, night);
  // Nearer than the landing's view (a place card on a laptop sits ~1.7 Earth radii out, right over the oval) the
  // curtains dim so the place, its labels and the map stay readable; close to the ground (radar views) more so.
  vis *= mix(0.42, 1.0, smoothstep(1.4, 3.0, length(cameraPosition)));
  vis *= mix(0.3, 1.0, uOrbitFade);

  gl_FragColor = vec4(toLinear(col) * I * vis * uGain * uShow * uOpacity / uLayers, 1.0);
  #include <colorspace_fragment>
}
`;

function Curtains({ opacity }: { opacity: React.RefObject<number> }) {
  const aurora = useAppStore((s) => s.aurora);

  const { geometry, material, texture, mask, fold } = useMemo(() => {
    const lite = liteDevice();
    const shells = lite ? SHELLS_LITE : SHELLS_FULL;
    const sphere = new THREE.SphereGeometry(1, lite ? 128 : 192, lite ? 32 : 44, 0, Math.PI * 2, 0, CAP_DEG * (Math.PI / 180));
    const g = new THREE.InstancedBufferGeometry();
    g.index = sphere.index;
    g.setAttribute("position", sphere.getAttribute("position"));
    const h = new Float32Array(shells);
    for (let i = 0; i < shells; i++) h[i] = i / (shells - 1);
    g.setAttribute("aH", new THREE.InstancedBufferAttribute(h, 1));
    g.instanceCount = shells;
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), TOP);

    const grid = () => {
      const t = new THREE.DataTexture(new Uint8Array(360 * 91), 360, 91, THREE.RedFormat, THREE.UnsignedByteType);
      t.magFilter = THREE.LinearFilter;
      t.minFilter = THREE.LinearFilter;
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.ClampToEdgeWrapping;
      t.needsUpdate = true;
      return t;
    };
    const tex = grid();
    const mask = grid();
    const fold = new THREE.DataTexture(new Uint8Array(360), 360, 1, THREE.RedFormat, THREE.UnsignedByteType);
    fold.magFilter = THREE.LinearFilter;
    fold.minFilter = THREE.LinearFilter;
    fold.wrapS = THREE.RepeatWrapping;
    const m = new THREE.ShaderMaterial({
      vertexShader: vertex,
      fragmentShader: fragment,
      uniforms: {
        uGrid: { value: tex },
        uMask: { value: mask },
        uFold: { value: fold },
        uTime: shared.uTime,
        uSunDir: shared.uSunDir,
        uOrbitFade: shared.uOrbitFade,
        uOpacity: { value: 0 },
        uGain: { value: 2.2 },
        uShow: { value: 1 },
        uLayers: { value: profileSum(shells) },
        uBase: { value: BASE },
        uTop: { value: TOP },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    return { geometry: g, material: m, texture: tex, mask, fold };
  }, []);

  // New OVATION grid → the texture (percent → 0…255), and the mask: each cell's maximum over ±2° of latitude and
  // ±1° of longitude (the folds shift the lookup by at most ~1.2°).
  useEffect(() => {
    if (!aurora?.available) return;
    const src = auroraGrid(aurora);
    const dst = texture.image.data as Uint8Array;
    const W = 360, H = 91;
    for (let i = 0; i < dst.length && i < src.length; i++) dst[i] = Math.min(255, Math.round(src[i] * 2.55));
    const m = mask.image.data as Uint8Array;
    for (let r = 0; r < H; r++)
      for (let c = 0; c < W; c++) {
        let v = 0;
        for (let dr = -2; dr <= 2; dr++) {
          const rr = r + dr;
          if (rr < 0 || rr >= H) continue;
          for (let dc = -1; dc <= 1; dc++) v = Math.max(v, dst[rr * W + ((c + dc + W) % W)]);
        }
        m[r * W + c] = v;
      }
    texture.needsUpdate = true;
    mask.needsUpdate = true;
  }, [aurora, texture, mask]);

  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
      texture.dispose();
      mask.dispose();
      fold.dispose();
    },
    [geometry, material, texture, mask, fold],
  );

  // On the landing the planet is small and the oval sits near its rim: the lights are turned up so they read.
  const entered = useAppStore((s) => s.entered);
  useFrame((_, dt) => {
    const u = material.uniforms;
    u.uOpacity.value = opacity.current;
    // The folds for this frame: 360 bytes, −3…+3° of latitude.
    const f = fold.image.data as Uint8Array;
    const t = shared.uTime.value;
    for (let i = 0; i < 360; i++) f[i] = Math.round(((foldAt((i * Math.PI) / 180, t) + 3) / 6) * 255);
    fold.needsUpdate = true;
    u.uShow.value += ((entered ? 1 : 1.8) - u.uShow.value) * Math.min(1, dt * 1.5);
  });

  return <mesh geometry={geometry} material={material} frustumCulled={false} renderOrder={RENDER_ORDER.aurora} />;
}

export function AuroraLayer({ enabled }: { enabled: boolean }) {
  const { mounted, opacity } = useLayerFade(enabled, 0.8);
  return mounted ? (
    <LayerGroup opacity={opacity}>
      <Curtains opacity={opacity} />
    </LayerGroup>
  ) : null;
}
