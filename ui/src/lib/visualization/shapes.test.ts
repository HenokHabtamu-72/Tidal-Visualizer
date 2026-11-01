import { describe, expect, it } from 'vitest';
import { SHAPES, carrier, carrierNormal, shapeIndex } from './shapes';

const W = 12;
const D = 8;

describe('sheet shapes', () => {
  it('has at least 8 shapes, and Flat is the plain sheet', () => {
    expect(SHAPES.length).toBeGreaterThanOrEqual(8);
    expect(new Set(SHAPES.map((s) => s.id)).size).toBe(SHAPES.length);
    expect(carrier(shapeIndex('flat'), 1, 3, 2, W, D)).toEqual([3, 0, -2]);
    carrierNormal(shapeIndex('flat'), 1, 3, 2, W, D).forEach((v, i) => expect(v).toBeCloseTo([0, 1, 0][i], 9));
  });

  it('every shape is continuous, with finite unit normals that start out pointing up-ish', () => {
    SHAPES.forEach((_, s) => {
      for (let i = 0; i <= 24; i++) {
        for (let j = 0; j <= 16; j++) {
          const x = -W / 2 + (W * i) / 24;
          const y = -D / 2 + (D * j) / 16;
          const p = carrier(s, 1, x, y, W, D);
          const q = carrier(s, 1, x + 0.05, y, W, D);
          expect(Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]), `${SHAPES[s].id} jump`).toBeLessThan(0.2);
          const n = carrierNormal(s, 1, x, y, W, D);
          expect(Math.hypot(...n), `${SHAPES[s].id} normal`).toBeCloseTo(1, 5);
        }
      }
      // At amount 0 every open shape relaxes back to the flat sheet.
      if (!SHAPES[s].closed) expect(carrier(s, 0, 2, 1, W, D)).toEqual([2, expect.closeTo(0, 6), -1]);
    });
  });

  it('the blob closes on itself and its normals point outward', () => {
    const blob = shapeIndex('blob');
    const a = carrier(blob, 1, -W / 2, 1, W, D);
    const b = carrier(blob, 1, W / 2, 1, W, D);
    expect(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])).toBeLessThan(1e-6);
    const p = carrier(blob, 0, 1, 0.5, W, D);
    const n = carrierNormal(blob, 0, 1, 0.5, W, D);
    expect(p[0] * n[0] + p[1] * n[1] + p[2] * n[2]).toBeGreaterThan(0);
  });
});
