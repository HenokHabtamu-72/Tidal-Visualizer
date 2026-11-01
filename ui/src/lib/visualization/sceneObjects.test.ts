/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import models from '../../assets/models/models.json';
import { buildGeometry } from '../../components/scene/objectGeometry';
import { ARRANGEMENTS, fromReference, layoutFit } from './arrangements';
import type { Vec3 } from './arrangements';
import { cameraShot } from './cinematic';
import { objectsFor } from './sceneObjects';
import type { SceneObject } from './sceneObjects';
import { parseTMesh } from './tmesh';
import { VIBES } from './vibes';

const boxes = new Map<string, { min: number[]; max: number[] }>();

/** The object's box in its own units (models: from the baked file; builds: from the geometry). */
function bounds(o: SceneObject): { min: number[]; max: number[] } {
  const key = o.model ?? `${o.build}|${o.variant}|${o.seed}`;
  let box = boxes.get(key);
  if (!box) {
    if (o.model) {
      const file = readFileSync(new URL(`../../assets/models/${o.model}.tmesh`, import.meta.url));
      box = parseTMesh(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer);
    } else {
      const g = buildGeometry(o.build!, o.variant, o.seed);
      g.computeBoundingBox();
      box = { min: g.boundingBox!.min.toArray(), max: g.boundingBox!.max.toArray() };
    }
    boxes.set(key, box);
  }
  return box;
}

/**
 * How close a camera at p comes to an object at `at`. The object's box is grown for the beat pulse
 * at full Vibration, the bob and the bass heave; objects that turn on the beat sweep an upright
 * cylinder, the rest keep their heading.
 */
function gap(p: THREE.Vector3, o: SceneObject, at: Vec3, box: { min: number[]; max: number[] }) {
  const s = (o.size / 2) * 1.15;
  const [dx, dy, dz] = [p.x - at[0], p.y - at[1], p.z - at[2]];
  const out = (v: number, lo: number, hi: number) => Math.max(0, lo - v, v - hi);
  const vertical = out(dy, box.min[1] * s - 0.4, box.max[1] * s + 0.4);
  if (o.spin) {
    const r = Math.max(...[box.min[0], box.max[0]].flatMap((x) => [box.min[2], box.max[2]].map((z) => Math.hypot(x, z)))) * s;
    return Math.hypot(Math.max(0, Math.hypot(dx, dz) - r), vertical);
  }
  const [c, n] = [Math.cos(o.rot), Math.sin(o.rot)];
  const [lx, lz] = [dx * c - dz * n, dx * n + dz * c];
  return Math.hypot(out(lx, box.min[0] * s, box.max[0] * s), vertical, out(lz, box.min[2] * s, box.max[2] * s));
}

describe('scene objects', () => {
  it('gives every vibe pieces of its own, with unique ids and known models', () => {
    for (const v of VIBES) {
      const list = objectsFor(v.id);
      expect(list.some((o) => o.build), v.id).toBe(true);
      expect(new Set(list.map((o) => o.id)).size, v.id).toBe(list.length);
      for (const o of list) if (o.model) expect(models.map((m) => m.slug), o.id).toContain(o.model);
    }
  });

  it('keeps the BlendSwap models to the earth-like vibes', () => {
    const withModels = VIBES.filter((v) => objectsFor(v.id).some((o) => o.model)).map((v) => v.id);
    expect(withModels.sort()).toEqual(['bedrock', 'dune', 'faroe', 'marble', 'meadow', 'moss', 'relief', 'survey', 'watershed']);
  });

  it('builds every piece standing on the ground, about 2 wide', () => {
    for (const v of VIBES) {
      for (const o of objectsFor(v.id)) {
        if (!o.build || o.build === 'aurora' || o.build === 'sun') continue;
        const { min, max } = bounds(o);
        expect(min[1], o.id).toBeGreaterThan(-0.01);
        expect(Math.max(max[0] - min[0], max[2] - min[2]), o.id).toBeGreaterThan(1.4);
        expect(Math.max(max[0] - min[0], max[2] - min[2]), o.id).toBeLessThan(2.4);
      }
    }
  });

  it('keeps every object clear of every camera move, in every layout and frame', () => {
    const p = new THREE.Vector3();
    const q = new THREE.Vector3();
    let worst = { d: Infinity, at: '' };
    for (const v of VIBES) {
      // The sun, the aurora and the mountain range stand far out on the horizon.
      const list = objectsFor(v.id).filter((o) => o.build !== 'aurora' && o.build !== 'sun' && o.build !== 'range');
      for (const { id } of ARRANGEMENTS) {
        for (const n of [4, 8]) {
          const fit = layoutFit(id, n, 1.5);
          const k = Math.max(1, fit.scale);
          const placed = list.map((o) => {
            const a = fromReference(o.pos, fit, k);
            return { o, at: (o.kind === 'ground' ? [a[0], o.pos[1], a[2]] : a) as Vec3, box: bounds(o) };
          });
          for (const aspect of [16 / 9, 9 / 16]) {
            for (const move of ['tour', 'orbit', 'zoom'] as const) {
              for (let t = 0; t < 180; t += 0.5) {
                cameraShot(move, fit, aspect, t, 180, 120, p, q);
                for (const { o, at, box } of placed) {
                  const d = gap(p, o, at, box);
                  if (d < worst.d) worst = { d, at: `${v.id}/${o.id} · ${id}×${n} · ${move} · ${aspect < 1 ? '9:16' : '16:9'} · ${t}s` };
                }
              }
            }
          }
        }
      }
    }
    expect(worst.d, worst.at).toBeGreaterThan(0.5);
  }, 30_000);
});
