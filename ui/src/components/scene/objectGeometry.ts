/**
 * Signature objects built in code, one look per vibe. Each build is a single merged geometry with
 * vertex colours (sRGB, as the object shader expects), standing on y = 0 with a footprint about 2
 * wide, like the baked BlendSwap models — so one size and one material path serve both.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Build } from '../../lib/visualization/sceneObjects';

/** Deterministic random numbers in [0, 1). */
function random(seed: number) {
  let a = (Math.floor(Math.abs(seed) * 7919) % 2147483646) + 1;
  return () => (a = (a * 16807) % 2147483647) / 2147483647;
}

const rgb = (hex: string): [number, number, number] => {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

/** A part ready to merge: non-indexed, position + normal + one colour; faceted when `flat`. */
function part(g: THREE.BufferGeometry, color = '#ffffff', flat = false): THREE.BufferGeometry {
  const p = g.index ? g.toNonIndexed() : g;
  for (const name of Object.keys(p.attributes)) if (name !== 'position' && name !== 'normal') p.deleteAttribute(name);
  if (flat) p.computeVertexNormals();
  const [r, gr, b] = rgb(color);
  const colors = new Float32Array(p.attributes.position.count * 3);
  for (let i = 0; i < colors.length; i += 3) colors.set([r, gr, b], i);
  p.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return p;
}

const merge = (parts: THREE.BufferGeometry[]) => mergeGeometries(parts)!;

/** A lumpy rock of radius ~1. */
function rock(seed: number, detail = 2) {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const [x, y, z] = [pos.getX(i), pos.getY(i), pos.getZ(i)];
    const n =
      0.2 * Math.sin(3.1 * x + seed) * Math.sin(2.7 * y + 2 * seed) * Math.sin(3.3 * z + 3 * seed) +
      0.1 * Math.sin(7.3 * x + 1.7 * seed) * Math.sin(6.1 * z - seed) +
      0.05 * Math.sin(13 * y + seed);
    pos.setXYZ(i, x * (1 + n), y * (1 + n), z * (1 + n));
  }
  return g;
}

/** A smooth tube through points. */
const strand = (points: THREE.Vector3[], radius: number, sides = 4) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), points.length * 3, radius, sides);

function jellyfish(seed: number) {
  const rand = random(seed);
  const bell = [[0, 1.6], [0.36, 1.56], [0.64, 1.45], [0.84, 1.27], [0.97, 1.05], [1, 0.86], [0.9, 0.8]].map(([x, y]) => new THREE.Vector2(x, y));
  const parts = [part(new THREE.LatheGeometry(bell, 40)), part(new THREE.TorusGeometry(0.93, 0.03, 6, 64).rotateX(Math.PI / 2).translate(0, 0.81, 0))];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + rand() * 0.2;
    const len = 1.6 + rand() * 1.5;
    const pts = Array.from({ length: 9 }, (_, k) => {
      const f = k / 8;
      const r = 0.88 - 0.25 * f;
      return new THREE.Vector3(Math.cos(a) * r + Math.sin(f * 5 + i) * 0.12 * f, 0.8 - f * len, Math.sin(a) * r + Math.cos(f * 4 + i) * 0.12 * f);
    });
    parts.push(part(strand(pts, 0.016)));
  }
  // Four frilled oral arms down the middle.
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    const pts = Array.from({ length: 9 }, (_, k) => {
      const f = k / 8;
      const r = 0.12 + 0.18 * f;
      return new THREE.Vector3(Math.cos(a) * r + Math.sin(f * 7 + i) * 0.08, 0.95 - f * 1.5, Math.sin(a) * r + Math.cos(f * 6 + i) * 0.08);
    });
    parts.push(part(strand(pts, 0.055, 6)));
  }
  return merge(parts);
}

function planet() {
  const ring = new THREE.RingGeometry(0.72, 1, 120, 3).rotateX(-Math.PI / 2);
  return merge([part(new THREE.SphereGeometry(0.52, 48, 24)), part(ring, '#d9e6ee')]).rotateZ(0.38).rotateX(0.22);
}

function shards(seed: number) {
  const rand = random(seed);
  const parts = [part(rock(seed, 1).scale(0.9, 0.3, 0.9), '#ffffff', true)];
  for (let i = 0; i < 8; i++) {
    const r = 0.1 + rand() * 0.16;
    const h = 0.6 + rand() * 1.6;
    const crystal = merge([
      part(new THREE.CylinderGeometry(r, r * 1.15, h, 6).translate(0, h / 2, 0), '#ffffff', true),
      part(new THREE.ConeGeometry(r, r * 2.4, 6).translate(0, h + r * 1.2, 0), '#ffffff', true),
    ]);
    const a = rand() * Math.PI * 2;
    const d = i === 0 ? 0 : 0.25 + rand() * 0.45;
    crystal.rotateZ(-(0.15 + rand() * 0.5) * Math.min(1, d * 2)).rotateY(-a).translate(Math.cos(a) * d, 0.1, Math.sin(a) * d);
    parts.push(crystal);
  }
  return merge(parts);
}

function crane() {
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const tris: THREE.Vector3[][] = [];
  const b1 = v(-0.38, 0.1, 0);
  const b2 = v(0.38, 0.1, 0);
  tris.push([b1, b2, v(0, -0.3, 0.07)], [b2, b1, v(0, -0.3, -0.07)]);
  for (const s of [1, -1]) {
    const mid = v(0.12, 0.26, 0.5 * s);
    tris.push([b1, b2, mid], [b1, mid, v(-0.2, 0.42, 1.05 * s)]);
  }
  // Neck, head and tail: narrow folded flaps.
  const fold = (root: THREE.Vector3, tip: THREE.Vector3) => tris.push([v(root.x, root.y, 0.05), v(root.x * 1.5, root.y + 0.08, 0), tip], [v(root.x * 1.5, root.y + 0.08, 0), v(root.x, root.y, -0.05), tip]);
  fold(v(0.28, 0.02, 0), v(0.95, 0.8, 0));
  tris.push([v(0.95, 0.8, 0.02), v(0.88, 0.72, 0), v(1.15, 0.68, 0)]);
  fold(v(-0.28, 0.02, 0), v(-1, 0.72, 0));
  const g = new THREE.BufferGeometry().setFromPoints(tris.flat());
  return part(g, '#ffffff', true);
}

/** A ridge of peaks, curving round the scene. */
function range(seed: number) {
  const rand = random(seed);
  const peaks = Array.from({ length: 9 }, (_, i) => ({ x: -0.9 + i * 0.225 + (rand() - 0.5) * 0.08, h: 0.12 + rand() * 0.16 + (i === 4 ? 0.06 : 0), w: 0.09 + rand() * 0.07 }));
  const g = new THREE.PlaneGeometry(2, 0.7, 220, 70).rotateX(-Math.PI / 2);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const depth = Math.max(0, 1 - Math.abs(z) / 0.35);
    let h = 0;
    for (const p of peaks) h = Math.max(h, p.h * Math.exp(-(((x - p.x) / p.w) ** 2)) * (0.4 + 0.6 * depth));
    h += 0.012 * Math.sin(x * 61 + seed) * Math.sin(z * 37) + 0.02 * depth;
    pos.setXYZ(i, x, h * depth ** 0.6, z + 0.18 * x * x);
  }
  g.computeVertexNormals();
  return part(g);
}

/** An exploded axonometric: floor slabs pulled apart, columns and walls between, a pyramid roof. */
function tower(floors: number) {
  const parts: THREE.BufferGeometry[] = [];
  const gap = 0.16;
  const h = 0.62;
  let y = 0;
  for (let f = 0; f < floors; f++) {
    parts.push(part(new THREE.BoxGeometry(2, 0.12, 2).translate(0, y + 0.06, 0)));
    y += 0.12 + gap;
    if (f === floors - 1) break;
    for (const [cx, cz] of [[-0.82, -0.82], [0.82, -0.82], [-0.82, 0.82], [0.82, 0.82]]) parts.push(part(new THREE.BoxGeometry(0.1, h, 0.1).translate(cx, y + h / 2, cz)));
    parts.push(part(new THREE.BoxGeometry(0.5, h, 0.5).translate(0.25, y + h / 2, -0.2)));
    parts.push(part(new THREE.BoxGeometry(1.2, h, 0.06).translate(f % 2 ? 0.3 : -0.3, y + h / 2, 0.7)));
    y += h + gap;
  }
  parts.push(part(new THREE.ConeGeometry(1.42, 0.8, 4, 1).rotateY(Math.PI / 4).translate(0, y + 0.4, 0), '#ffffff', true));
  return merge(parts);
}

function cloud(seed: number) {
  const rand = random(seed);
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 9; i++) {
    const f = i / 8;
    const r = 0.28 + 0.34 * Math.sin(f * Math.PI) + rand() * 0.08;
    const g = new THREE.IcosahedronGeometry(r, 2).translate((f - 0.5) * 1.7, r * 0.5 + rand() * 0.08, (rand() - 0.5) * 0.45);
    const pos = g.attributes.position;
    for (let k = 0; k < pos.count; k++) pos.setY(k, Math.max(0, pos.getY(k)));
    parts.push(part(g, '#ffffff', true));
  }
  return merge(parts);
}

function compass(accent: string) {
  const star = new THREE.Shape();
  const north = new THREE.Shape();
  for (let k = 0; k < 16; k++) {
    const a = Math.PI / 2 + (k / 16) * Math.PI * 2;
    const r = k % 4 === 0 ? 1 : k % 2 === 0 ? 0.58 : 0.2;
    if (k === 0) star.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else star.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  north.moveTo(0, 1.02);
  north.lineTo(-0.075, 0.22);
  north.lineTo(0.075, 0.22);
  const flat = { depth: 0.06, bevelEnabled: false };
  return merge([
    part(new THREE.ExtrudeGeometry(star, flat), '#ffffff', true),
    part(new THREE.ExtrudeGeometry(north, { depth: 0.08, bevelEnabled: false }).translate(0, 0, 0.01), accent, true),
    part(new THREE.TorusGeometry(0.74, 0.025, 6, 96).translate(0, 0, 0.03)),
    part(new THREE.TorusGeometry(0.88, 0.014, 4, 96).translate(0, 0, 0.03)),
    part(new THREE.CylinderGeometry(0.09, 0.09, 0.14, 24).rotateX(Math.PI / 2).translate(0, 0, 0.04), accent),
  ])
    .rotateX(-0.45)
    .translate(0, 1.05, 0);
}

function mushrooms(seed: number) {
  const rand = random(seed);
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 6; i++) {
    const s = i === 0 ? 1 : 0.45 + rand() * 0.45;
    const a = rand() * Math.PI * 2;
    const d = i === 0 ? 0 : 0.35 + rand() * 0.5;
    const [x, z] = [Math.cos(a) * d, Math.sin(a) * d];
    const h = 1.15 * s;
    const R = 0.42 * s;
    parts.push(part(new THREE.CylinderGeometry(0.05 * s, 0.08 * s, h, 12).translate(x, h / 2, z)));
    const cap = [[0, 0.5], [0.45, 0.46], [0.78, 0.33], [0.97, 0.12], [1, 0.02], [0.75, 0], [0.12, 0.04]].map(([px, py]) => new THREE.Vector2(px * R, py * R));
    parts.push(part(new THREE.LatheGeometry(cap, 28).translate(x, h - 0.02, z)));
  }
  return merge(parts);
}

function lighthouse(accent: string) {
  const parts = [part(rock(5, 2).scale(1, 0.42, 1), '#8f938a', true)];
  const stripes = 4;
  for (let i = 0; i < stripes; i++) {
    const [r0, r1] = [0.3 - 0.025 * i, 0.3 - 0.025 * (i + 1)];
    parts.push(part(new THREE.CylinderGeometry(r1, r0, 0.5, 28).translate(0, 0.3 + 0.25 + i * 0.5, 0), i % 2 ? '#f4f2ec' : accent));
  }
  parts.push(
    part(new THREE.CylinderGeometry(0.3, 0.3, 0.05, 28).translate(0, 2.33, 0)),
    part(new THREE.CylinderGeometry(0.15, 0.15, 0.28, 12).translate(0, 2.5, 0), '#fff4c6'),
    part(new THREE.ConeGeometry(0.2, 0.26, 12).translate(0, 2.77, 0), accent),
    // A keeper's cottage with a turf roof.
    part(new THREE.BoxGeometry(0.55, 0.3, 0.36).translate(0.52, 0.5, 0.12), '#f4f2ec'),
    part(new THREE.CylinderGeometry(0.24, 0.24, 0.6, 3).rotateZ(Math.PI / 2).translate(0.52, 0.72, 0.12), '#6c7a4b', true),
  );
  return merge(parts);
}

/** A manta ray: a swept wing over a grid (so it can flap), with head fins and a tail. */
export function manta() {
  const U = 48;
  const V = 10;
  const verts: THREE.Vector3[] = [];
  const at = (i: number, j: number) => {
    const u = (i / U) * 2 - 1;
    const a = Math.abs(u);
    const lead = 0.42 - 0.47 * a ** 1.25;
    const trail = -0.36 + 0.31 * a ** 1.8;
    const f = j / V;
    return new THREE.Vector3(u, 0.1 * (1 - a * a) ** 2 * Math.sin(Math.PI * f), lead + (trail - lead) * f);
  };
  for (let i = 0; i < U; i++) {
    for (let j = 0; j < V; j++) verts.push(at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j), at(i + 1, j + 1), at(i, j + 1));
  }
  const wing = part(new THREE.BufferGeometry().setFromPoints(verts), '#ffffff', true);
  const fin = (s: number) => part(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0.1 * s, 0.03, 0.4), new THREE.Vector3(0.2 * s, 0.03, 0.38), new THREE.Vector3(0.14 * s, -0.06, 0.6)]), '#ffffff', true);
  const tail = part(strand([new THREE.Vector3(0, 0.02, -0.34), new THREE.Vector3(0, 0.03, -0.8), new THREE.Vector3(0.03, 0.06, -1.3)], 0.012));
  // Banked steeply into a turn, so seen side-on its back faces the camera.
  return merge([wing, fin(1), fin(-1), tail]).rotateZ(-1);
}

/** Flaps a manta built by manta(): wingtips rise and fall, the wave running out from the body. */
export function flap(base: Float32Array, out: THREE.BufferAttribute, t: number) {
  for (let i = 0; i < out.count; i++) {
    const x = base[i * 3];
    const reach = Math.max(0, Math.abs(x) - 0.15);
    out.setY(i, base[i * 3 + 1] + 0.32 * Math.sin(t * 1.6 - Math.abs(x) * 1.4) * reach ** 1.5);
  }
  out.needsUpdate = true;
}

function pyramids() {
  const pyramid = (side: number, h: number, x: number, z: number) =>
    part(new THREE.ConeGeometry(side / Math.SQRT2, h, 4, 1).rotateY(Math.PI / 4).translate(x, h / 2, z), '#ffffff', true);
  return merge([pyramid(1, 0.64, -0.45, 0.1), pyramid(0.8, 0.5, 0.42, -0.3), pyramid(0.46, 0.3, 0.92, 0.38)]);
}

/** A wireframe solid: thin struts along its edges and a node at each corner. */
export function polyhedron(variant: number) {
  const solids = [new THREE.IcosahedronGeometry(1), new THREE.OctahedronGeometry(1), new THREE.DodecahedronGeometry(1), new THREE.TetrahedronGeometry(1)];
  const solid = solids[variant % solids.length];
  const edges = new THREE.EdgesGeometry(solid).attributes.position;
  const parts: THREE.BufferGeometry[] = [];
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const corners = new Map<string, THREE.Vector3>();
  for (let i = 0; i < edges.count; i += 2) {
    a.fromBufferAttribute(edges, i);
    b.fromBufferAttribute(edges, i + 1);
    const strut = new THREE.CylinderGeometry(0.022, 0.022, a.distanceTo(b), 5, 1, true);
    strut.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()));
    parts.push(part(strut.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2)));
    for (const p of [a, b]) corners.set(p.toArray().map((n) => n.toFixed(3)).join(), p.clone());
  }
  for (const p of corners.values()) parts.push(part(new THREE.IcosahedronGeometry(0.06, 1).translate(p.x, p.y, p.z)));
  return merge(parts).translate(0, 1, 0);
}

function pin(accent: string) {
  return merge([
    part(new THREE.ConeGeometry(0.2, 1.3, 24, 1).rotateX(Math.PI).translate(0, 0.65, 0), accent),
    part(new THREE.SphereGeometry(0.34, 32, 16).translate(0, 1.6, 0), accent),
    part(new THREE.SphereGeometry(0.13, 16, 8).translate(0, 1.64, 0.25), '#ffffff'),
  ]);
}

function iceberg(seed: number) {
  const g = rock(seed, 1).scale(0.9, 1.2, 0.75);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let y = pos.getY(i);
    // A taller, sharper peak to one side, and a flat underside.
    if (y > 0) y *= 1 + 0.9 * Math.max(0, pos.getX(i) + 0.2);
    pos.setY(i, Math.max(y, -0.55));
  }
  const ice = part(g, '#eef8fd', true);
  // Glacier blue below the waterline.
  const [c, q] = [ice.attributes.color, ice.attributes.position];
  for (let i = 0; i < c.count; i++) if (q.getY(i) < -0.2) c.setXYZ(i, 0.62, 0.84, 0.94);
  return ice;
}

function stones(seed: number) {
  const rand = random(seed);
  const parts = [part(rock(seed, 2).scale(1, 0.3, 1), '#a3a8ad', true)];
  const n = 10;
  const tops: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const h = 0.55 + rand() * 0.15;
    tops.push(0.2 + h);
    parts.push(part(new THREE.BoxGeometry(0.16, h, 0.27).rotateY(-a).translate(Math.cos(a) * 0.62, 0.2 + h / 2, Math.sin(a) * 0.62), '#ffffff', true));
  }
  for (let i = 0; i < n; i += 2) {
    const m = ((i + 0.5) / n) * Math.PI * 2;
    const y = Math.max(tops[i], tops[i + 1]) + 0.045;
    parts.push(part(new THREE.BoxGeometry(0.46, 0.09, 0.16).rotateY(-(m + Math.PI / 2)).translate(Math.cos(m) * 0.62, y, Math.sin(m) * 0.62), '#ffffff', true));
  }
  parts.push(part(new THREE.BoxGeometry(0.4, 0.08, 0.2).translate(0, 0.24, 0), '#ffffff', true));
  return merge(parts);
}

/** A fluted column shaft. */
function shaft(r: number, h: number) {
  const g = new THREE.CylinderGeometry(r, r * 1.06, h, 32, 1);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const [x, z] = [pos.getX(i), pos.getZ(i)];
    const k = 1 - 0.07 * (0.5 + 0.5 * Math.cos(16 * Math.atan2(z, x)));
    pos.setX(i, x * k);
    pos.setZ(i, z * k);
  }
  g.computeVertexNormals();
  return g;
}

function columns() {
  const marble = '#f2efe8';
  const parts = [part(new THREE.BoxGeometry(2, 0.12, 1.1).translate(0, 0.06, 0), marble), part(new THREE.BoxGeometry(1.8, 0.1, 0.9).translate(0, 0.17, 0), marble)];
  const H = 1.3;
  [-0.66, -0.22, 0.22, 0.66].forEach((x, i) => {
    const h = i === 3 ? 0.62 : H;
    parts.push(part(new THREE.BoxGeometry(0.26, 0.06, 0.26).translate(x, 0.25, 0), marble), part(shaft(0.1, h).translate(x, 0.28 + h / 2, 0), marble));
    if (i < 3) parts.push(part(new THREE.BoxGeometry(0.28, 0.07, 0.28).translate(x, 0.28 + h + 0.035, 0), marble));
  });
  parts.push(part(new THREE.BoxGeometry(1.2, 0.12, 0.3).translate(-0.22, 0.28 + H + 0.13, 0), marble));
  // A fallen drum on the floor.
  parts.push(part(shaft(0.1, 0.36).rotateZ(Math.PI / 2).rotateY(0.5).translate(0.62, 0.32, 0.32), marble));
  return merge(parts);
}

/** A desk globe's frame: base, stem and half meridian (the sphere turns separately, see globeBall). */
export const GLOBE = { center: 1.45, radius: 0.84, tilt: 0.41 };
function globeStand() {
  const { center, radius, tilt } = GLOBE;
  const ring = new THREE.TorusGeometry(radius + 0.1, 0.03, 6, 72, Math.PI).rotateZ(-Math.PI / 2).rotateZ(tilt).translate(0, center, 0);
  const pole = new THREE.CylinderGeometry(0.015, 0.015, (radius + 0.12) * 2, 6).rotateZ(tilt).translate(0, center, 0);
  return merge([
    part(new THREE.CylinderGeometry(0.5, 0.58, 0.08, 40).translate(0, 0.04, 0), '#3a3a3a'),
    part(new THREE.CylinderGeometry(0.04, 0.06, center - radius - 0.06, 12).translate(0, (center - radius - 0.06) / 2 + 0.08, 0), '#3a3a3a'),
    part(ring, '#c9a24a'),
    part(pole, '#c9a24a'),
  ]);
}

/** The globe's sphere, and its latitude / longitude lines (centred on the origin, axis up). */
export function globeBall(): { ball: THREE.BufferGeometry; lines: THREE.BufferGeometry } {
  const r = GLOBE.radius;
  const pts: THREE.Vector3[] = [];
  const circle = (f: (t: number) => THREE.Vector3) => {
    for (let k = 0; k < 64; k++) pts.push(f((k / 64) * Math.PI * 2), f(((k + 1) / 64) * Math.PI * 2));
  };
  for (let lat = -60; lat <= 60; lat += 30) {
    const y = Math.sin((lat * Math.PI) / 180) * r * 1.004;
    const c = Math.cos((lat * Math.PI) / 180) * r * 1.004;
    circle((t) => new THREE.Vector3(Math.cos(t) * c, y, Math.sin(t) * c));
  }
  for (let m = 0; m < 12; m++) {
    const a = (m / 12) * Math.PI * 2;
    circle((t) => new THREE.Vector3(Math.cos(a) * Math.cos(t) * r * 1.004, Math.sin(t) * r * 1.004, Math.sin(a) * Math.cos(t) * r * 1.004));
  }
  return { ball: part(new THREE.SphereGeometry(r, 48, 32), '#b8d7f2'), lines: new THREE.BufferGeometry().setFromPoints(pts) };
}

function lava(seed: number) {
  return merge([
    part(rock(seed, 2).scale(0.8, 0.8, 0.8).translate(-0.35, 0.8, 0), '#ffffff', true),
    part(rock(seed + 1, 2).scale(0.5, 0.5, 0.5).translate(0.62, 0.9, 0.3), '#ffffff', true),
    part(rock(seed + 2, 1).scale(0.3, 0.3, 0.3).translate(0.25, 1.75, -0.4), '#ffffff', true),
  ]);
}

/** Centres a geometry on x / z, stands it on y = 0 and scales its footprint to 2 wide. */
function normalise(g: THREE.BufferGeometry) {
  g.computeBoundingBox();
  const box = g.boundingBox!;
  const width = Math.max(box.max.x - box.min.x, box.max.z - box.min.z, 1e-3);
  g.translate(-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2).scale(2 / width, 2 / width, 2 / width);
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

const cache = new Map<string, THREE.BufferGeometry>();

/**
 * The geometry for a build (cached). `accent` colours pins, the lighthouse and the compass needle;
 * `body` recolours the rest (white parts take it exactly).
 */
export function buildGeometry(build: Build, variant = 0, seed = 1, accent = '#ff4300', body?: string): THREE.BufferGeometry {
  const key = `${build}|${variant}|${seed}|${accent}|${body}`;
  let g = cache.get(key);
  if (!g) {
    const make: Partial<Record<Build, () => THREE.BufferGeometry>> = {
      jellyfish: () => jellyfish(seed),
      planet,
      monolith: () => part(new THREE.BoxGeometry(2, 4.5, 0.25)),
      shards: () => shards(seed),
      crane,
      range: () => range(seed),
      tower: () => tower(variant || 3),
      cloud: () => cloud(seed),
      compass: () => compass(accent),
      mushrooms: () => mushrooms(seed),
      lighthouse: () => lighthouse(accent),
      manta,
      pyramids,
      polyhedron: () => polyhedron(variant),
      pin: () => pin(accent),
      iceberg: () => iceberg(seed),
      stones: () => stones(seed),
      columns,
      globe: globeStand,
      lava: () => lava(seed),
    };
    const built = make[build]?.() ?? part(new THREE.BoxGeometry(1, 1, 1));
    // The globe keeps its own proportions (its sphere is added separately, at GLOBE.center).
    g = build === 'globe' ? built : normalise(built);
    if (body) {
      const [r, gr, b] = rgb(body);
      const c = g.attributes.color;
      for (let i = 0; i < c.count; i++) c.setXYZ(i, c.getX(i) * r, c.getY(i) * gr, c.getZ(i) * b);
    }
    cache.set(key, g);
  }
  return g;
}
