/**
 * Sheet shapes. Each is a carrier surface S(x, y) that a sheet is draped over: x runs along time
 * (−W/2…W/2), y along pitch (−D/2…D/2), and the MIDI terrain is pushed out along the carrier's normal.
 * Flat is (x, 0, −y). Every shape keeps that orientation (normal up, pitch receding) and hovers around
 * height 0, so stacks and arrangements still line up. The same maths runs in TypeScript (labels,
 * brackets, side walls, thumbnails) and GLSL (the sheet itself) — keep the two in step.
 */
export type ShapeId = 'flat' | 'curve' | 'wave' | 'saddle' | 'bowl' | 'dome' | 'ripple' | 'funnel' | 'twist' | 'crate' | 'tube' | 'blob' | 'halo';

export const SHAPES: { id: ShapeId; name: string; hint: string; closed?: boolean }[] = [
  { id: 'flat', name: 'Flat', hint: 'The classic flat sheet' },
  { id: 'curve', name: 'Curve', hint: 'Bent into an arc along time, like a curved screen' },
  { id: 'wave', name: 'Wave', hint: 'Rolling ridges along time' },
  { id: 'saddle', name: 'Saddle', hint: 'Rises along time, falls along pitch' },
  { id: 'bowl', name: 'Bowl', hint: 'Rises toward every edge' },
  { id: 'dome', name: 'Dome', hint: 'A hill in the middle' },
  { id: 'ripple', name: 'Ripple', hint: 'Rings spreading from the centre' },
  { id: 'funnel', name: 'Funnel', hint: 'A sinkhole in the middle' },
  { id: 'twist', name: 'Twist', hint: 'A ribbon twisted along time' },
  { id: 'crate', name: 'Crate', hint: 'Egg-crate peaks and dips' },
  { id: 'tube', name: 'Tube', hint: 'Rolled into a tunnel along time', closed: true },
  { id: 'blob', name: 'Blob', hint: 'Wrapped into a wobbly sphere', closed: true },
  { id: 'halo', name: 'Halo', hint: 'A ring: pitch round the circle, time running outward; the amount sets its size, so sheets nest', closed: true },
];

export const shapeIndex = (id: ShapeId) => Math.max(0, SHAPES.findIndex((s) => s.id === id));
export const isClosedShape = (id: ShapeId) => !!SHAPES[shapeIndex(id)].closed;

export type Vec3 = [number, number, number];

const TAU = Math.PI * 2;
/** How much of the circle a Halo's pitch range fills (a sliver stays open where it starts and ends). */
const HALO_SPAN = 0.985;
/** A Halo ring's width (the time it shows, from its inner to its outer edge). */
export const HALO_WIDTH = 1.5;
/** Radius of a Halo at time position x: inner radius 1.2–7.2 by amount, then outward with time. */
export const haloRadius = (a: number, x: number, W: number) => 1.2 + 4 * a + (x / W + 0.5) * HALO_WIDTH;

/** Carrier point for sheet coordinates (x, y) on a W × D sheet. `a` is the shape amount (0–1.5). */
export function carrier(shape: number, a: number, x: number, y: number, W: number, D: number): Vec3 {
  const u = (2 * x) / W;
  const v = (2 * y) / D;
  switch (shape) {
    case 1: {
      // Curve: bent along time through up to 120°, keeping the sheet's length; centred on height 0.
      const bend = a * 2.0944;
      if (bend < 1e-4) return [x, 0, -y];
      const R = W / bend;
      const lift = R * (1 - Math.cos(W / 2 / R));
      return [R * Math.sin(x / R), R * (1 - Math.cos(x / R)) - lift / 2, -y];
    }
    case 2:
      return [x, 0.9 * a * Math.sin((3 * Math.PI * x) / W), -y];
    case 3:
      return [x, 1.6 * a * (u * u - v * v), -y];
    case 4:
      return [x, 0.9 * a * (u * u + v * v - 2 / 3), -y];
    case 5:
      return [x, 2.2 * a * (Math.exp(-2.2 * (u * u + v * v)) - 0.3), -y];
    case 6: {
      const r = Math.hypot(x, y);
      return [x, 0.6 * a * Math.cos(r * 1.7) * Math.exp(-r * 0.07), -y];
    }
    case 7: {
      const r = Math.hypot(x, y) / 1.3;
      return [x, a * (0.55 - 3 / (1 + r * r)), -y];
    }
    case 8: {
      const t = (a * u * Math.PI) / 2;
      return [x, y * Math.sin(t), -y * Math.cos(t)];
    }
    case 9:
      return [x, 0.7 * a * Math.sin((TAU * x) / 4) * Math.sin((TAU * y) / 4), -y];
    case 10: {
      // Tube: pitch wraps round the time axis (amount sets how far it closes); axis at height 0.
      const f = Math.min(0.97, 0.3 + 0.67 * a);
      const R = D / (TAU * f);
      const phi = (y / D) * TAU * f;
      return [x, -R * Math.cos(phi), -R * Math.sin(phi)];
    }
    case 11: {
      // Blob: longitude from time, latitude from pitch, with a wobble that grows with the amount.
      const lon = (x / W + 0.5) * TAU;
      const lat = (y / D) * Math.PI;
      const w = 1 + a * (0.16 * Math.sin(3 * lon + 1.1) * Math.cos(2 * lat) + 0.09 * Math.sin(5 * lat + 2 * lon));
      const r = 3.3 * w;
      return [r * Math.cos(lat) * Math.cos(lon), r * Math.sin(lat), -r * Math.cos(lat) * Math.sin(lon)];
    }
    case 12: {
      // Halo: a flat ring round the centre, pitch round the circle (lowest at the far edge), time
      // running outward, so the newest sound is the outer rim. The amount sets the inner radius:
      // sheets with different amounts nest into concentric rings.
      const r = haloRadius(a, x, W);
      const th = Math.PI / 2 + (y / D + 0.5) * TAU * HALO_SPAN;
      return [r * Math.cos(th), 0, -r * Math.sin(th)];
    }
    default:
      return [x, 0, -y];
  }
}

const sub = (p: Vec3, q: Vec3): Vec3 => [p[0] - q[0], p[1] - q[1], p[2] - q[2]];
const cross = (p: Vec3, q: Vec3): Vec3 => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];

/** Unit normal of the carrier (the direction terrain is pushed), by central differences. */
export function carrierNormal(shape: number, a: number, x: number, y: number, W: number, D: number): Vec3 {
  const e = 0.01;
  const tu = sub(carrier(shape, a, x + e, y, W, D), carrier(shape, a, x - e, y, W, D));
  const tv = sub(carrier(shape, a, x, y + e, W, D), carrier(shape, a, x, y - e, W, D));
  const n = cross(tu, tv);
  const len = Math.hypot(...n);
  if (len > 1e-9) return [n[0] / len, n[1] / len, n[2] / len];
  // The blob's poles: point straight out from its centre.
  const c = carrier(shape, a, x, y, W, D);
  const l = Math.hypot(...c);
  return l > 1e-9 ? [c[0] / l, c[1] / l, c[2] / l] : [0, 1, 0];
}

/** The same carrier in GLSL, for the terrain vertex shader (uShape, uShapeAmt, uSize). */
export const CARRIER_GLSL = /* glsl */ `
uniform float uShape;
uniform float uShapeAmt;

vec3 carrier(vec2 p) {
  float W = uSize.x;
  float D = uSize.y;
  float a = uShapeAmt;
  float u = 2.0 * p.x / W;
  float v = 2.0 * p.y / D;
  int s = int(uShape + 0.5);
  if (s == 1) {
    float bend = a * 2.0944;
    if (bend < 1e-4) return vec3(p.x, 0.0, -p.y);
    float R = W / bend;
    float lift = R * (1.0 - cos(W * 0.5 / R));
    return vec3(R * sin(p.x / R), R * (1.0 - cos(p.x / R)) - lift * 0.5, -p.y);
  }
  if (s == 2) return vec3(p.x, 0.9 * a * sin(3.14159265 * 3.0 * p.x / W), -p.y);
  if (s == 3) return vec3(p.x, 1.6 * a * (u * u - v * v), -p.y);
  if (s == 4) return vec3(p.x, 0.9 * a * (u * u + v * v - 0.6666667), -p.y);
  if (s == 5) return vec3(p.x, 2.2 * a * (exp(-2.2 * (u * u + v * v)) - 0.3), -p.y);
  if (s == 6) {
    float r = length(p);
    return vec3(p.x, 0.6 * a * cos(r * 1.7) * exp(-r * 0.07), -p.y);
  }
  if (s == 7) {
    float r = length(p) / 1.3;
    return vec3(p.x, a * (0.55 - 3.0 / (1.0 + r * r)), -p.y);
  }
  if (s == 8) {
    float t = a * u * 1.5707963;
    return vec3(p.x, p.y * sin(t), -p.y * cos(t));
  }
  if (s == 9) return vec3(p.x, 0.7 * a * sin(6.2831853 * p.x / 4.0) * sin(6.2831853 * p.y / 4.0), -p.y);
  if (s == 10) {
    float f = min(0.97, 0.3 + 0.67 * a);
    float R = D / (6.2831853 * f);
    float phi = p.y / D * 6.2831853 * f;
    return vec3(p.x, -R * cos(phi), -R * sin(phi));
  }
  if (s == 11) {
    float lon = (p.x / W + 0.5) * 6.2831853;
    float lat = p.y / D * 3.14159265;
    float w = 1.0 + a * (0.16 * sin(3.0 * lon + 1.1) * cos(2.0 * lat) + 0.09 * sin(5.0 * lat + 2.0 * lon));
    float r = 3.3 * w;
    return vec3(r * cos(lat) * cos(lon), r * sin(lat), -r * cos(lat) * sin(lon));
  }
  if (s == 12) {
    float r = 1.2 + 4.0 * a + (p.x / W + 0.5) * 1.5;
    float th = 1.5707963 + (p.y / D + 0.5) * 6.2831853 * 0.985;
    return vec3(r * cos(th), 0.0, -r * sin(th));
  }
  return vec3(p.x, 0.0, -p.y);
}
`;
