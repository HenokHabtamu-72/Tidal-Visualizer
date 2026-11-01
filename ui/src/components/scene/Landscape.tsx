import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { MeshReflectorMaterial } from '@react-three/drei';
import { frame } from '../../lib/visualization/viewState';
import type { Vibe } from '../../lib/visualization/vibes';
import { QUALITY, qualityLevel, useSessionStore, useVibe } from '../../store/sessionStore';
import { layoutFit } from '../../lib/visualization/arrangements';

// ------------------------------------------------------------------------------------------- noise

function hash3(x: number, y: number, z: number) {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
}

/** Smooth value noise in [-1, 1]. */
function valueNoise(x: number, y: number, z: number) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);
  const s = (t: number) => t * t * (3 - 2 * t);
  const u = s(x - xi);
  const v = s(y - yi);
  const w = s(z - zi);
  const c = (dx: number, dy: number, dz: number) => hash3(xi + dx, yi + dy, zi + dz);
  const mix = (a: number, b: number, t: number) => a + (b - a) * t;
  const n = mix(
    mix(mix(c(0, 0, 0), c(1, 0, 0), u), mix(c(0, 1, 0), c(1, 1, 0), u), v),
    mix(mix(c(0, 0, 1), c(1, 0, 1), u), mix(c(0, 1, 1), c(1, 1, 1), u), v),
    w,
  );
  return n * 2 - 1;
}

function fbm(x: number, y: number, z: number) {
  let sum = 0;
  let amp = 0.5;
  let f = 1;
  for (let o = 0; o < 4; o++) {
    sum += amp * valueNoise(x * f, y * f, z * f);
    f *= 2.1;
    amp *= 0.5;
  }
  return sum;
}

// ------------------------------------------------------------------------------------------ ground

const poolFragment = /* glsl */ `
uniform vec3 uColor;
uniform float uIntensity;
varying vec2 vUv;
void main() {
  vec2 c = (vUv - 0.5) * 2.0;
  float a = exp(-dot(c, c) * 2.2);
  gl_FragColor = vec4(uColor * a * uIntensity, 1.0);
}`;

const planeVertex = 'varying vec2 vUv; varying vec3 vWorld; void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }';

/** A soft additive glow on the floor under the stack (glow vibes only). */
function Pool({ color }: { color: string }) {
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: planeVertex,
        fragmentShader: poolFragment,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: { uColor: { value: new THREE.Color() }, uIntensity: { value: 0.12 } },
      }),
    [],
  );
  useEffect(() => () => material.dispose(), [material]);
  useEffect(() => void (material.uniforms.uColor.value as THREE.Color).set(color).multiplyScalar(0.55), [material, color]);
  useFrame(() => {
    material.uniforms.uIntensity.value = 0.22 + 0.25 * frame.energy;
  });
  return (
    <mesh rotation-x={-Math.PI / 2} position-y={0.02} material={material} renderOrder={1}>
      <planeGeometry args={[30, 24]} />
    </mesh>
  );
}

function Ground({ vibe }: { vibe: Vibe }) {
  const level = useSessionStore(qualityLevel);
  const reflector = vibe.mirror ? QUALITY[level].reflector : 0;
  return (
    <group>
      <mesh rotation-x={-Math.PI / 2}>
        <planeGeometry args={[220, 220]} />
        {reflector > 0 ? (
          // The reflection is multiplied by the (dark) base colour, hence the high mix strength.
          <MeshReflectorMaterial
            key={reflector}
            resolution={reflector}
            blur={[160, 50]}
            mixBlur={0.5}
            mixStrength={36}
            mixContrast={1}
            mirror={0.8}
            depthScale={0}
            roughness={0.85}
            metalness={0.5}
            color={vibe.ground!}
          />
        ) : (
          <meshStandardMaterial color={vibe.ground!} roughness={vibe.daylight ? 1 : 0.85} metalness={vibe.daylight ? 0 : 0.4} />
        )}
      </mesh>
      {vibe.style === 'glow' && <Pool color={vibe.palette[1]} />}
    </group>
  );
}

const gridFragment = /* glsl */ `
uniform vec3 uColor;
uniform float uIntensity;
varying vec3 vWorld;
void main() {
  vec2 g = vWorld.xz / 1.6;
  vec2 w = max(fwidth(g), vec2(1e-4));
  vec2 d = abs(fract(g - 0.5) - 0.5) / w;
  float line = (1.0 - min(min(d.x, d.y) / 1.2, 1.0)) * (1.0 - smoothstep(0.25, 0.6, max(w.x, w.y)));
  float fade = exp(-length(vWorld.xz) * 0.035);
  gl_FragColor = vec4(uColor * line * fade * uIntensity, 1.0);
}`;

/** Retro floor grid, drawn additively over the ground. */
function GridFloor({ color }: { color: string }) {
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: planeVertex,
        fragmentShader: gridFragment,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: { uColor: { value: new THREE.Color() }, uIntensity: { value: 0.9 } },
      }),
    [],
  );
  useEffect(() => () => material.dispose(), [material]);
  useEffect(() => void (material.uniforms.uColor.value as THREE.Color).set(color), [material, color]);
  useFrame(() => {
    material.uniforms.uIntensity.value = 0.75 + 0.5 * frame.energy;
  });
  return (
    <mesh rotation-x={-Math.PI / 2} position-y={0.01} material={material} renderOrder={1}>
      <planeGeometry args={[160, 160]} />
    </mesh>
  );
}

// ------------------------------------------------------------------------------------------- rocks

/** [x, z, scaleX, scaleY, scaleZ, rotationY, seed] */
type Rock = [number, number, number, number, number, number, number];

/** A low, distant ridge dissolving into the haze. */
const RIDGE: Rock[] = [
  [-15, -36, 10, 5.5, 5, 0.3, 7],
  [2, -42, 13, 7, 6, 1.2, 8],
  [19, -33, 9, 4.5, 5, 2.2, 9],
  [-31, -22, 7, 6.5, 5, 0.9, 10],
  [33, -19, 7, 6, 5, 1.6, 6],
];

/** Spires at the frame edges, plus the ridge. */
const SPIRES: Rock[] = [
  [-16.5, -2, 2.0, 5.2, 1.8, 0.4, 1],
  [-13.8, 5, 1.3, 2.4, 1.5, 1.1, 2],
  [16.8, -5.5, 2.2, 5.8, 2.0, 0.7, 4],
  [14.2, 4.2, 1.1, 1.9, 1.3, 2.4, 5],
  ...RIDGE,
];

/** Boulders on the cave floor, kept to the sides and the foreground corners of the default view. */
const BOULDERS: Rock[] = [
  [-19, -4, 4.5, 5, 4, 0.4, 11],
  [-14, 9, 3, 2.2, 3, 1.3, 12],
  [21, -8, 5, 6.5, 4.5, 2.1, 13],
  [17, 9, 2.6, 1.8, 2.6, 0.7, 14],
  [-3, 21, 6, 2.4, 3.5, 2.6, 15],
  [24, 16, 5, 3.5, 4, 1.9, 16],
  [-24, 18, 5, 4, 4, 0.2, 17],
  [6, -22, 7, 5, 5, 1.1, 18],
  [-12, -20, 6, 6, 5, 2.4, 19],
];

function rockGeometry(seed: number): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, 3);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n =
      0.22 * Math.sin(3.1 * v.x + seed) * Math.sin(2.7 * v.y + 2 * seed) * Math.sin(3.3 * v.z + 3 * seed) +
      0.1 * Math.sin(7.3 * v.x + 1.7 * seed) * Math.sin(6.1 * v.z - seed) +
      0.05 * Math.sin(13 * v.y + seed);
    v.multiplyScalar(1 + n);
    v.y = Math.max(v.y, -0.35);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

function Rocks({ rocks, color, daylight }: { rocks: Rock[]; color: string; daylight: boolean }) {
  const geometries = useMemo(() => rocks.map((r) => rockGeometry(r[6])), [rocks]);
  useEffect(() => () => geometries.forEach((g) => g.dispose()), [geometries]);
  return (
    <group>
      {rocks.map(([x, z, sx, sy, sz, ry], i) => (
        <mesh key={i} geometry={geometries[i]} position={[x, sy * 0.3, z]} scale={[sx, sy, sz]} rotation-y={ry}>
          <meshStandardMaterial color={color} roughness={0.92} metalness={daylight ? 0 : 0.15} flatShading />
        </mesh>
      ))}
    </group>
  );
}

/** A rough rock vault around the whole scene, seen from inside (the ocean 2 cave). */
function caveGeometry() {
  const g = new THREE.IcosahedronGeometry(1, 30);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const r = 1 + 0.17 * fbm(v.x * 2.3 + 7, v.y * 2.3, v.z * 2.3) + 0.05 * fbm(v.x * 9, v.y * 9 + 3, v.z * 9);
    pos.setXYZ(i, v.x * r * 40, v.y * r * 24 + 3, v.z * r * 40);
  }
  g.computeVertexNormals();
  return g;
}

function Cave({ color }: { color: string }) {
  const geometry = useMemo(caveGeometry, []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <group>
      <mesh geometry={geometry}>
        <meshStandardMaterial color={color} roughness={0.95} metalness={0.05} flatShading side={THREE.BackSide} />
      </mesh>
      <Rocks rocks={BOULDERS} color={color} daylight={false} />
    </group>
  );
}

// ------------------------------------------------------------------------------------------ lights

function Lights({ vibe }: { vibe: Vibe }) {
  const glow = useRef<THREE.PointLight>(null);
  const day = vibe.daylight;
  useFrame(() => {
    if (glow.current) glow.current.intensity = day ? 0 : 22 + 40 * frame.energy;
  });
  return (
    <>
      <hemisphereLight color={vibe.sky[1]} groundColor={vibe.ground ?? vibe.sky[0]} intensity={day ? 1.3 : 0.35} />
      <directionalLight position={[-8, 16, -14]} intensity={day ? 1.5 : 1.1} color={vibe.light} />
      <directionalLight position={[10, 14, 9]} intensity={day ? 1.6 : 0.12} color={day ? '#ffffff' : '#2a5f86'} />
      <pointLight ref={glow} position={[0, 4.5, 0]} color={vibe.palette[0]} distance={vibe.set === 'cave' ? 70 : 34} decay={1.6} />
      {/* Inside the cave the key light can't reach the far wall; this one, from behind the camera, can. */}
      {vibe.set === 'cave' && <directionalLight position={[8, 10, 20]} intensity={2.4} color={vibe.light} />}
    </>
  );
}

export function Landscape() {
  const vibe = useVibe();
  const arrangement = useSessionStore((s) => s.settings.arrangement);
  const count = useSessionStore((s) => s.settings.layerCount);
  const spacing = useSessionStore((s) => s.settings.layerSpacing);
  // The set grows with layouts bigger than the four-sheet stack, so nothing ends up inside a wall.
  const k = Math.max(1, layoutFit(arrangement, count, spacing).scale);
  return (
    <>
      <Lights vibe={vibe} />
      {vibe.ground && <Ground vibe={vibe} />}
      <group scale={k}>
        {vibe.set === 'cave' && <Cave color={vibe.rock} />}
        {vibe.set === 'spires' && <Rocks rocks={SPIRES} color={vibe.rock} daylight={vibe.daylight} />}
        {vibe.set === 'ridge' && <Rocks rocks={RIDGE} color={vibe.rock} daylight={vibe.daylight} />}
      </group>
      {vibe.set === 'grid' && <GridFloor color={vibe.rock} />}
    </>
  );
}
