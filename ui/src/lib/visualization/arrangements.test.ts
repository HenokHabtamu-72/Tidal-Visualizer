import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { ARRANGEMENTS, BASE_Y, REFERENCE_FIT, REFERENCE_VIEW, arrange, defaultViewFor, fitArrangement, rotate } from './arrangements';

describe('arrangements', () => {
  it('Stack reproduces the classic layout (layer 01 on top)', () => {
    expect(arrange('stack', 0, 4, 1.5).position).toEqual([0, BASE_Y + 4.5, 0]);
    expect(arrange('stack', 3, 4, 1.5).position).toEqual([0, BASE_Y, 0]);
    expect(REFERENCE_FIT.radius).toBeGreaterThan(7);
  });

  it('gives every layer a finite, distinct pose for 1–8 layers', () => {
    for (const { id } of ARRANGEMENTS) {
      for (let n = 1; n <= 8; n++) {
        const poses = Array.from({ length: n }, (_, i) => arrange(id, i, n, 1.5));
        const keys = new Set(poses.map((p) => [...p.position, ...p.rotation].map((v) => v.toFixed(3)).join(',')));
        expect(keys.size, `${id} ×${n}`).toBe(n);
        poses.forEach((p) => [...p.position, ...p.rotation].forEach((v) => expect(Number.isFinite(v)).toBe(true)));
        const fit = fitArrangement(id, n, 1.5);
        expect(fit.radius).toBeGreaterThan(5);
        expect(fit.radius).toBeLessThan(40);
      }
    }
  });

  it('frames the reference stack with the original camera, and looks down on flat layouts', () => {
    const view = defaultViewFor(REFERENCE_FIT);
    view.position.forEach((v, i) => expect(v).toBeCloseTo(REFERENCE_VIEW.position[i], 6));
    view.target.forEach((v, i) => expect(v).toBeCloseTo(REFERENCE_VIEW.target[i], 6));
    const tiles = defaultViewFor(fitArrangement('tiles', 8, 1.5));
    const elevation = (v: typeof view) => (v.position[1] - v.target[1]) / Math.hypot(v.position[0] - v.target[0], v.position[2] - v.target[2]);
    expect(elevation(tiles)).toBeGreaterThan(elevation(view));
  });

  it('Side by side puts two sheets level with each other', () => {
    const a = arrange('side', 0, 2, 1.5).position;
    const b = arrange('side', 1, 2, 1.5).position;
    expect(a[1]).toBe(b[1]);
    expect(Math.abs(a[0] - b[0])).toBeGreaterThan(12);
  });

  it('rotate matches three.js Euler YXZ', () => {
    const r: [number, number, number] = [0.4, -1.1, 0.25];
    const v = new THREE.Vector3(3, -2, 5).applyEuler(new THREE.Euler(r[0], r[1], r[2], 'YXZ'));
    const p = rotate([3, -2, 5], r);
    expect(p[0]).toBeCloseTo(v.x, 6);
    expect(p[1]).toBeCloseTo(v.y, 6);
    expect(p[2]).toBeCloseTo(v.z, 6);
  });
});
