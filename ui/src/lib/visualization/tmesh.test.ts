import { describe, expect, it } from 'vitest';
import { parseTMesh } from './tmesh';

/** Writes a .tmesh the way scripts/blend_to_tmesh.py does. */
function encode(positions: number[][], colors: number[][], indices: number[]): ArrayBuffer {
  const min = [0, 1, 2].map((a) => Math.min(...positions.map((p) => p[a])));
  const max = [0, 1, 2].map((a) => Math.max(...positions.map((p) => p[a])));
  const pad = (n: number) => (n + 3) & ~3;
  const posBytes = pad(positions.length * 6);
  const colBytes = pad(positions.length * 3);
  const idxBytes = pad(indices.length * 2);
  const buf = new ArrayBuffer(40 + posBytes + colBytes + idxBytes);
  const v = new DataView(buf);
  'TMSH'.split('').forEach((c, i) => v.setUint8(i, c.charCodeAt(0)));
  v.setUint32(4, 1, true);
  v.setUint32(8, positions.length, true);
  v.setUint32(12, indices.length, true);
  [...min, ...max].forEach((x, i) => v.setFloat32(16 + i * 4, x, true));
  positions.forEach((p, i) =>
    p.forEach((x, a) => v.setInt16(40 + (i * 3 + a) * 2, Math.round(((x - min[a]) / (max[a] - min[a] || 1)) * 65535) - 32768, true)),
  );
  colors.forEach((c, i) => c.forEach((x, a) => v.setUint8(40 + posBytes + i * 3 + a, x)));
  indices.forEach((x, i) => v.setUint16(40 + posBytes + colBytes + i * 2, x, true));
  return buf;
}

describe('parseTMesh', () => {
  it('round-trips positions (within quantisation), colours and indices', () => {
    const positions = [
      [-1, 0, -1],
      [1, 0.25, -1],
      [0, 0.5, 1],
    ];
    const colors = [
      [255, 67, 0],
      [10, 200, 30],
      [0, 0, 255],
    ];
    const mesh = parseTMesh(encode(positions, colors, [0, 1, 2]));
    positions.flat().forEach((x, i) => expect(mesh.positions[i]).toBeCloseTo(x, 4));
    expect([...mesh.colors]).toEqual(colors.flat());
    expect([...mesh.index]).toEqual([0, 1, 2]);
    expect(mesh.index).toBeInstanceOf(Uint16Array);
    expect(mesh.max[1]).toBeCloseTo(0.5);
  });

  it('rejects other files', () => {
    expect(() => parseTMesh(new ArrayBuffer(64))).toThrow();
  });
});
