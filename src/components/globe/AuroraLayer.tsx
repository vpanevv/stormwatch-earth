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

const SHELLS = 18;
const BASE = 1.012;
const TOP = 1.075;
/** The cap: from the pole down to 32°N (the oval never reaches further in all but the greatest storms). */
const CAP_DEG = 58;
/** The height profile summed over the stack (the shader's smoothstep · exp), so seen from straight above the stack
 *  adds up to one layer's worth of light whatever SHELLS is; at an angle the curtains add up brighter, as real ones do. */
const PROFILE_SUM = Array.from({ length: SHELLS }, (_, i) => {
  const h = i / (SHELLS - 1), x = Math.min(1, h / 0.07);
  return x * x * (3 - 2 * x) * Math.exp(-h * 2.4);
}).reduce((a, b) => a + b, 0);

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
uniform float uTime;
uniform vec3 uSunDir;
uniform float uOpacity;
uniform float uGain;
uniform float uShow;
uniform float uLayers;
uniform float uNightPhoto;
uniform float uOrbitFade;
varying vec3 vN;
varying float vH;

void main() {
  vec3 n = normalize(vN);
  float latDeg = degrees(asin(clamp(n.y, -1.0, 1.0)));
  float lonDeg = mod(degrees(atan(n.z, -n.x)) - 180.0 + 720.0, 360.0);
  float t = uTime;

  // Folds: the curtain line wanders in latitude, slowly.
  float fold = (fbm(vec3(lonDeg * 0.045, t * 0.025, 3.1)) - 0.5) * 3.2 + sin(radians(lonDeg) * 7.0 + t * 0.11) * 0.7;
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
  float vis = mix(mix(0.07, 0.8, uNightPhoto), 1.0, night);
  // Close to the ground (radar views) the curtains step back so the map stays readable.
  vis *= mix(0.3, 1.0, uOrbitFade);

  gl_FragColor = vec4(toLinear(col) * I * vis * uGain * uShow * uOpacity / uLayers, 1.0);
  #include <colorspace_fragment>
}
`;

function Curtains({ opacity }: { opacity: React.RefObject<number> }) {
  const aurora = useAppStore((s) => s.aurora);

  const { geometry, material, texture } = useMemo(() => {
    const sphere = new THREE.SphereGeometry(1, 192, 44, 0, Math.PI * 2, 0, CAP_DEG * (Math.PI / 180));
    const g = new THREE.InstancedBufferGeometry();
    g.index = sphere.index;
    g.setAttribute("position", sphere.getAttribute("position"));
    const h = new Float32Array(SHELLS);
    for (let i = 0; i < SHELLS; i++) h[i] = i / (SHELLS - 1);
    g.setAttribute("aH", new THREE.InstancedBufferAttribute(h, 1));
    g.instanceCount = SHELLS;
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), TOP);

    const tex = new THREE.DataTexture(new Uint8Array(360 * 91), 360, 91, THREE.RedFormat, THREE.UnsignedByteType);
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.needsUpdate = true;

    const m = new THREE.ShaderMaterial({
      vertexShader: vertex,
      fragmentShader: fragment,
      uniforms: {
        uGrid: { value: tex },
        uTime: shared.uTime,
        uSunDir: shared.uSunDir,
        uNightPhoto: shared.uNightPhoto,
        uOrbitFade: shared.uOrbitFade,
        uOpacity: { value: 0 },
        uGain: { value: 2.2 },
        uShow: { value: 1 },
        uLayers: { value: PROFILE_SUM },
        uBase: { value: BASE },
        uTop: { value: TOP },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    return { geometry: g, material: m, texture: tex };
  }, []);

  // New OVATION grid → the texture (percent → 0…255).
  useEffect(() => {
    if (!aurora?.available) return;
    const src = auroraGrid(aurora);
    const dst = texture.image.data as Uint8Array;
    for (let i = 0; i < dst.length && i < src.length; i++) dst[i] = Math.min(255, Math.round(src[i] * 2.55));
    texture.needsUpdate = true;
  }, [aurora, texture]);

  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
      texture.dispose();
    },
    [geometry, material, texture],
  );

  // On the landing the planet is small and the oval sits near its rim: the lights are turned up so they read.
  const entered = useAppStore((s) => s.entered);
  useFrame((_, dt) => {
    const u = material.uniforms;
    u.uOpacity.value = opacity.current;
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
