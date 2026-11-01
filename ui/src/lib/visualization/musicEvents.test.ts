import { describe, expect, it } from 'vitest';
import { BANDS, COLS_PER_SEC, COLUMN_BYTES } from '../bridge/protocol';
import { bestWindow, dropStateAt, energyOf, findDrops } from './musicEvents';

const F = COLS_PER_SEC;

/** A field-like spectrogram: per second, a [overall level, low-end level] pair (0–1). */
function field(sections: [seconds: number, level: number, low: number][]) {
  const cols = sections.reduce((n, [s]) => n + s * F, 0);
  const data = new Uint8Array(cols * COLUMN_BYTES);
  let c = 0;
  for (const [seconds, level, low] of sections) {
    for (let k = 0; k < seconds * F; k++, c++) {
      for (let b = 0; b < BANDS; b++) data[c * COLUMN_BYTES + b * 4] = Math.round(255 * (b < 84 ? low : level));
    }
  }
  return { data, cols };
}

describe('music events', () => {
  it('finds the drop after a breakdown', () => {
    // 16 s groove, 12 s breakdown (no bass), drop at 28 s, 16 s full.
    const e = energyOf(field([[16, 0.35, 0.45], [12, 0.15, 0.02], [16, 0.45, 0.6]]));
    const drops = findDrops(e);
    expect(drops.length).toBe(1);
    expect(Math.abs(drops[0] - 28)).toBeLessThan(0.35);
  });

  it('finds nothing in a steady song', () => {
    expect(findDrops(energyOf(field([[60, 0.4, 0.5]])))).toEqual([]);
  });

  it('keeps drops at least 12 s apart', () => {
    const e = energyOf(
      field([
        [8, 0.1, 0.02],
        [3, 0.5, 0.6],
        [3, 0.1, 0.02],
        [3, 0.5, 0.6],
        [10, 0.5, 0.6],
      ]),
    );
    const drops = findDrops(e);
    for (let i = 1; i < drops.length; i++) expect(drops[i] - drops[i - 1]).toBeGreaterThanOrEqual(12);
  });

  it('picks the most intense stretch, on a bar line', () => {
    const e = energyOf(field([[20, 0.1, 0.1], [20, 0.5, 0.6], [20, 0.2, 0.2]]));
    const start = bestWindow(e, 15, 120); // bars of 2 s
    expect(start).toBeGreaterThanOrEqual(19.9);
    expect(start).toBeLessThanOrEqual(25.1);
    expect(start % 2).toBeCloseTo(0, 5);
  });

  it('eases out after a drop and builds before one', () => {
    expect(dropStateAt([10], 10).hit).toBeCloseTo(1, 5);
    expect(dropStateAt([10], 11.5).hit).toBeLessThan(0.1);
    expect(dropStateAt([10], 9).hit).toBe(0);
    expect(dropStateAt([10], 8).build).toBeCloseTo(0.25, 5);
    expect(dropStateAt([10], 5).build).toBe(0);
    expect(dropStateAt([], 5)).toEqual({ hit: 0, build: 0 });
  });
});
