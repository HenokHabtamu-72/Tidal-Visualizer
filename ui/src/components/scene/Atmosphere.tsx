import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { frame } from '../../lib/visualization/viewState';
import { beatPulse } from '../../lib/audio/rhythm';
import type { Sprinkle, Vibe } from '../../lib/visualization/vibes';
import { fogDensityFor, layoutFit } from '../../lib/visualization/arrangements';
import type { Vec3 } from '../../lib/visualization/arrangements';
import { QUALITY, qualityLevel, useSessionStore, useVibe } from '../../store/sessionStore';

const srgb = (hex: string) => new THREE.Color(hex);

/** Background brightness for the darkness slider; 1 at the default (0.55), where vibes are authored. */
export const skyBrightness = (darkness: number) => THREE.MathUtils.lerp(1.6, 0.22, darkness) / 0.841;

// ------------------------------------------------------------------------------------------- sky

const skyVertex = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = p.xyww;
}`;

const skyFragment = /* glsl */ `
uniform vec3 uTop;
uniform vec3 uHorizon;
uniform vec3 uGlow;
uniform vec3 uBelow;
uniform float uBrightness;
varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  vec3 col = mix(uHorizon, uTop, smoothstep(-0.02, 0.55, d.y));
  col = mix(col, uBelow, smoothstep(0.0, -0.3, d.y));
  float g = max(dot(d, normalize(vec3(-0.55, 0.16, -0.82))), 0.0);
  col += uGlow * (pow(g, 7.0) * 0.5 + pow(g, 48.0) * 0.45);
  float az = atan(d.x, -d.z);
  float streak = pow(max(0.0, sin(az * 9.0 + 1.3)), 28.0) * smoothstep(0.7, 0.04, d.y) * smoothstep(-0.04, 0.1, d.y);
  col += uGlow * streak * 0.1;
  gl_FragColor = vec4(col * uBrightness, 1.0);
}`;

function Sky({ vibe }: { vibe: Vibe }) {
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: skyVertex,
        fragmentShader: skyFragment,
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: {
          uTop: { value: new THREE.Color() },
          uHorizon: { value: new THREE.Color() },
          uGlow: { value: new THREE.Color() },
          uBelow: { value: new THREE.Color() },
          uBrightness: { value: 1 },
        },
      }),
    [],
  );
  useEffect(() => () => material.dispose(), [material]);
  useEffect(() => {
    const u = material.uniforms;
    (u.uTop.value as THREE.Color).set(vibe.sky[0]);
    (u.uHorizon.value as THREE.Color).set(vibe.sky[1]);
    (u.uGlow.value as THREE.Color).set(vibe.sky[2]);
    // Night skies darken below the horizon; paper backdrops stay even all the way down.
    (u.uBelow.value as THREE.Color).set(vibe.sky[1]).multiplyScalar(vibe.daylight ? 1 : 0.25);
  }, [material, vibe]);
  useFrame(() => {
    material.uniforms.uBrightness.value = skyBrightness(useSessionStore.getState().settings.darkness);
  });
  return (
    <mesh material={material} renderOrder={-10} frustumCulled={false}>
      <sphereGeometry args={[180, 48, 24]} />
    </mesh>
  );
}

// ------------------------------------------------------------------------------------ light shafts

const shaftVertex = /* glsl */ `
varying vec3 vNormalV;
varying vec3 vViewPos;
varying float vY;
void main() {
  vY = uv.y;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vViewPos = mv.xyz;
  vNormalV = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * mv;
}`;

const shaftFragment = /* glsl */ `
uniform vec3 uColor;
uniform float uIntensity;
uniform float uTime;
uniform float uSeed;
varying vec3 vNormalV;
varying vec3 vViewPos;
varying float vY;
void main() {
  float facing = min(abs(dot(normalize(vNormalV), normalize(-vViewPos))), 1.0);
  float core = pow(facing, 2.6);
  float vert = smoothstep(0.0, 0.25, vY) * (1.0 - smoothstep(0.5, 1.0, vY));
  float drift = 0.82 + 0.18 * sin(uTime * 0.37 + uSeed * 7.0) * sin(uTime * 0.21 + uSeed * 3.0);
  float dust = 0.9 + 0.1 * sin(vY * 40.0 + uTime * 0.6 + uSeed * 11.0);
  gl_FragColor = vec4(uColor * core * vert * drift * dust * uIntensity, 1.0);
}`;

/** [x, z, bottomRadius, height, tiltX, tiltZ, strength] */
export const SHAFTS: [number, number, number, number, number, number, number][] = [
  [-4.5, -7.5, 2.6, 30, 0.06, -0.05, 1],
  [4.2, -10, 3.2, 34, -0.04, 0.03, 0.8],
  [-12, -3, 2.0, 28, 0.08, 0.02, 0.55],
  [10.5, -2.5, 1.8, 26, -0.07, -0.04, 0.5],
];

function LightShafts({ color }: { color: string }) {
  const materials = useMemo(
    () =>
      SHAFTS.map(
        (_, i) =>
          new THREE.ShaderMaterial({
            vertexShader: shaftVertex,
            fragmentShader: shaftFragment,
            transparent: true,
            depthWrite: false,
            side: THREE.DoubleSide,
            blending: THREE.AdditiveBlending,
            uniforms: {
              uColor: { value: new THREE.Color() },
              uIntensity: { value: 0.1 },
              uTime: { value: 0 },
              uSeed: { value: i * 1.7 },
            },
          }),
      ),
    [],
  );
  useEffect(() => () => materials.forEach((m) => m.dispose()), [materials]);
  useEffect(() => materials.forEach((m) => (m.uniforms.uColor.value as THREE.Color).set(color)), [materials, color]);
  useFrame(() => {
    const { darkness } = useSessionStore.getState().settings;
    materials.forEach((m, i) => {
      m.uniforms.uTime.value = frame.elapsed;
      m.uniforms.uIntensity.value = 0.075 * SHAFTS[i][6] * (1 + 0.45 * frame.energy) * THREE.MathUtils.lerp(1.5, 0.55, darkness);
    });
  });
  return (
    <group>
      {SHAFTS.map(([x, z, r, h, tx, tz], i) => (
        <mesh key={i} position={[x, h / 2, z]} rotation={[tx, 0, tz]} material={materials[i]} renderOrder={1}>
          <cylinderGeometry args={[r * 0.35, r, h, 40, 1, true]} />
        </mesh>
      ))}
    </group>
  );
}

// --------------------------------------------------------------------------------------- particles

const particleVertex = /* glsl */ `
attribute float aSeed;
uniform float uTime;
uniform float uSize;
uniform float uPixelRatio;
uniform float uEnergy;
uniform vec4 uShafts[4];
varying float vAlpha;
const float H = 15.0;
void main() {
  vec3 p = position;
  p.y = mod(p.y + uTime * (0.05 + aSeed * 0.1), H);
  p.x += sin(uTime * 0.13 + aSeed * 40.0) * 0.6;
  p.z += cos(uTime * 0.11 + aSeed * 30.0) * 0.6;
  float glow = 0.0;
  for (int i = 0; i < 4; i++) {
    vec2 d = p.xz - uShafts[i].xy;
    glow += uShafts[i].w * exp(-dot(d, d) / (uShafts[i].z * uShafts[i].z));
  }
  vec2 c = p.xz / vec2(7.0, 5.0);
  glow += 0.45 * exp(-dot(c, c)) * smoothstep(0.5, 3.0, p.y);
  float fade = smoothstep(0.0, 1.5, p.y) * (1.0 - smoothstep(H - 3.0, H, p.y));
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  // Dust right in front of the lens would bloom into orbs: fade it out.
  fade *= smoothstep(4.0, 10.0, -mv.z);
  vAlpha = (0.03 + 0.4 * glow) * fade * (0.85 + 0.5 * uEnergy);
  gl_PointSize = min(uSize * uPixelRatio * (0.5 + aSeed) * (12.0 / -mv.z), 5.0 * uPixelRatio);
  gl_Position = projectionMatrix * mv;
}`;

const particleFragment = /* glsl */ `
uniform vec3 uColor;
varying float vAlpha;
void main() {
  float d = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.0, d);
  gl_FragColor = vec4(uColor * a * a * vAlpha, 1.0);
}`;

function Particles({ color }: { color: string }) {
  const level = useSessionStore(qualityLevel);
  const count = QUALITY[level].particles;
  const dpr = useThree((s) => s.viewport.dpr);

  const geometry = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(count * 3);
    const seed = new Float32Array(count);
    let a = 1234567;
    const rand = () => ((a = (a * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (rand() - 0.5) * 34;
      pos[i * 3 + 1] = rand() * 15;
      pos[i * 3 + 2] = (rand() - 0.5) * 28 - 2;
      seed[i] = rand();
    }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    return g;
  }, [count]);
  useEffect(() => () => geometry.dispose(), [geometry]);

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: particleVertex,
        fragmentShader: particleFragment,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uTime: { value: 0 },
          uSize: { value: 2.2 },
          uPixelRatio: { value: 1 },
          uEnergy: { value: 0 },
          uColor: { value: new THREE.Color() },
          uShafts: { value: SHAFTS.map(([x, z, r, , , , s]) => new THREE.Vector4(x, z, r * 0.9, s)) },
        },
      }),
    [],
  );
  useEffect(() => () => material.dispose(), [material]);
  useEffect(() => void (material.uniforms.uColor.value as THREE.Color).set(color), [material, color]);
  useFrame(() => {
    material.uniforms.uTime.value = frame.elapsed;
    material.uniforms.uEnergy.value = frame.energy;
    material.uniforms.uPixelRatio.value = dpr;
  });
  return <points geometry={geometry} material={material} frustumCulled={false} renderOrder={2} />;
}

// ------------------------------------------------------------------------------------------- stars

const starVertex = /* glsl */ `
attribute float aSeed;
uniform float uTime;
uniform float uPulse;
uniform float uPixelRatio;
varying float vAlpha;
void main() {
  float twinkle = 0.55 + 0.45 * sin(uTime * (0.7 + aSeed * 2.3) + aSeed * 40.0);
  vAlpha = twinkle * (0.35 + 0.65 * aSeed) * (1.0 + 0.6 * uPulse) * smoothstep(0.02, 0.25, normalize(position).y);
  gl_PointSize = (1.2 + 1.8 * aSeed) * uPixelRatio;
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = p.xyww;
}`;

const starFragment = /* glsl */ `
uniform vec3 uColor;
varying float vAlpha;
void main() {
  float d = length(gl_PointCoord - 0.5);
  gl_FragColor = vec4(uColor * smoothstep(0.5, 0.1, d) * vAlpha, 1.0);
}`;

/** A star dome for open night skies; it twinkles, and brightens a touch on every beat. */
function Stars({ color }: { color: string }) {
  const dpr = useThree((s) => s.viewport.dpr);
  const geometry = useMemo(() => {
    const count = 1600;
    const pos = new Float32Array(count * 3);
    const seed = new Float32Array(count);
    let a = 7654321;
    const rand = () => ((a = (a * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < count; i++) {
      const y = 0.02 + 0.98 * Math.pow(rand(), 0.7);
      const r = Math.sqrt(1 - y * y);
      const phi = rand() * Math.PI * 2;
      pos.set([Math.cos(phi) * r * 170, y * 170, Math.sin(phi) * r * 170], i * 3);
      seed[i] = rand();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    return g;
  }, []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: starVertex,
        fragmentShader: starFragment,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: { uTime: { value: 0 }, uPulse: { value: 0 }, uPixelRatio: { value: 1 }, uColor: { value: new THREE.Color() } },
      }),
    [],
  );
  useEffect(() => () => material.dispose(), [material]);
  useEffect(() => void (material.uniforms.uColor.value as THREE.Color).set(color), [material, color]);
  useFrame(() => {
    material.uniforms.uTime.value = frame.elapsed;
    material.uniforms.uPulse.value = beatPulse(frame.beat, 4) * Math.min(1, frame.bass + 0.3);
    material.uniforms.uPixelRatio.value = dpr;
  });
  return <points geometry={geometry} material={material} frustumCulled={false} renderOrder={-9} />;
}

// --------------------------------------------------------------------------------------- sprinkles

const sprinkleVertex = /* glsl */ `
attribute float aSeed;
uniform float uTime;
uniform float uPixelRatio;
uniform float uSize;
uniform float uTwinkle;
uniform float uWander;
uniform float uEnergy;
uniform vec3 uBox;
uniform vec3 uCenter;
uniform vec3 uDrift;
varying float vAlpha;
void main() {
  vec3 p = position * uBox + uDrift * uTime * (0.6 + 0.8 * aSeed);
  p += vec3(
    sin(uTime * (0.31 + aSeed * 0.5) + aSeed * 50.0),
    0.5 * sin(uTime * (0.23 + aSeed * 0.4) + aSeed * 17.0),
    cos(uTime * (0.27 + aSeed * 0.45) + aSeed * 31.0)
  ) * uWander;
  // Endless: specks leaving the box come back in on the other side, faded at the walls.
  p = mod(p + uBox, 2.0 * uBox) - uBox;
  vec3 q = abs(p) / uBox;
  float edge = 1.0 - smoothstep(0.8, 1.0, max(q.x, max(q.y, q.z)));
  vec4 mv = modelViewMatrix * vec4(uCenter + p, 1.0);
  float near = smoothstep(1.5, 5.0, -mv.z);
  float blink = mix(1.0, smoothstep(0.2, 0.9, 0.5 + 0.5 * sin(uTime * (0.8 + aSeed * 1.7) + aSeed * 60.0)), uTwinkle);
  vAlpha = edge * near * blink * (0.55 + 0.45 * aSeed) * (0.85 + 0.3 * uEnergy);
  gl_PointSize = clamp(uSize * uPixelRatio * (0.6 + 0.8 * aSeed) * (30.0 / -mv.z), 0.0, 9.0 * uPixelRatio);
  gl_Position = projectionMatrix * mv;
}`;

const sprinkleFragment = /* glsl */ `
uniform vec3 uColor;
uniform float uShape;
uniform float uAdditive;
varying float vAlpha;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float a;
  if (uShape < 0.5) {
    a = smoothstep(1.0, 0.0, d);
    a *= a;
  } else {
    // A bubble: a bright rim round a faint middle.
    a = smoothstep(0.55, 0.8, d) * smoothstep(1.0, 0.86, d) + 0.12 * smoothstep(0.8, 0.0, d);
  }
  a *= vAlpha;
  gl_FragColor = uAdditive > 0.5 ? vec4(uColor * a, 1.0) : vec4(uColor, a);
}`;

interface SprinkleLook {
  /** At High quality (scaled with the particle budget). */
  count: number;
  /** Half the size of the box they drift in, and its centre (round the reference stack). */
  box: Vec3;
  center: Vec3;
  /** Units per second. */
  drift: Vec3;
  wander: number;
  /** 0 steady … 1 blinking. */
  twinkle: number;
  size: number;
  color: string;
  /** Soft dot, or bubble ring. */
  shape: 0 | 1;
  additive: boolean;
}

const SPRINKLES: Record<Exclude<Sprinkle, 'stars'>, SprinkleLook> = {
  plankton: { count: 1100, box: [26, 9, 22], center: [0, 10, -3], drift: [0, 0.05, 0], wander: 0.7, twinkle: 1, size: 2.4, color: '#a8ecff', shape: 0, additive: true },
  embers: { count: 900, box: [22, 10, 18], center: [0, 10, -2], drift: [0.25, 1.3, 0.05], wander: 0.6, twinkle: 0.7, size: 3.2, color: '#ffa055', shape: 0, additive: true },
  fireflies: { count: 150, box: [24, 3.5, 20], center: [0, 4, -2], drift: [0, 0, 0], wander: 1.8, twinkle: 1, size: 3.4, color: '#e9ff8f', shape: 0, additive: true },
  bubbles: { count: 240, box: [28, 11, 24], center: [0, 10, -4], drift: [0, 0.9, 0], wander: 0.35, twinkle: 0, size: 3.6, color: '#d6e8fb', shape: 1, additive: true },
  snow: { count: 2000, box: [34, 13, 28], center: [0, 11, -4], drift: [0.4, -1.1, 0.1], wander: 0.5, twinkle: 0, size: 4, color: '#9db2c2', shape: 0, additive: false },
  sand: { count: 800, box: [34, 4, 28], center: [0, 3.5, -2], drift: [3.2, 0.15, 0.9], wander: 0.3, twinkle: 0, size: 1.3, color: '#9c7444', shape: 0, additive: false },
};

/** Specks drifting round the sheets — plankton, embers, fireflies, bubbles, snow or blown sand. */
function Sprinkles({ kind, scale }: { kind: Exclude<Sprinkle, 'stars'>; scale: number }) {
  const look = SPRINKLES[kind];
  const level = useSessionStore(qualityLevel);
  const count = Math.round((look.count * QUALITY[level].particles) / QUALITY.high.particles);
  const dpr = useThree((s) => s.viewport.dpr);
  const geometry = useMemo(() => {
    const pos = new Float32Array(count * 3);
    const seed = new Float32Array(count);
    let a = 2468013;
    const rand = () => (a = (a * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < count; i++) {
      pos.set([rand() * 2 - 1, rand() * 2 - 1, rand() * 2 - 1], i * 3);
      seed[i] = rand();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    return g;
  }, [count]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: sprinkleVertex,
        fragmentShader: sprinkleFragment,
        transparent: true,
        depthWrite: false,
        blending: look.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
        uniforms: {
          uTime: { value: 0 },
          uPixelRatio: { value: 1 },
          uSize: { value: look.size },
          uTwinkle: { value: look.twinkle },
          uWander: { value: look.wander },
          uEnergy: { value: 0 },
          uBox: { value: new THREE.Vector3() },
          uCenter: { value: new THREE.Vector3() },
          uDrift: { value: new THREE.Vector3(...look.drift) },
          uColor: { value: new THREE.Color(look.color) },
          uShape: { value: look.shape },
          uAdditive: { value: look.additive ? 1 : 0 },
        },
      }),
    [look],
  );
  useEffect(() => () => material.dispose(), [material]);
  useEffect(() => {
    (material.uniforms.uBox.value as THREE.Vector3).set(...look.box).multiplyScalar(scale);
    (material.uniforms.uCenter.value as THREE.Vector3).set(...look.center).multiplyScalar(scale);
  }, [material, look, scale]);
  useFrame(() => {
    material.uniforms.uTime.value = frame.elapsed;
    material.uniforms.uEnergy.value = frame.energy;
    material.uniforms.uPixelRatio.value = dpr;
  });
  return <points geometry={geometry} material={material} frustumCulled={false} renderOrder={3} />;
}

export function Atmosphere() {
  const particles = useSessionStore((s) => s.settings.particles);
  const sprinkles = useSessionStore((s) => s.settings.sprinkles);
  const fog = useSessionStore((s) => s.settings.fog);
  const arrangement = useSessionStore((s) => s.settings.arrangement);
  const count = useSessionStore((s) => s.settings.layerCount);
  const spacing = useSessionStore((s) => s.settings.layerSpacing);
  const vibe = useVibe();
  const scene = useThree((s) => s.scene);
  const fit = layoutFit(arrangement, count, spacing);
  const density = fogDensityFor(fog, vibe.haze, fit);
  useEffect(() => {
    scene.fog = new THREE.FogExp2(srgb(vibe.fog), density);
    return () => {
      scene.fog = null;
    };
  }, [scene, density, vibe]);
  return (
    <>
      <Sky vibe={vibe} />
      {sprinkles &&
        vibe.sprinkles.map((kind) => (kind === 'stars' ? <Stars key={kind} color={vibe.text} /> : <Sprinkles key={kind} kind={kind} scale={Math.max(1, fit.scale)} />))}
      {vibe.shafts && <LightShafts color={vibe.shafts} />}
      {particles && vibe.particles && <Particles color={vibe.particles} />}
    </>
  );
}
