import * as THREE from 'three';
import { CARRIER_GLSL } from './shapes';

export const MAX_PULSES = 24;

/**
 * Terrain sheet shaders.
 * The vertex stage rebuilds the height field from the MIDI field texture (landscape + live swell),
 * adds note-onset ripples (analytic gradients) and low-amplitude ambient motion, and derives normals.
 * The fragment stage draws an anti-aliased wire grid that follows the displaced surface, topographic
 * contours, note traces/onset marks, the playhead, edge light and a translucent fill — all in
 * premultiplied alpha. Glow sheets add their lines as light while the fill occludes softly; solid and
 * ink sheets (uInk = 1) lay their lines over the fill as real coverage, so they read on paper too.
 */
const common = /* glsl */ `
uniform sampler2D uField;
uniform float uHasField;
uniform float uTexHalf;

// fuv = (time, pitch) in [0, 1]. MIDI fields store time along x; audio fields (FIELD_TRANSPOSED)
// store one row per slice of time, so live updates are single-row uploads.
vec4 fieldAt(vec2 fuv) {
  if (uHasField < 0.5 || fuv.x < 0.0 || fuv.x > 1.0 || fuv.y < 0.0 || fuv.y > 1.0) return vec4(0.0);
#ifdef FIELD_TRANSPOSED
  return texture2D(uField, vec2(fuv.y, fuv.x + uTexHalf));
#else
  return texture2D(uField, fuv);
#endif
}
`;

export const terrainVertexShader = /* glsl */ `
#define MAX_PULSES ${MAX_PULSES}
${common}
uniform float uTexDuration;
uniform float uTexOffset;
uniform float uSwellAt;
uniform vec2 uTexPitch;
uniform vec2 uViewPitch;
uniform float uViewStart;
uniform float uViewSpan;
uniform float uLoopDur;
uniform float uPlayhead;
uniform float uReveal;
uniform float uFuture;
uniform vec2 uSize;
uniform float uRelief;
uniform float uSwell;
uniform float uRipple;
uniform float uAmbient;
uniform float uAmbientTime;
uniform float uIdle;
uniform float uStep;
uniform float uBlur;
uniform float uGridX;
uniform vec4 uPulses[MAX_PULSES];
uniform int uPulseCount;
${CARRIER_GLSL}

varying vec2 vUv;
varying vec2 vFieldUv;
varying float vLand;
varying float vLive;
varying float vPlayed;
varying float vHeight;
varying float vCursorDist;
varying float vGridX;
varying vec3 vNormal;
varying vec3 vWorldPos;

const float RIPPLE_SPEED = 2.3;
const float RIPPLE_DECAY = 1.8;
const float RIPPLE_WIDTH = 0.45;
const float RIPPLE_FREQ = 7.0;

float sampleTime(float tv) {
  return (uLoopDur > 0.0 && tv >= 0.0) ? mod(tv, uLoopDur) : tv;
}

// Song time → field u (an audio file can start later than the song: uTexOffset).
float timeU(float tv) {
  return (sampleTime(tv) - uTexOffset) / uTexDuration;
}

float edgeTaper(vec2 uv) {
  vec2 a = smoothstep(vec2(0.0), vec2(0.045, 0.07), uv) * smoothstep(vec2(0.0), vec2(0.045, 0.07), 1.0 - uv);
  return a.x * a.y;
}

float ambientField(vec2 p, float t) {
  vec2 q = p + 0.35 * vec2(sin(p.y * 0.73 + t * 0.31), sin(p.x * 0.61 - t * 0.27));
  float a = sin(q.x * 0.92 + t * 0.63) * sin(q.y * 1.13 - t * 0.47);
  a += 0.55 * sin(dot(q, vec2(0.62, 0.79)) * 1.71 - t * 0.83);
  a += 0.30 * sin(dot(q, vec2(-0.71, 0.52)) * 2.93 + t * 1.21);
  return a * 0.42;
}

// Gentle procedural hills for sheets without MIDI (clearly not note-driven: slow, broad, dim).
float idleField(vec2 p, float t) {
  float a = sin(p.x * 0.42 + t * 0.11) * cos(p.y * 0.57 - t * 0.09);
  a += 0.5 * sin(p.x * 0.97 + p.y * 0.71 + t * 0.17);
  a += 0.25 * sin(p.x * -1.9 + p.y * 1.4 - t * 0.23);
  return 0.16 + 0.14 * a;
}

float landAt(float tv, float pitchV) {
  return fieldAt(vec2(timeU(tv), pitchV)).r;
}

// Note landscape + live swell at the playhead + ambient motion.
// Binomial blur along time (scaled to the view so the relief never aliases into walls) and, from the
// same five taps, the time-derivative of the blurred landscape: x = value, y = d/dt.
vec2 landAndSlope(float tv, float pitchV) {
  float a = landAt(tv - 2.0 * uBlur, pitchV);
  float b = landAt(tv - uBlur, pitchV);
  float c = landAt(tv, pitchV);
  float d = landAt(tv + uBlur, pitchV);
  float e = landAt(tv + 2.0 * uBlur, pitchV);
  return vec2((a + e + 4.0 * (b + d) + 6.0 * c) / 16.0, (e - a + 2.0 * (d - b)) / (8.0 * uBlur));
}

// Expanding rings from recent note onsets: x = height, yz = gradient, w = glow energy.
vec4 ripples(vec2 p) {
  vec4 acc = vec4(0.0);
  for (int i = 0; i < MAX_PULSES; i++) {
    if (i >= uPulseCount) break;
    vec4 P = uPulses[i];
    vec2 d = p - (P.xy - 0.5) * uSize;
    float r = length(d) + 1e-4;
    float age = P.z;
    float s = r - age * RIPPLE_SPEED;
    float env = P.w * exp(-age * RIPPLE_DECAY);
    float g = exp(-s * s / (RIPPLE_WIDTH * RIPPLE_WIDTH));
    float w = sin(s * RIPPLE_FREQ);
    float dh = env * g * (RIPPLE_FREQ * cos(s * RIPPLE_FREQ) - 2.0 * s / (RIPPLE_WIDTH * RIPPLE_WIDTH) * w);
    float b = P.w * exp(-age * 4.0) * exp(-r * r * 5.0);
    acc.x += 0.55 * env * g * w + 0.6 * b;
    acc.yz += (0.55 * dh - 6.0 * r * b) * d / r;
    acc.w += env * g * 0.8 + 0.5 * b;
  }
  return acc;
}

// Height = taper · ((land + idle)·relief + live swell + ambient motion), with its gradient built from
// the same taps (10 texture reads per vertex instead of three full evaluations).
void main() {
  vec2 p = (uv - 0.5) * uSize;
  float tv = uViewStart + uv.x * uViewSpan;
  float pitchV = (uViewPitch.x + uv.y * uViewPitch.y - uTexPitch.x) / uTexPitch.y;
  vec2 fuv = vec2(timeU(tv), pitchV);
  float dv = uStep * uViewPitch.y / uTexPitch.y; // one vertex step along pitch, in texture v
  float wy = 2.0 * uStep * uSize.y;               // world distance across that central difference

  float played = 1.0 - smoothstep(-0.006, 0.006, (tv - uReveal) / uViewSpan);
  float future = mix(uFuture, 1.0, played);
  vec2 ls = landAndSlope(tv, pitchV);
  float land = ls.x * future;
  float landDx = ls.y * uViewSpan / uSize.x * future;
  float landDy = (landAt(tv, pitchV + dv) - landAt(tv, pitchV - dv)) / wy * future;

  // Live swell: sounding notes read at the playhead, falling off with distance from it.
  float pu = timeU(uSwellAt);
  float cx = (tv - uPlayhead) / uViewSpan * uSize.x;
  float s2 = cx < 0.0 ? 1.69 : 0.1444; // (1.3)² behind, (0.38)² ahead
  float fall = exp(-cx * cx / s2);
  float g0 = fieldAt(vec2(pu, pitchV)).g;
  float live = g0 * fall;
  float liveDx = -2.0 * cx / s2 * live;
  float liveDy = (fieldAt(vec2(pu, pitchV + dv)).g - fieldAt(vec2(pu, pitchV - dv)).g) / wy * fall;

  // Ambient (and idle) motion: cheap trig, finite differences.
  float ex = uStep * uSize.x;
  float ey = uStep * uSize.y;
  float t = uAmbientTime;
  float a0 = ambientField(p, t);
  float ambDx = (ambientField(p + vec2(ex, 0.0), t) - a0) / ex;
  float ambDy = (ambientField(p + vec2(0.0, ey), t) - a0) / ey;
  float idle = 0.0, idleDx = 0.0, idleDy = 0.0;
  if (uIdle > 0.0) {
    idle = idleField(p, t);
    idleDx = (idleField(p + vec2(ex, 0.0), t) - idle) / ex;
    idleDy = (idleField(p + vec2(0.0, ey), t) - idle) / ey;
  }

  float taper = edgeTaper(uv);
  vec4 rp = ripples(p) * taper;
  float h = taper * ((land + idle) * uRelief + live * uSwell + a0 * uAmbient) + rp.x * uRipple;
  float dhdx = taper * ((landDx + idleDx) * uRelief + liveDx * uSwell + ambDx * uAmbient) + rp.y * uRipple;
  float dhdy = taper * ((landDy + idleDy) * uRelief + liveDy * uSwell + ambDy * uAmbient) + rp.z * uRipple;

  // The carrier surface (flat, curve, blob…) with the terrain pushed out along its normal. For the
  // flat carrier, (x, 0, −y), this is exactly the old height field: high pitches recede along −Z.
  vec3 base = carrier(p);
  const float e = 0.01;
  vec3 tanU = (carrier(p + vec2(e, 0.0)) - carrier(p - vec2(e, 0.0))) / (2.0 * e);
  vec3 tanV = (carrier(p + vec2(0.0, e)) - carrier(p - vec2(0.0, e))) / (2.0 * e);
  vec3 cn = cross(tanU, tanV);
  float cl = length(cn);
  // Degenerate only at the blob's poles: point straight out from its centre there.
  vec3 N = cl > 1e-6 ? cn / cl : (length(base) > 1e-6 ? normalize(base) : vec3(0.0, 1.0, 0.0));
  vec3 pos = base + N * h;
  vec3 dn = cn + dhdy * cross(tanU, N) + dhdx * cross(N, tanV);
  vec4 world = modelMatrix * vec4(pos, 1.0);
  vWorldPos = world.xyz;
  vNormal = normalize(mat3(modelMatrix) * (length(dn) > 1e-6 ? dn : N));
  vUv = uv;
  vFieldUv = fuv;
  vLand = land;
  vLive = live + rp.w * min(1.0, uRipple * 3.0);
  vPlayed = played;
  vHeight = h;
  vCursorDist = cx;
  vGridX = tv / uViewSpan * uGridX;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

export const terrainFragmentShader = /* glsl */ `
${common}
uniform vec3 uColor;
uniform vec3 uColorHi;
uniform vec3 uFillColor;
uniform float uIntensity;
uniform float uGlow;
uniform float uGridZ;
uniform float uContour;
uniform float uFill;
uniform float uInk;
uniform float uSolid;
uniform float uGridW;
uniform float uContourW;
uniform float uTrace;
uniform float uCursor;
uniform float uFogDensity;
uniform vec2 uSize;
uniform float uShape;

varying vec2 vUv;
varying vec2 vFieldUv;
varying float vLand;
varying float vLive;
varying float vPlayed;
varying float vHeight;
varying float vCursorDist;
varying float vGridX;
varying vec3 vNormal;
varying vec3 vWorldPos;

// Constant-pixel-width anti-aliased line on integer values of coord; fades out before it can alias.
float gridLine(float coord, float px) {
  float fw = max(fwidth(coord), 1e-4);
  float d = abs(fract(coord + 0.5) - 0.5);
  return (1.0 - smoothstep(0.0, fw * px, d)) * (1.0 - smoothstep(0.2, 0.55, fw));
}

void main() {
  // With MSAA, edge pixels are shaded at their centre even when it lies outside a (sliver) triangle,
  // so varyings are extrapolated. Clamp every one that feeds an unbounded term, or grazing edges
  // emit huge "firefly" values that bloom into white orbs.
  vec2 uv = clamp(vUv, 0.0, 1.0);
  float playedV = clamp(vPlayed, 0.0, 1.0);
  vec3 N = normalize(vNormal);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(cameraPosition - vWorldPos);
  float facing = 1.0 - min(abs(dot(N, V)), 1.0);
  float fres = facing * facing * facing;
  float h = clamp(vLand, 0.0, 1.2);
  float lit = mix(0.4, 1.0, playedV);

  float minor = max(gridLine(vGridX, 1.1), gridLine(vUv.y * uGridZ, 1.1));
  float major = max(gridLine(vGridX * 0.25, 1.35), gridLine(vUv.y * uGridZ * 0.25, 1.35));
  float grid = max(minor * 0.7, major);

  float contour = uContour > 0.0
    ? gridLine(vHeight * uContour + 0.5, 1.0) * smoothstep(0.04, 0.18, h + vLive)
    : 0.0;

  vec4 f = fieldAt(vFieldUv);

  // Line strengths. Sounding notes and ripples light up the wireframe itself, never a solid blob.
  float live = clamp(vLive, 0.0, 1.5) * uGlow;
  float sGrid = grid * uGridW * (0.22 + 0.85 * h + 1.4 * live) * lit;
  float sContour = contour * uContourW * (0.32 + 0.5 * live) * lit;
  float sTrace = f.a * uTrace * (0.12 + 0.55 * playedV) * (0.5 + h);
  float sOnset = f.b * (0.08 + 0.5 * playedV);
  float c2 = vCursorDist * vCursorDist;
  float sCursor = (exp(-c2 * 900.0) * 1.1 + exp(-c2 * 14.0) * 0.1) * uCursor * uGlow;

  // A Halo's lowest and highest pitches meet at the top of the ring. Glowing rings fade into that
  // seam (no border lines across it); solid and ink rings keep a crisp, outlined end.
  bool halo = abs(uShape - 12.0) < 0.5 && uSolid < 0.5 && uInk < 0.5;
  float seam = halo ? smoothstep(0.0, 0.035, uv.y) * smoothstep(0.0, 0.035, 1.0 - uv.y) : 1.0;
  vec2 ed = min(uv, 1.0 - uv) * uSize;
  float edgeD = halo ? ed.x : min(ed.x, ed.y);
  float border = 1.0 - smoothstep(0.0, max(fwidth(edgeD), 1e-4) * 1.5, edgeD - 0.01);
  float sBorder = (border * 0.6 + exp(-edgeD * 5.0) * 0.14) * uGlow;

  vec3 lineCol = mix(uColor, uColorHi, smoothstep(0.1, 1.0, h + 0.5 * live));
  vec3 glow = lineCol * sGrid + uColorHi * (sContour + sTrace + live * 0.16 + sCursor + sBorder + fres * 0.12 * (0.3 + h));
  glow += vec3(0.7, 0.92, 1.0) * sOnset;

  float ndl = max(dot(N, normalize(vec3(-0.35, 0.85, 0.4))), 0.0);
  vec3 fillGlow = uFillColor * (0.55 + 0.45 * ndl) * (0.4 + 1.3 * h) + uColorHi * fres * 0.12;
  vec3 fillSolid = uFillColor * (0.4 + 0.72 * ndl) * (0.92 + 0.2 * h);
  vec3 fillCol = mix(fillGlow, fillSolid, uSolid);
  float fillA = mix(clamp(uFill * (0.35 + 0.65 * h) + fres * 0.06, 0.0, 0.9), uFill, uSolid);

  // Premultiplied: fill, then (solid / ink) base lines and highlights laid over it, then (glow) light.
  vec3 rgb = fillCol * fillA;
  float a = fillA;
  float aBase = clamp(sGrid + sContour + border * 0.8, 0.0, 1.0) * uInk;
  float aHi = clamp(sTrace * 0.8 + sOnset + sCursor + live * 0.25, 0.0, 0.9) * uInk;
  rgb = mix(rgb, uColor, aBase);
  a = mix(a, 1.0, aBase);
  rgb = mix(rgb, uColorHi, aHi);
  a = mix(a, 1.0, aHi);
  rgb += glow * (1.0 - uInk);

  float dist = length(cameraPosition - vWorldPos);
  float fog = exp(-uFogDensity * uFogDensity * dist * dist);
  float k = uIntensity * fog * seam;
  gl_FragColor = vec4(rgb * k, clamp(a * k, 0.0, 1.0));
}
`;

export function createTerrainMaterial(transposed = false): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    defines: transposed ? { FIELD_TRANSPOSED: '' } : {},
    vertexShader: terrainVertexShader,
    fragmentShader: terrainFragmentShader,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    // Premultiplied alpha: rgb is added, alpha darkens what is behind (fill).
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.OneFactor,
    blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    uniforms: {
      uField: { value: null },
      uHasField: { value: 0 },
      uTexDuration: { value: 1 },
      uTexOffset: { value: 0 },
      uTexHalf: { value: 0 },
      uSwellAt: { value: 0 },
      uTexPitch: { value: new THREE.Vector2(0, 128) },
      uViewPitch: { value: new THREE.Vector2(36, 48) },
      uViewStart: { value: 0 },
      uViewSpan: { value: 1 },
      uLoopDur: { value: 0 },
      uPlayhead: { value: 0 },
      uReveal: { value: 0 },
      uFuture: { value: 0.45 },
      uSize: { value: new THREE.Vector2(12, 8) },
      uRelief: { value: 1 },
      uSwell: { value: 0.35 },
      uRipple: { value: 0.25 },
      uAmbient: { value: 0.06 },
      uAmbientTime: { value: 0 },
      uIdle: { value: 0 },
      uStep: { value: 1 / 200 },
      uBlur: { value: 0.1 },
      uGridX: { value: 96 },
      uPulses: { value: new Float32Array(MAX_PULSES * 4) },
      uPulseCount: { value: 0 },
      uShape: { value: 0 },
      uShapeAmt: { value: 1 },
      uColor: { value: new THREE.Color() },
      uColorHi: { value: new THREE.Color() },
      uFillColor: { value: new THREE.Color() },
      uIntensity: { value: 1 },
      uGlow: { value: 1 },
      uGridZ: { value: 64 },
      uContour: { value: 6 },
      uFill: { value: 0.1 },
      uInk: { value: 0 },
      uSolid: { value: 0 },
      uGridW: { value: 1 },
      uContourW: { value: 1 },
      uTrace: { value: 0.7 },
      uCursor: { value: 1 },
      uFogDensity: { value: 0.02 },
    },
  });
}

/** Uploads a field as a filterable RGBA half-float texture (time along u, pitch along v). */
export function createFieldTexture(field: { data: Float32Array; width: number; height: number }): THREE.DataTexture {
  const half = new Uint16Array(field.data.length);
  for (let i = 0; i < half.length; i++) half[i] = THREE.DataUtils.toHalfFloat(field.data[i]);
  const tex = new THREE.DataTexture(half, field.width, field.height, THREE.RGBAFormat, THREE.HalfFloatType);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}
