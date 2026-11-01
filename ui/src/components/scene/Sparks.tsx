import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { CARRIER_GLSL } from '../../lib/visualization/shapes';
import { MAX_PULSES } from '../../lib/visualization/terrainShaders';
import { useSessionStore, useVibe } from '../../store/sessionStore';

/** Sparks per hit. */
const PER_PULSE = 40;

/**
 * Sparks thrown off a sheet by every hit: each recent onset (the same pulses that ripple the sheet)
 * fires a burst from where it struck, out along the sheet's surface normal, falling back as they
 * fade. Positions are a pure function of each pulse's age, so renders match playback; the GPU does
 * all of it from the sheet's own uniforms.
 */
const vertex = /* glsl */ `
#define MAX_PULSES ${MAX_PULSES}
uniform vec4 uPulses[MAX_PULSES];
uniform int uPulseCount;
uniform vec2 uSize;
uniform float uRelief;
uniform float uAmount;
uniform float uPointScale;
${CARRIER_GLSL}
attribute float aPulse;
attribute vec3 aSeed;
varying float vAlpha;

void main() {
  int i = int(aPulse + 0.5);
  vec4 P = i < uPulseCount ? uPulses[i] : vec4(0.0);
  float age = P.z;
  float life = 0.7 + 0.6 * aSeed.z;
  if (i >= uPulseCount || uAmount <= 0.0 || age < 0.0 || age > life || P.w < 0.06) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    vAlpha = 0.0;
    return;
  }
  vec2 p = (P.xy - 0.5) * uSize;
  vec3 base = carrier(p);
  const float e = 0.01;
  vec3 tu = (carrier(p + vec2(e, 0.0)) - carrier(p - vec2(e, 0.0))) / (2.0 * e);
  vec3 tv = (carrier(p + vec2(0.0, e)) - carrier(p - vec2(0.0, e))) / (2.0 * e);
  vec3 n = cross(tu, tv);
  vec3 N = length(n) > 1e-6 ? normalize(n) : vec3(0.0, 1.0, 0.0);
  vec3 origin = base + N * (0.6 * uRelief * P.w);
  float ang = aSeed.x * 6.2831853;
  vec3 side = cos(ang) * normalize(tu) + sin(ang) * normalize(tv);
  vec3 dir = normalize(N + (0.35 + 0.6 * aSeed.y) * side);
  float speed = (2.2 + 3.8 * aSeed.y) * (0.55 + 0.7 * P.w) * (0.6 + 0.4 * uAmount);
  vec3 pos = origin + dir * speed * age - N * 3.2 * age * age;
  float fade = 1.0 - age / life;
  vAlpha = min(1.0, P.w * 1.4) * fade * fade * uAmount;
  vec4 mv = modelViewMatrix * vec4(pos, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = uPointScale * (0.5 + 0.9 * aSeed.z) * (0.4 + 0.6 * fade) / max(0.5, -mv.z);
}
`;

const fragment = /* glsl */ `
uniform vec3 uColor;
uniform float uDay;
varying float vAlpha;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = dot(c, c) * 4.0;
  if (d > 1.0 || vAlpha <= 0.0) discard;
  float core = exp(-d * 3.0);
  // A white-hot core in the layer's colour; on daylight scenes, solid ink-coloured flecks.
  vec3 col = mix(uColor, vec3(1.0), core * 0.65 * (1.0 - uDay));
  gl_FragColor = vec4(col * (1.0 + 1.6 * core * (1.0 - uDay)), vAlpha * (uDay > 0.5 ? (1.0 - d) : core));
}
`;

export function Sparks({ terrain, color }: { terrain: THREE.ShaderMaterial; color: string }) {
  const vibe = useVibe();
  const geometry = useMemo(() => {
    const n = MAX_PULSES * PER_PULSE;
    const g = new THREE.BufferGeometry();
    const pulse = new Float32Array(n);
    const seed = new Float32Array(n * 3);
    let s = 0x2f6e2b1;
    const rand = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    for (let k = 0; k < n; k++) {
      pulse[k] = Math.floor(k / PER_PULSE);
      seed[k * 3] = rand();
      seed[k * 3 + 1] = rand();
      seed[k * 3 + 2] = rand();
    }
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('aPulse', new THREE.BufferAttribute(pulse, 1));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 3));
    return g;
  }, []);
  useEffect(() => () => geometry.dispose(), [geometry]);

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: vertex,
        fragmentShader: fragment,
        uniforms: {
          // Shared with the sheet: the same pulses, the same shape.
          uPulses: terrain.uniforms.uPulses,
          uPulseCount: { value: 0 },
          uSize: terrain.uniforms.uSize,
          uShape: terrain.uniforms.uShape,
          uShapeAmt: terrain.uniforms.uShapeAmt,
          uRelief: { value: 1 },
          uAmount: { value: 0 },
          uPointScale: { value: 40 },
          uColor: { value: new THREE.Color() },
          uDay: { value: 0 },
        },
        transparent: true,
        depthWrite: false,
      }),
    [terrain],
  );
  useEffect(() => () => material.dispose(), [material]);

  useEffect(() => {
    material.uniforms.uColor.value.set(vibe.daylight ? vibe.accent : color);
    material.uniforms.uDay.value = vibe.daylight ? 1 : 0;
    material.blending = vibe.daylight ? THREE.NormalBlending : THREE.AdditiveBlending;
    material.needsUpdate = true;
  }, [material, color, vibe]);

  useFrame(({ size, viewport }) => {
    const u = material.uniforms;
    u.uAmount.value = useSessionStore.getState().settings.fxSparks;
    u.uPulseCount.value = terrain.uniforms.uPulseCount.value;
    u.uRelief.value = terrain.uniforms.uRelief.value;
    // Point size in pixels at 1 unit from the camera, so a 1080p render sizes sparks like the preview.
    u.uPointScale.value = 0.17 * size.height * viewport.dpr;
  });

  return <points geometry={geometry} material={material} frustumCulled={false} renderOrder={3} />;
}
