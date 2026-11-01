/**
 * Where the sheets sit. An arrangement is a pure function of (layer, layer count, spacing) giving
 * each sheet a pose; each layer's own Move offsets (x / y / z, turn / tilt / roll) are added on top.
 * Rotations are [tilt about X, turn about Y, roll about Z] in radians, applied Y·X·Z (Euler 'YXZ').
 */
export const SHEET_WIDTH = 12;
export const SHEET_DEPTH = 8;
/** Height of the lowest sheet in the stack. */
export const BASE_Y = 2.3;

export type ArrangementId = 'stack' | 'side' | 'stairs' | 'spiral' | 'fan' | 'cascade' | 'ring' | 'petals' | 'tiles' | 'halo';

export const ARRANGEMENTS: { id: ArrangementId; name: string; hint: string }[] = [
  { id: 'stack', name: 'Stack', hint: 'Aligned, one above the other' },
  { id: 'side', name: 'Side by side', hint: 'Two columns, pairs at each level' },
  { id: 'stairs', name: 'Stairs', hint: 'Each sheet a step up and along' },
  { id: 'spiral', name: 'Spiral', hint: 'A stack that turns as it rises' },
  { id: 'fan', name: 'Fan', hint: 'Spread like a hand of cards' },
  { id: 'cascade', name: 'Cascade', hint: 'Tilted panels stepping back and up' },
  { id: 'ring', name: 'Ring', hint: 'Standing upright in a circle, facing in' },
  { id: 'petals', name: 'Petals', hint: 'Flat round the centre, pointing out' },
  { id: 'tiles', name: 'Tiles', hint: 'Laid out flat in a grid' },
  { id: 'halo', name: 'Halo', hint: 'Standing on one centre, facing you: with Halo shapes, rings of sound round your artwork' },
];

export type Vec3 = [number, number, number];
export interface Pose {
  position: Vec3;
  /** [tilt, turn, roll], radians. */
  rotation: Vec3;
  /** Half the sheet's footprint along its own x and z, when its shape reaches past the flat sheet. */
  extent?: [number, number];
}

/** Where a Halo stands: on one centre, upright, facing the default camera. */
export const HALO_CENTER: Vec3 = [0, 2.3 + 9.4, 0];

/** The Halo shape amount for sheet i of n, so the rings nest outward from the artwork without touching. */
export const haloAmount = (i: number, n: number) => 0.25 + Math.min(0.4, 1.25 / Math.max(1, n - 1)) * i;

const W = SHEET_WIDTH;
const D = SHEET_DEPTH;
/** The default camera's azimuth, so ring-like layouts open toward it. */
const VIEW = 0.69;

export function arrange(id: ArrangementId, i: number, n: number, spacing: number): Pose {
  const k = n - 1 - i; // 0 = bottom; layer 01 sits on top / at the front of the order
  const c = (n - 1) / 2;
  switch (id) {
    case 'side': {
      const cols = n > 1 ? 2 : 1;
      const rows = Math.ceil(n / cols);
      const row = Math.floor(i / cols);
      const alone = n % 2 === 1 && row === rows - 1;
      const x = alone ? 0 : ((i % cols) - (cols - 1) / 2) * (W + 1.4);
      return { position: [x, BASE_Y + (rows - 1 - row) * spacing * 1.5, 0], rotation: [0, 0, 0] };
    }
    case 'stairs': {
      const step = Math.min(4.5, 26 / Math.max(1, n - 1));
      return { position: [(k - c) * step, BASE_Y + k * spacing * 1.1, -(k - c) * 1.2], rotation: [0, 0, 0] };
    }
    case 'spiral':
      return { position: [0, BASE_Y + k * spacing, 0], rotation: [0, (k * Math.PI * 0.75) / Math.max(1, n - 1), 0] };
    case 'fan': {
      // Cards pivoting on a point in front of the stack, fanned left to right.
      const spread = Math.min(2.6, 0.5 * (n - 1));
      const a = n > 1 ? (k / (n - 1) - 0.5) * spread : 0;
      const reach = 7.5;
      return {
        position: [-Math.sin(a) * reach, BASE_Y + k * 0.35, 5.5 - Math.cos(a) * reach],
        rotation: [0, a, 0],
      };
    }
    case 'cascade':
      return { position: [0, BASE_Y + k * spacing * 1.25, -(k - c) * 3], rotation: [0.32, 0, 0] };
    case 'ring': {
      const R = Math.max(7.5, (n * (W + 1.5)) / (2 * Math.PI));
      const t = Math.PI + VIEW + (i * 2 * Math.PI) / n;
      return { position: [R * Math.sin(t), BASE_Y + D / 2 + 0.2, R * Math.cos(t)], rotation: [Math.PI / 2, t + Math.PI, 0] };
    }
    case 'petals': {
      const r = W / 2 + Math.max(0.8, ((n * D) / (2 * Math.PI)) * 0.75);
      const t = VIEW + (i * 2 * Math.PI) / n;
      return { position: [r * Math.sin(t), BASE_Y + 0.9 + (i % 2) * 0.9, r * Math.cos(t)], rotation: [0, t - Math.PI / 2, 0] };
    }
    case 'tiles': {
      const cols = n <= 2 ? n : n <= 4 ? 2 : n <= 6 ? 3 : 4;
      const rows = Math.ceil(n / cols);
      const col = i % cols;
      const row = Math.floor(i / cols);
      return {
        position: [(col - (cols - 1) / 2) * (W + 0.6), BASE_Y + 0.5, (row - (rows - 1) / 2) * (D + 0.6)],
        rotation: [0, 0, 0],
      };
    }
    case 'halo':
      // Every sheet on the same centre, upright and facing the camera; Halo shapes of different
      // sizes nest into rings there (a hair apart in depth, so they never fight).
      return { position: [HALO_CENTER[0] - Math.sin(VIEW) * k * 0.02, HALO_CENTER[1], HALO_CENTER[2] - Math.cos(VIEW) * k * 0.02], rotation: [Math.PI / 2, VIEW, 0], extent: [9, 9] };
    default:
      return { position: [0, BASE_Y + k * spacing, 0], rotation: [0, 0, 0] };
  }
}

/** Rotates a local point by [tilt, turn, roll] applied Y·X·Z (three.js Euler order 'YXZ'). */
export function rotate([x, y, z]: Vec3, [rx, ry, rz]: Vec3): Vec3 {
  // Roll about Z.
  let px = x * Math.cos(rz) - y * Math.sin(rz);
  let py = x * Math.sin(rz) + y * Math.cos(rz);
  let pz = z;
  // Tilt about X.
  const ty = py * Math.cos(rx) - pz * Math.sin(rx);
  const tz = py * Math.sin(rx) + pz * Math.cos(rx);
  py = ty;
  pz = tz;
  // Turn about Y.
  const qx = px * Math.cos(ry) + pz * Math.sin(ry);
  const qz = -px * Math.sin(ry) + pz * Math.cos(ry);
  px = qx;
  pz = qz;
  return [px, py, pz];
}

export interface Fit {
  center: Vec3;
  /** Size of the box around every sheet (with room for relief). */
  size: Vec3;
  /** Half the box's diagonal. */
  radius: number;
}

/** The box around a set of poses: each sheet's corners, give or take its relief. */
export function fitPoses(poses: Pose[]): Fit {
  const lo: Vec3 = [Infinity, Infinity, Infinity];
  const hi: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const pose of poses) {
    const [ex, ez] = pose.extent ?? [W / 2, D / 2];
    for (const x of [-ex, ex]) {
      for (const y of [-1.5, 1.5]) {
        for (const z of [-ez, ez]) {
          const p = rotate([x, y, z], pose.rotation);
          for (let a = 0; a < 3; a++) {
            const v = p[a] + pose.position[a];
            lo[a] = Math.min(lo[a], v);
            hi[a] = Math.max(hi[a], v);
          }
        }
      }
    }
  }
  if (!poses.length) return { center: [0, BASE_Y, 0], size: [W, 3, D], radius: 8 };
  const size: Vec3 = [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]];
  return {
    center: [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2],
    size,
    radius: Math.hypot(...size) / 2,
  };
}

export const fitArrangement = (id: ArrangementId, n: number, spacing: number): Fit =>
  fitPoses(Array.from({ length: n }, (_, i) => arrange(id, i, n, spacing)));

/** The framing everything was designed around: four stacked sheets at the default spacing. */
export const REFERENCE_FIT = fitArrangement('stack', 4, 1.5);

export type LayoutFit = Fit & {
  /** Size relative to the reference stack (scenery and the cinematic tour scale by it). */
  scale: number;
  /** How much further back the default camera sits than for the reference stack. */
  viewScale: number;
};

const fits = new Map<string, LayoutFit>();

/**
 * Fit of the current layout plus `scale`: how much bigger it is than the reference stack. Camera
 * framing, the cinematic tour and the scenery all scale by it about the layout's centre. Cached,
 * so it is cheap to call every frame.
 */
export function layoutFit(id: ArrangementId, n: number, spacing: number): LayoutFit {
  const key = `${id}|${n}|${spacing.toFixed(3)}`;
  let fit = fits.get(key);
  if (!fit) {
    const f = fitArrangement(id, n, spacing);
    const view = defaultViewFor(f);
    const distance = Math.hypot(view.position[0] - view.target[0], view.position[1] - view.target[1], view.position[2] - view.target[2]);
    fit = { ...f, scale: f.radius / REFERENCE_FIT.radius, viewScale: distance / REF_DISTANCE };
    if (fits.size > 200) fits.clear();
    fits.set(key, fit);
  }
  return fit;
}

/** Fog density for the scene: thinner when the camera has to sit further back for a big layout. */
export const fogDensityFor = (fog: number, haze: number, fit: LayoutFit) => ((0.004 + fog * 0.03) * haze) / Math.max(1, fit.viewScale);

/** Maps a point designed around the reference stack onto a layout (about its centre, by `k`). */
export function fromReference(p: Vec3, fit: Fit, k: number): Vec3 {
  const c = REFERENCE_FIT.center;
  return [fit.center[0] + (p[0] - c[0]) * k, fit.center[1] + (p[1] - c[1]) * k, fit.center[2] + (p[2] - c[2]) * k];
}

/** The original default camera, framing the reference stack. */
export const REFERENCE_VIEW = { position: [13.8, 10.8, 16.8] as Vec3, target: [0, 4.7, 0] as Vec3 };

const norm = (v: Vec3): Vec3 => {
  const l = Math.hypot(...v) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Vertical field of view for a frame: 32°, widened for narrow and portrait frames. */
export const lensFov = (aspect: number) => (aspect < 1.4 ? Math.min(70, 32 * Math.pow(1.4 / aspect, 0.8)) : 32);

/** Distance that fits a box (centre, size) seen from direction `dir` into a frame of `aspect` (width / height). */
function fitDistance(size: Vec3, dir: Vec3, aspect = 16 / 9): number {
  const right = norm([dir[2], 0, -dir[0]]);
  const up = norm([dir[1] * right[2] - dir[2] * right[1], dir[2] * right[0] - dir[0] * right[2], dir[0] * right[1] - dir[1] * right[0]]);
  let ex = 0;
  let ey = 0;
  let ez = 0;
  for (const sx of [-0.5, 0.5]) {
    for (const sy of [-0.5, 0.5]) {
      for (const sz of [-0.5, 0.5]) {
        const c: Vec3 = [size[0] * sx, size[1] * sy, size[2] * sz];
        ex = Math.max(ex, Math.abs(dot(c, right)));
        ey = Math.max(ey, Math.abs(dot(c, up)));
        ez = Math.max(ez, dot(c, dir));
      }
    }
  }
  const tanV = Math.tan((lensFov(aspect) * Math.PI) / 360);
  return Math.max(ex / (tanV * aspect), ey / tanV) + ez;
}

const REF_DIR = norm([
  REFERENCE_VIEW.position[0] - REFERENCE_VIEW.target[0],
  REFERENCE_VIEW.position[1] - REFERENCE_VIEW.target[1],
  REFERENCE_VIEW.position[2] - REFERENCE_VIEW.target[2],
]);
const REF_DISTANCE = Math.hypot(
  REFERENCE_VIEW.position[0] - REFERENCE_VIEW.target[0],
  REFERENCE_VIEW.position[1] - REFERENCE_VIEW.target[1],
  REFERENCE_VIEW.position[2] - REFERENCE_VIEW.target[2],
);
/** Calibrates the fit so the reference stack gets exactly the original view. */
const FIT_SCALE = REF_DISTANCE / fitDistance(REFERENCE_FIT.size, REF_DIR);

/**
 * The default view for a layout: the original three-quarter angle, looking down more steeply on flat,
 * spread-out layouts, at the distance that fits the whole layout in a frame of `aspect` (a 9:16 video
 * sits further back than 16:9, with a wider lens).
 */
export function defaultViewFor(fit: Fit, aspect = 16 / 9): { position: Vec3; target: Vec3 } {
  const flat = fit.size[1] / Math.max(fit.size[0], fit.size[2], 1e-3);
  const t = Math.min(1, Math.max(0, (0.45 - flat) / 0.35));
  const steep = norm([0.42, 0.72, 0.55]);
  const dir = norm([REF_DIR[0] + (steep[0] - REF_DIR[0]) * t, REF_DIR[1] + (steep[1] - REF_DIR[1]) * t, REF_DIR[2] + (steep[2] - REF_DIR[2]) * t]);
  // Portrait frames get a little more room round the sides, for the layer labels.
  const distance = Math.max(14, fitDistance(fit.size, dir, aspect) * FIT_SCALE * (aspect < 1 ? 1.08 : 1));
  const lift = REFERENCE_VIEW.target[1] - REFERENCE_FIT.center[1];
  const target: Vec3 = [fit.center[0], fit.center[1] + lift, fit.center[2]];
  return { position: [target[0] + dir[0] * distance, target[1] + dir[1] * distance, target[2] + dir[2] * distance], target };
}
