import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { beatKick, beatStep } from '../../lib/audio/rhythm';
import { parseTMesh } from '../../lib/visualization/tmesh';
import { fogDensityFor, fromReference, layoutFit } from '../../lib/visualization/arrangements';
import type { Vec3 } from '../../lib/visualization/arrangements';
import { editKey, objectsFor } from '../../lib/visualization/sceneObjects';
import type { ObjectEdit, SceneObject } from '../../lib/visualization/sceneObjects';
import { frame } from '../../lib/visualization/viewState';
import type { Vibe } from '../../lib/visualization/vibes';
import { qualityLevel, useSessionStore, useVibe } from '../../store/sessionStore';
import { GLOBE, buildGeometry, flap, globeBall } from './objectGeometry';

/** Baked BlendSwap models (scripts/import-models.mjs); inlined into the single-file build. */
const URLS = import.meta.glob('../../assets/models/*.tmesh', { query: '?url', import: 'default', eager: true }) as Record<string, string>;
const urlFor = (slug: string) => URLS[`../../assets/models/${slug}.tmesh`];

// ------------------------------------------------------------------------------------------ loading

const geometries = new Map<string, Promise<THREE.BufferGeometry>>();

function loadGeometry(slug: string): Promise<THREE.BufferGeometry> {
  let promise = geometries.get(slug);
  if (!promise) {
    promise = fetch(urlFor(slug))
      .then((r) => r.arrayBuffer())
      .then((buffer) => {
        const mesh = parseTMesh(buffer);
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(mesh.positions, 3));
        g.setAttribute('color', new THREE.BufferAttribute(mesh.colors, 3, true));
        g.setIndex(new THREE.BufferAttribute(mesh.index, 1));
        g.computeVertexNormals();
        g.computeBoundingSphere();
        return g;
      });
    geometries.set(slug, promise);
  }
  return promise;
}

function useGeometries(slugs: string[]) {
  const [loaded, setLoaded] = useState<Record<string, THREE.BufferGeometry>>({});
  const key = [...new Set(slugs)].sort().join(',');
  useEffect(() => {
    let alive = true;
    for (const slug of key.split(',')) {
      if (!slug || !urlFor(slug)) continue;
      loadGeometry(slug)
        .then((g) => alive && setLoaded((m) => (m[slug] ? m : { ...m, [slug]: g })))
        .catch(() => undefined);
    }
    return () => {
      alive = false;
    };
  }, [key]);
  return loaded;
}

// ----------------------------------------------------------------------------------------- material

const propVertex = /* glsl */ `
attribute vec3 color;
varying vec3 vColor;
varying vec3 vWorld;
varying vec3 vNormalW;
varying float vH;
void main() {
  vColor = pow(color, vec3(2.2));
  vH = position.y;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const propFragment = /* glsl */ `
uniform vec3 uTint;
uniform vec3 uInk;
uniform vec3 uFogColor;
uniform float uStyle;
uniform float uContours;
uniform float uEnergy;
uniform float uFogDensity;
uniform float uDay;
uniform float uLevel;
varying vec3 vColor;
varying vec3 vWorld;
varying vec3 vNormalW;
varying float vH;

float contour(float x) {
  float fw = max(fwidth(x), 1e-4);
  float d = abs(fract(x + 0.5) - 0.5);
  return (1.0 - smoothstep(0.0, fw * 1.2, d)) * (1.0 - smoothstep(0.3, 0.6, fw));
}

void main() {
  vec3 N = normalize(vNormalW);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(cameraPosition - vWorld);
  float ndl = max(dot(N, normalize(vec3(-0.35, 0.85, 0.4))), 0.0);
  float rim = pow(1.0 - min(abs(dot(N, V)), 1.0), 2.5);
  float c = uContours > 0.0 ? contour(vH * uContours) : 0.0;
  float dist = length(cameraPosition - vWorld);
  float fog = exp(-uFogDensity * uFogDensity * dist * dist);

  vec3 rgb;
  float a;
  if (uStyle < 0.5) {
    // Hologram: contour lines and rim light in the vibe colour over a dim fill tinted by the model.
    vec3 lit = uTint * (c * (0.5 + 0.9 * uEnergy) + rim * (0.3 + 0.6 * uEnergy)) * uLevel;
    vec3 fill = mix(vColor, uTint, 0.55) * (0.05 + 0.25 * ndl);
    a = 0.5;
    rgb = (fill * a + lit) * fog;
    a *= fog;
  } else if (uStyle < 1.5) {
    // Solid: the model's own colours, lit, with faint contour lines and a beat-lit rim.
    vec3 base = mix(vColor, uTint, 0.2) * mix(0.3 + 0.35 * ndl, 0.42 + 0.7 * ndl, uDay);
    base = mix(base, uInk, c * 0.45);
    base += uTint * rim * 0.15 * uEnergy;
    rgb = mix(uFogColor, base, fog);
    a = 1.0;
  } else {
    // Ink: contour drawing on translucent paper.
    float ink = clamp(c + rim * 0.45, 0.0, 1.0);
    a = mix(0.5, 1.0, ink);
    rgb = mix(uInk * (0.85 + 0.15 * ndl) * 0.5, uTint, ink) * fog;
    a *= fog;
  }
  gl_FragColor = vec4(rgb, a);
}`;

function createPropMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: propVertex,
    fragmentShader: propFragment,
    transparent: true,
    side: THREE.DoubleSide,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.OneFactor,
    blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    uniforms: {
      uTint: { value: new THREE.Color() },
      uInk: { value: new THREE.Color() },
      uFogColor: { value: new THREE.Color() },
      uStyle: { value: 0 },
      uContours: { value: 10 },
      uEnergy: { value: 0 },
      uFogDensity: { value: 0.02 },
      uDay: { value: 0 },
      uLevel: { value: 1 },
    },
  });
}

const STYLE = { glow: 0, solid: 1, ink: 2 } as const;
const DEG = Math.PI / 180;

interface Look {
  vibe: Vibe;
  tint: string;
  fogDensity: number;
  /** Glow strength: background landforms glow less, so the sheets stay the brightest thing. */
  level: number;
}

/** Geometry drawn in the vibe's own style: glowing contour lines, lit paper, or ink. */
function Styled({ geometry, vibe, tint, fogDensity, level, contours = 12 }: Look & { geometry: THREE.BufferGeometry; contours?: number }) {
  const material = useMemo(createPropMaterial, []);
  useEffect(() => () => material.dispose(), [material]);

  useEffect(() => {
    const u = material.uniforms;
    (u.uTint.value as THREE.Color).set(tint);
    (u.uInk.value as THREE.Color).set(vibe.ink);
    (u.uFogColor.value as THREE.Color).set(vibe.fog);
    u.uStyle.value = STYLE[vibe.style];
    u.uDay.value = vibe.daylight ? 1 : 0;
    u.uLevel.value = level;
    u.uFogDensity.value = fogDensity;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    // About a dozen contour bands over the object's height, whatever its shape.
    u.uContours.value = contours / Math.max(0.05, geometry.boundingBox!.max.y);
    material.depthWrite = vibe.style === 'solid';
  }, [material, vibe, tint, fogDensity, geometry, level, contours]);

  useFrame(() => {
    material.uniforms.uEnergy.value = 0.2 + 0.5 * beatKick(frame.beat) + 0.6 * frame.bass;
  });

  return <mesh geometry={geometry} material={material} frustumCulled={false} />;
}

/** A manta ray, its wings flapping slowly. */
function Manta(look: Look) {
  const geometry = useMemo(() => buildGeometry('manta').clone(), []);
  const base = useMemo(() => Float32Array.from(geometry.attributes.position.array), [geometry]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useFrame(() => {
    flap(base, geometry.attributes.position as THREE.BufferAttribute, frame.elapsed);
    geometry.computeVertexNormals();
  });
  return <Styled geometry={geometry} {...look} />;
}

/** A neon wireframe solid. */
function Wire({ variant, tint }: { variant: number; tint: string }) {
  const material = useMemo(() => new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), []);
  useEffect(() => () => material.dispose(), [material]);
  useEffect(() => void material.color.set(tint), [material, tint]);
  useFrame(() => {
    material.opacity = 0.75 + 0.25 * beatKick(frame.beat);
  });
  return <mesh geometry={buildGeometry('polyhedron', variant)} material={material} frustumCulled={false} />;
}

/** A desk globe: the stand stays, the ball turns on its tilted axis. */
function Globe(look: Look) {
  const { ball, lines } = useMemo(globeBall, []);
  useEffect(
    () => () => {
      ball.dispose();
      lines.dispose();
    },
    [ball, lines],
  );
  const lineMaterial = useMemo(() => new THREE.LineBasicMaterial({ transparent: true, opacity: 0.55 }), []);
  useEffect(() => () => lineMaterial.dispose(), [lineMaterial]);
  useEffect(() => void lineMaterial.color.set(look.vibe.daylight ? look.vibe.text : look.tint), [lineMaterial, look.vibe, look.tint]);
  const spin = useRef<THREE.Group>(null);
  useFrame(() => {
    if (spin.current) spin.current.rotation.y = frame.elapsed * 0.25;
  });
  return (
    <>
      <Styled geometry={buildGeometry('globe')} {...look} />
      <group position={[0, GLOBE.center, 0]} rotation={[0, 0, GLOBE.tilt]}>
        <group ref={spin}>
          <Styled geometry={ball} {...look} contours={0} />
          <lineSegments geometry={lines} material={lineMaterial} />
        </group>
      </group>
    </>
  );
}

// ---------------------------------------------------------------------------------------- aurora

const auroraVertex = /* glsl */ `
uniform float uTime;
varying vec2 vUv;
void main() {
  vUv = uv;
  vec3 p = position;
  p.z += sin(uv.x * 9.0 + uTime * 0.21) * 0.05 + sin(uv.x * 23.0 - uTime * 0.37) * 0.015;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;

const auroraFragment = /* glsl */ `
uniform float uTime;
uniform vec3 uLow;
uniform vec3 uHigh;
uniform float uIntensity;
varying vec2 vUv;
float hash(float x) { return fract(sin(x * 127.1) * 43758.5453); }
float noise(float x) {
  float i = floor(x);
  float f = fract(x);
  return mix(hash(i), hash(i + 1.0), f * f * (3.0 - 2.0 * f));
}
void main() {
  float x = vUv.x;
  float y = vUv.y;
  float rays = pow(noise(x * 90.0 + uTime * 0.3) * 0.6 + noise(x * 31.0 - uTime * 0.17) * 0.4, 1.6);
  float stretch = 0.45 + 0.55 * noise(x * 6.0 + uTime * 0.05);
  float body = smoothstep(0.0, 0.06, y) * (1.0 - smoothstep(0.25, 1.0, y));
  float hem = exp(-y * 9.0) * smoothstep(0.0, 0.03, y);
  float ends = smoothstep(0.0, 0.14, x) * smoothstep(1.0, 0.86, x);
  vec3 col = mix(uLow, uHigh, smoothstep(0.15, 0.9, y));
  float a = (body * (0.35 + 0.65 * rays) + hem * 0.8) * stretch * ends * uIntensity;
  gl_FragColor = vec4(col * a, 1.0);
}`;

/** Northern lights: a folded curtain of rays, bright at the hem, fading up into the sky. */
function Aurora({ vibe }: { vibe: Vibe }) {
  const geometry = useMemo(() => {
    const g = new THREE.PlaneGeometry(2, 0.42, 240, 1).translate(0, 0.21, 0);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setZ(i, 0.22 * pos.getX(i) ** 2 + 0.06 * Math.sin(pos.getX(i) * 4));
    return g;
  }, []);
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: auroraVertex,
        fragmentShader: auroraFragment,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        uniforms: { uTime: { value: 0 }, uLow: { value: new THREE.Color() }, uHigh: { value: new THREE.Color() }, uIntensity: { value: 1 } },
      }),
    [],
  );
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );
  useEffect(() => {
    (material.uniforms.uLow.value as THREE.Color).set(vibe.palette[0]);
    (material.uniforms.uHigh.value as THREE.Color).set(vibe.palette[3]);
  }, [material, vibe]);
  useFrame(() => {
    material.uniforms.uTime.value = frame.elapsed;
    material.uniforms.uIntensity.value = 0.85 + 0.3 * frame.energy;
  });
  return <mesh geometry={geometry} material={material} frustumCulled={false} renderOrder={-8} />;
}

// ------------------------------------------------------------------------------------------- sun

const sunVertex = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const sunFragment = /* glsl */ `
uniform float uTime;
uniform vec3 uTop;
uniform vec3 uBottom;
uniform float uGlow;
varying vec2 vUv;
void main() {
  vec2 c = (vUv - 0.5) * 2.0 / 0.62;
  float r = length(c);
  float y = c.y;
  vec3 col = mix(uBottom, uTop, smoothstep(-0.9, 0.9, y));
  // Bands cut across the lower half, wider toward the bottom, sliding slowly down.
  float s = fract(y * 5.0 + uTime * 0.12);
  float cut = smoothstep(0.2, -0.95, y) * 0.6;
  float aa = fwidth(y * 5.0) * 1.5;
  float keep = smoothstep(cut - aa, cut + aa, s);
  float disc = (1.0 - smoothstep(1.0 - fwidth(r) * 1.5, 1.0, r)) * keep;
  float halo = exp(-max(r - 1.0, 0.0) * 3.5) * step(1.0, r) * 0.35;
  gl_FragColor = vec4(col * disc + mix(uBottom, uTop, 0.4) * halo * uGlow, 1.0);
}`;

/** A synthwave sun: a gradient disc with the classic cut bands, always facing the camera. */
function Sun() {
  const mesh = useRef<THREE.Mesh>(null);
  const q = useMemo(() => new THREE.Quaternion(), []);
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: sunVertex,
        fragmentShader: sunFragment,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: { uTime: { value: 0 }, uTop: { value: new THREE.Color('#ffd86b') }, uBottom: { value: new THREE.Color('#ff3fa0') }, uGlow: { value: 1 } },
      }),
    [],
  );
  useEffect(() => () => material.dispose(), [material]);
  useFrame(({ camera }) => {
    const m = mesh.current;
    if (!m?.parent) return;
    m.parent.getWorldQuaternion(q).invert();
    m.quaternion.copy(q).multiply(camera.quaternion);
    material.uniforms.uTime.value = frame.elapsed;
    material.uniforms.uGlow.value = 0.8 + 0.4 * frame.energy;
  });
  return (
    <mesh ref={mesh} material={material} frustumCulled={false} renderOrder={-8}>
      <planeGeometry args={[2, 2]} />
    </mesh>
  );
}

// ------------------------------------------------------------------------------------------ placing

/**
 * Where an object stands (its spot, your Move edits) and how it moves with the music: floating pieces
 * bob and turn on the beat (Beat turns); everything shakes with the bass and pulses on the beat as
 * much as Vibration allows. All of it runs on song time, so renders move exactly like playback.
 */
function Placed({ object: o, at, edit, children }: { object: SceneObject; at: Vec3; edit: ObjectEdit | undefined; children: ReactNode }) {
  const group = useRef<THREE.Group>(null);
  useFrame(() => {
    const g = group.current;
    if (!g) return;
    const { vibration, propMotion } = useSessionStore.getState().settings;
    const t = frame.elapsed;
    const bass = frame.bass;
    const e = edit ?? {};
    // A few hertz at most: a shake, never a frame-to-frame flicker.
    const shake = bass * bass * vibration * (o.kind === 'ground' ? 0.1 : 0.05);
    const bob = o.kind === 'float' ? Math.sin(t * 0.5 + o.seed) * 0.3 : 0;
    g.position.set(
      at[0] + (e.x ?? 0) + shake * Math.sin(t * 23 + o.seed * 3.1),
      at[1] + (e.y ?? 0) + bob + shake * Math.sin(t * 19 + o.seed * 5.7),
      at[2] + (e.z ?? 0) + shake * Math.sin(t * 29 + o.seed * 1.3),
    );
    // Turns 15° per step on the beat, with a slight overshoot; sky pieces also drift round.
    const turn = o.spin ? o.spin * beatStep(frame.beat / o.beats) * (Math.PI / 12) * propMotion : 0;
    g.rotation.y = o.rot + (e.turn ?? 0) * DEG + turn + (o.kind === 'sky' && o.spin ? t * 0.04 : 0);
    const k = (o.size / 2) * (e.size ?? 1) * (1 + (0.035 * beatKick(frame.beat) + 0.05 * bass) * vibration);
    // Landforms heave with the bass like a speaker cone.
    g.scale.set(k, k * (o.kind === 'ground' ? 1 + 0.08 * bass * vibration : 1), k);
  });
  return <group ref={group}>{children}</group>;
}

function Built({ object: o, ...look }: Look & { object: SceneObject }) {
  switch (o.build) {
    case 'aurora':
      return <Aurora vibe={look.vibe} />;
    case 'sun':
      return <Sun />;
    case 'manta':
      return <Manta {...look} />;
    case 'polyhedron':
      return <Wire variant={o.variant ?? 0} tint={look.tint} />;
    case 'globe':
      return <Globe {...look} />;
    default:
      return <Styled geometry={buildGeometry(o.build!, o.variant, o.seed, look.vibe.accent, o.color)} {...look} />;
  }
}

/** The objects round the sheets for the current vibe (see lib/visualization/sceneObjects). */
export function Props() {
  const show = useSessionStore((s) => s.settings.props);
  const edits = useSessionStore((s) => s.settings.objects);
  const fog = useSessionStore((s) => s.settings.fog);
  const quality = useSessionStore(qualityLevel);
  const arrangement = useSessionStore((s) => s.settings.arrangement);
  const count = useSessionStore((s) => s.settings.layerCount);
  const spacing = useSessionStore((s) => s.settings.layerSpacing);
  const vibe = useVibe();
  // Bigger layouts push the objects out with them (never pulled in past where they were designed).
  const fit = layoutFit(arrangement, count, spacing);
  const k = Math.max(1, fit.scale);
  const at = (o: SceneObject): Vec3 => {
    const q = fromReference(o.pos, fit, k);
    return o.kind === 'ground' ? [q[0], o.pos[1], q[2]] : q;
  };
  // On Low, the big landform models (the heaviest meshes) stay out.
  const objects = useMemo(() => objectsFor(vibe.id).filter((o) => quality !== 'low' || !(o.model && o.kind === 'ground')), [vibe.id, quality]);
  const loaded = useGeometries(objects.flatMap((o) => (o.model ? [o.model] : [])));
  if (!show) return null;
  const fogDensity = fogDensityFor(fog, vibe.haze, fit);
  return (
    <group>
      {objects.map((o, i) => {
        const edit = edits[editKey(vibe.id, o.id)];
        if (edit?.hidden) return null;
        const look: Look = {
          vibe,
          tint: vibe.palette[i % 4],
          // Sky pieces stand far out: full fog would swallow them.
          fogDensity: o.kind === 'sky' ? fogDensity * 0.3 : fogDensity,
          level: o.level ?? (o.model ? (o.kind === 'ground' ? 0.4 : o.kind === 'sky' ? 0.8 : 1) : o.kind === 'ground' ? 0.75 : 1),
        };
        const visual = o.model ? loaded[o.model] && <Styled geometry={loaded[o.model]} {...look} /> : <Built object={o} {...look} />;
        return visual ? (
          <Placed key={`${vibe.id}-${o.id}`} object={o} at={at(o)} edit={edit}>
            {visual}
          </Placed>
        ) : null;
      })}
    </group>
  );
}
