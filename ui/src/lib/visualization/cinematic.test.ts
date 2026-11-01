import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { REFERENCE_VIEW, defaultViewFor, layoutFit } from './arrangements';
import { SHOTS, cameraShot, cinematicShot, orbitSeconds, shotSeconds } from './cinematic';

const at = (t: number, bpm = 120) => {
  const p = new THREE.Vector3();
  const q = new THREE.Vector3();
  cinematicShot(t, bpm, p, q);
  return { p, q };
};

describe('cinematic camera', () => {
  it('starts on the hero shot and hits each keyframe on a bar line', () => {
    expect(at(0).p.distanceTo(new THREE.Vector3(...SHOTS[0].slice(0, 3)))).toBeLessThan(1e-6);
    const seg = shotSeconds(120);
    expect(seg % 2).toBeCloseTo(0); // 2 s bars at 120 bpm
    expect(at(seg * 3).p.distanceTo(new THREE.Vector3(...SHOTS[3].slice(0, 3)))).toBeLessThan(1e-6);
  });

  it('moves smoothly and loops back to the start', () => {
    for (let t = 0; t < 120; t += 0.25) expect(at(t).p.distanceTo(at(t + 1 / 60).p)).toBeLessThan(0.25);
    expect(at(shotSeconds(84) * SHOTS.length, 84).p.distanceTo(at(0, 84).p)).toBeLessThan(1e-6);
  });

  it('is a pure function of song time (renders match playback)', () => {
    expect(at(37.25).p.toArray()).toEqual(at(37.25).p.toArray());
  });
});

describe('camera moves', () => {
  const fit = layoutFit('stack', 4, 1.5);
  const shot = (move: 'tour' | 'orbit' | 'zoom', t: number, aspect = 16 / 9) => {
    const p = new THREE.Vector3();
    const q = new THREE.Vector3();
    cameraShot(move, fit, aspect, t, 120, 120, p, q);
    return { p, q };
  };

  it('orbit starts on the default view, keeps its distance and comes round in whole bars', () => {
    const start = shot('orbit', 0);
    expect(start.p.distanceTo(new THREE.Vector3(...REFERENCE_VIEW.position))).toBeLessThan(1e-6);
    const d0 = start.p.distanceTo(start.q);
    for (let t = 0; t < 60; t += 3.7) expect(shot('orbit', t).p.distanceTo(shot('orbit', t).q)).toBeCloseTo(d0, 6);
    expect(orbitSeconds(120) % 2).toBeCloseTo(0);
    expect(shot('orbit', orbitSeconds(120)).p.distanceTo(start.p)).toBeLessThan(1e-6);
    expect(shot('orbit', orbitSeconds(120) / 2).p.distanceTo(start.p)).toBeGreaterThan(30);
  });

  it('zoom out starts close and ends on the full view, without jumps', () => {
    const near = shot('zoom', 0);
    const far = shot('zoom', 60);
    expect(near.p.distanceTo(near.q)).toBeLessThan(far.p.distanceTo(far.q) * 0.6);
    expect(far.p.distanceTo(far.q)).toBeCloseTo(new THREE.Vector3(...REFERENCE_VIEW.position).distanceTo(new THREE.Vector3(...REFERENCE_VIEW.target)), 6);
    for (let t = 0; t < 120; t += 0.25) expect(shot('zoom', t).p.distanceTo(shot('zoom', t + 1 / 30).p)).toBeLessThan(0.2);
  });

  it('every move frames a 9:16 video from further back than 16:9 when the layout is wide', () => {
    const wide = layoutFit('side', 8, 1.5);
    const span = (v: { position: number[]; target: number[] }) => Math.hypot(...v.position.map((x, i) => x - v.target[i]));
    expect(span(defaultViewFor(wide, 9 / 16))).toBeGreaterThan(span(defaultViewFor(wide, 16 / 9)));
    expect(span(defaultViewFor(fit))).toBeCloseTo(span(REFERENCE_VIEW), 6);
    for (const move of ['tour', 'orbit', 'zoom'] as const) {
      const p = shot(move, 7, 9 / 16);
      expect(p.p.distanceTo(p.q), move).toBeGreaterThan(7);
    }
  });
});
