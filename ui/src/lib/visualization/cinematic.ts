import * as THREE from 'three';
import { defaultViewFor, fromReference, rotate } from './arrangements';
import type { LayoutFit, Pose, Vec3 } from './arrangements';

/**
 * The cinematic camera: a looping tour of keyframed shots around the stack and the scenery, as
 * [camera x, y, z, look-at x, y, z]. Moves pass through every keyframe at a steady pace (centripetal
 * Catmull-Rom), and each keyframe falls on a bar line, so the moves breathe with the music.
 */
export const SHOTS: [number, number, number, number, number, number][] = [
  [13.8, 10.8, 16.8, 0, 4.7, 0], // hero three-quarter (the default view)
  [18, 3.2, 8, 0, 4.4, -1], // low across the floor and its reflections
  [4, 12.5, -18, -1, 4.6, 0], // round the back, between the floating pieces
  [-2.5, 21, -6, 0, 3.6, 0.5], // high crane looking down the stack
  [-12, 6, -16, 0, 5, 0], // the far side, low
  [-8.5, 9.2, 8, 3, 6.2, -2], // gliding over the top sheet, past the tree island
  [-4, 15, 24, 0, 5, 0], // wide pull-back reveal
  [7, 4.2, 14, 0, 5.4, 0], // low push-in
];

const positions = new THREE.CatmullRomCurve3(SHOTS.map((s) => new THREE.Vector3(s[0], s[1], s[2])), true, 'centripetal');
const targets = new THREE.CatmullRomCurve3(SHOTS.map((s) => new THREE.Vector3(s[3], s[4], s[5])), true, 'centripetal');

/** Seconds between keyframes: whole bars (4/4), close to 7 s. */
export function shotSeconds(bpm: number): number {
  const bar = 240 / Math.min(300, Math.max(30, bpm));
  return bar * Math.max(1, Math.round(7 / bar));
}

/** Camera position and look-at target at song time t. */
export function cinematicShot(t: number, bpm: number, position: THREE.Vector3, target: THREE.Vector3): void {
  const loop = shotSeconds(bpm) * SHOTS.length;
  const u = (((t / loop) % 1) + 1) % 1;
  positions.getPoint(u, position);
  targets.getPoint(u, target);
}

/** The camera moves for renders, recordings and live playback ('current' keeps your own view). */
export type CameraMove = 'tour' | 'orbit' | 'zoom' | 'glide' | 'current';

export const CAMERA_MOVES: { id: CameraMove; label: string; hint: string }[] = [
  { id: 'tour', label: 'Tour', hint: 'Cinematic tour: keyframed shots round the sheets and the scenery, moving on the bar lines' },
  { id: 'orbit', label: 'Orbit', hint: 'Circles the sheets at a steady pace' },
  { id: 'zoom', label: 'Zoom out', hint: 'Starts close in on the sheets and pulls back to the whole scene' },
  { id: 'glide', label: 'Glide', hint: 'Skims low over the top sheet at the playhead, looking back along the music as it flows away' },
  { id: 'current', label: 'Your view', hint: 'Keeps your camera, with drift and auto orbit' },
];

type View = { position: [number, number, number]; target: [number, number, number] };

/** Seconds per orbit: whole bars, close to 48 s. */
export function orbitSeconds(bpm: number): number {
  const bar = 240 / Math.min(300, Math.max(30, bpm));
  return bar * Math.max(1, Math.round(48 / bar));
}

/** Orbit: the default view swung round its target at a steady pace, starting where it stands. */
export function orbitShot(t: number, bpm: number, view: View, position: THREE.Vector3, target: THREE.Vector3): void {
  const a = (t / orbitSeconds(bpm)) * Math.PI * 2;
  const [tx, ty, tz] = view.target;
  const [dx, dz] = [view.position[0] - tx, view.position[2] - tz];
  position.set(tx + dx * Math.cos(a) + dz * Math.sin(a), view.position[1], tz - dx * Math.sin(a) + dz * Math.cos(a));
  target.set(tx, ty, tz);
}

/**
 * Zoom out: starts close in, looking down on `focus` (`near` × the default distance), then pulls back to the
 * default view over the first half of the song (at least 8 s), easing in and out, turning a little all
 * the while.
 */
export function zoomShot(t: number, duration: number, view: View, focus: [number, number, number], near: number, position: THREE.Vector3, target: THREE.Vector3): void {
  const p = Math.min(1, Math.max(0, t / Math.max(8, duration * 0.5)));
  const e = p < 0.5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2;
  const turn = -0.45 + 0.75 * Math.min(1, Math.max(0, t / Math.max(8, duration)));
  const [tx, ty, tz] = view.target;
  target.set(focus[0] + (tx - focus[0]) * e, focus[1] + (ty - focus[1]) * e, focus[2] + (tz - focus[2]) * e);
  const [ox, oy, oz] = [view.position[0] - tx, view.position[1] - ty, view.position[2] - tz];
  const k = near + (1 - near) * e;
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  // Close in it looks down onto the terrain, then settles to the default angle as it pulls back.
  position.set(target.x + (ox * c + oz * s) * k, target.y + oy * k * (1.5 - 0.5 * e), target.z + (-ox * s + oz * c) * k);
}

const span = (v: View) => Math.hypot(v.position[0] - v.target[0], v.position[1] - v.target[1], v.position[2] - v.target[2]);

/**
 * Glide: low over the top sheet, just ahead of the playhead, looking back along the time axis at the
 * terrain flowing away, with a slow sway. `playheadX` is the playhead's position along the sheet
 * (−W/2…W/2) and `pose` the sheet's arrangement pose.
 */
export function glideShot(pose: Pose, playheadX: number, t: number, position: THREE.Vector3, target: THREE.Vector3): void {
  const sway = Math.sin(t * 0.31) * 1.1;
  const lift = 1.9 + 0.35 * Math.sin(t * 0.47 + 1);
  const eye: Vec3 = [playheadX + 2.4, lift, 1.2 + sway];
  const look: Vec3 = [playheadX - 6.5, 0.2, -0.6 + sway * 0.4];
  const toWorld = (p: Vec3) => {
    const r = rotate(p, pose.rotation);
    return new THREE.Vector3(r[0] + pose.position[0], r[1] + pose.position[1], r[2] + pose.position[2]);
  };
  position.copy(toWorld(eye));
  target.copy(toWorld(look));
}

/** Where a camera move puts the camera at song time t, for a layout and a frame shape (width / height). */
export function cameraShot(
  move: Exclude<CameraMove, 'current' | 'glide'>,
  layout: LayoutFit,
  aspect: number,
  t: number,
  duration: number,
  bpm: number,
  position: THREE.Vector3,
  target: THREE.Vector3,
): void {
  const view = defaultViewFor(layout, aspect);
  if (move === 'orbit') return orbitShot(t, bpm, view, position, target);
  if (move === 'zoom') {
    const near = Math.min(0.8, Math.max(0.3, (layout.radius * 1.25) / span(view)));
    return zoomShot(t, duration, view, [layout.center[0], layout.center[1] + layout.size[1] * 0.25, layout.center[2]], near, position, target);
  }
  // The tour was shot round the reference stack in 16:9: scale it onto the layout, then the frame.
  cinematicShot(t, bpm, position, target);
  const k = Math.max(0.85, layout.scale);
  position.fromArray(fromReference(position.toArray(), layout, k));
  target.fromArray(fromReference(target.toArray(), layout, k));
  position.sub(target).multiplyScalar(span(view) / span(defaultViewFor(layout))).add(target);
}
