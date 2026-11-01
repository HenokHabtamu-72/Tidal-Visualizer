import { useMemo } from 'react';
import type { ArrangementId, Vec3 } from '../../lib/visualization/arrangements';
import { SHEET_DEPTH, SHEET_WIDTH, arrange, rotate } from '../../lib/visualization/arrangements';
import { carrier } from '../../lib/visualization/shapes';

/** A fixed three-quarter view from above, like the default camera, as an orthographic projection. */
const VIEW = (() => {
  const d = [0.62, 0.48, 0.62];
  const len = Math.hypot(...d);
  const dir = d.map((v) => v / len);
  const right = [dir[2], 0, -dir[0]].map((v) => v / Math.hypot(dir[2], dir[0]));
  const up = [dir[1] * right[2] - dir[2] * right[1], dir[2] * right[0] - dir[0] * right[2], dir[0] * right[1] - dir[1] * right[0]];
  return { right, up };
})();

const project = (p: Vec3): [number, number] => [
  p[0] * VIEW.right[0] + p[1] * VIEW.right[1] + p[2] * VIEW.right[2],
  -(p[0] * VIEW.up[0] + p[1] * VIEW.up[1] + p[2] * VIEW.up[2]),
];

/** Fits projected polylines into a viewBox with a little margin. */
function toSvg(lines: [number, number][][]) {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const line of lines) {
    for (const [x, y] of line) {
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    }
  }
  const pad = Math.max(x1 - x0, y1 - y0) * 0.08;
  const paths = lines.map((l) => l.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(2)} ${y.toFixed(2)}`).join(''));
  return { viewBox: `${(x0 - pad).toFixed(2)} ${(y0 - pad).toFixed(2)} ${(x1 - x0 + 2 * pad).toFixed(2)} ${(y1 - y0 + 2 * pad).toFixed(2)}`, paths };
}

/** A wireframe of a sheet shape, drawn from the same carrier maths as the 3D sheet. */
export function ShapeIcon({ shape }: { shape: number }) {
  const svg = useMemo(() => {
    const W = SHEET_WIDTH;
    const D = SHEET_DEPTH;
    const lines: [number, number][][] = [];
    for (let j = 0; j <= 6; j++) {
      const y = -D / 2 + (D * j) / 6;
      lines.push(Array.from({ length: 25 }, (_, i) => project(carrier(shape, 1, -W / 2 + (W * i) / 24, y, W, D))));
    }
    for (let i = 0; i <= 8; i++) {
      const x = -W / 2 + (W * i) / 8;
      lines.push(Array.from({ length: 17 }, (_, j) => project(carrier(shape, 1, x, -D / 2 + (D * j) / 16, W, D))));
    }
    return toSvg(lines);
  }, [shape]);
  return (
    <svg className="thumb" viewBox={svg.viewBox} aria-hidden preserveAspectRatio="xMidYMid meet">
      {svg.paths.map((d, i) => (
        <path key={i} d={d} vectorEffect="non-scaling-stroke" />
      ))}
    </svg>
  );
}

/** The sheets of an arrangement as outlines, seen from the same three-quarter view. */
export function ArrangementIcon({ id, count }: { id: ArrangementId; count: number }) {
  const svg = useMemo(() => {
    const W = SHEET_WIDTH / 2;
    const D = SHEET_DEPTH / 2;
    const outlines: [number, number][][] = [];
    for (let i = count - 1; i >= 0; i--) {
      const pose = arrange(id, i, count, 1.5);
      const corner = (x: number, z: number) => {
        const p = rotate([x, 0, z], pose.rotation);
        return project([p[0] + pose.position[0], p[1] + pose.position[1], p[2] + pose.position[2]]);
      };
      if (id === 'halo') {
        // Concentric rings, as Halo-shaped sheets make them.
        const r = 1.6 + (2.3 * (count - 1 - i)) / Math.max(1, count - 1) + 1.2;
        outlines.push(Array.from({ length: 33 }, (_, k) => corner(r * Math.cos((k / 32) * Math.PI * 2), r * Math.sin((k / 32) * Math.PI * 2))));
        continue;
      }
      outlines.push([corner(-W, -D), corner(W, -D), corner(W, D), corner(-W, D), corner(-W, -D)]);
    }
    return toSvg(outlines);
  }, [id, count]);
  return (
    <svg className="thumb" viewBox={svg.viewBox} aria-hidden preserveAspectRatio="xMidYMid meet">
      {svg.paths.map((d, i) => (
        <path key={i} d={`${d}Z`} className="sheet" vectorEffect="non-scaling-stroke" />
      ))}
    </svg>
  );
}
