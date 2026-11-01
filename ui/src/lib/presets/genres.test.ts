import { describe, expect, it } from 'vitest';
import { GENRES, GENRE_PRESETS, LOOK_BASE, presetById, presetMatches } from './genres';
import type { GenrePreset } from './genres';
import { ARRANGEMENTS, haloAmount } from '../visualization/arrangements';
import { CAMERA_MOVES } from '../visualization/cinematic';
import { SHAPES } from '../visualization/shapes';
import { VIBES } from '../visualization/vibes';
import type { LayerPrefs, Settings } from '../../store/sessionStore';

/** The slider ranges in the settings and layer panels. */
const RANGES: Partial<Record<keyof Settings, [number, number]>> = {
  layerSpacing: [0.8, 3],
  orbitSpeed: [0.05, 1.5],
  windowSeconds: [4, 60],
  terrainScale: [0.2, 2],
  animation: [0, 2],
  futureLevel: [0, 1],
  darkness: [0, 1],
  fog: [0, 1],
  bloom: [0, 3],
  gridDensity: [0.4, 2],
  propMotion: [0, 2],
  vibration: [0, 1.5],
  fxFlash: [0, 1],
  fxSplit: [0, 1],
  fxDrop: [0, 1],
  fxGlitch: [0, 1],
  fxGrain: [0, 1],
  fxScanlines: [0, 1],
  fxHue: [0, 1],
  fxSparks: [0, 1],
};
const SHEET_RANGES = { shapeAmount: [0, 1.5], intensity: [0, 2], displacement: [0, 2.5], contour: [0, 1], glow: [0, 2.5], motion: [0, 3] } as const;

/** The scene right after applying a preset (what the store's applyGenrePreset does). */
function applied(p: GenrePreset, count: number): { settings: Settings; layers: LayerPrefs[] } {
  const settings = { ...LOOK_BASE, ...p.look, layerCount: count } as Settings;
  const layers = Array.from({ length: 8 }, (_, i) => {
    const sheet = { ...p.sheets[i % p.sheets.length] };
    if (p.look.arrangement === 'halo' && i < count) sheet.shapeAmount = haloAmount(i, count);
    return { visual: sheet, synth: 'piano' } as unknown as LayerPrefs;
  });
  return { settings, layers };
}

describe('genre presets', () => {
  it('has at least 30 looks, each with its own id and name', () => {
    expect(GENRE_PRESETS.length).toBeGreaterThanOrEqual(30);
    expect(new Set(GENRE_PRESETS.map((p) => p.id)).size).toBe(GENRE_PRESETS.length);
    expect(new Set(GENRE_PRESETS.map((p) => p.name)).size).toBe(GENRE_PRESETS.length);
    for (const p of GENRE_PRESETS) {
      expect(p.id).toMatch(/^[a-z0-9-]+$/);
      expect(p.style.length).toBeGreaterThan(2);
      expect(p.tagline).toMatch(/^[A-Z].*\.$/);
      expect(presetById(p.id)).toBe(p);
    }
  });

  it('covers every genre group and every arrangement', () => {
    for (const g of GENRES) expect(GENRE_PRESETS.filter((p) => p.genre === g).length, g).toBeGreaterThanOrEqual(3);
    const used = new Set(GENRE_PRESETS.map((p) => p.look.arrangement));
    for (const a of ARRANGEMENTS) expect(used.has(a.id), a.id).toBe(true);
    // Variety: no two presets in a genre share both vibe and arrangement.
    const combos = GENRE_PRESETS.map((p) => `${p.look.vibe}/${p.look.arrangement}`);
    expect(new Set(combos).size).toBe(combos.length);
  });

  it('uses only real vibes, camera moves and shapes', () => {
    const vibes = new Set(VIBES.map((v) => v.id));
    const moves = new Set(CAMERA_MOVES.map((m) => m.id));
    const shapes = new Set(SHAPES.map((s) => s.id));
    for (const p of GENRE_PRESETS) {
      expect(vibes.has(p.look.vibe), `${p.id} vibe`).toBe(true);
      expect(moves.has(p.look.cameraMove), `${p.id} camera`).toBe(true);
      expect(p.sheets.length, p.id).toBeGreaterThan(0);
      for (const s of p.sheets) expect(shapes.has(s.shape), `${p.id} shape ${s.shape}`).toBe(true);
    }
  });

  it('keeps every value inside its control’s range', () => {
    for (const p of GENRE_PRESETS) {
      for (const [k, [lo, hi]] of Object.entries(RANGES) as [keyof Settings, [number, number]][]) {
        const v = p.look[k as keyof typeof p.look] as number;
        expect(v, `${p.id}.${k}`).toBeGreaterThanOrEqual(lo);
        expect(v, `${p.id}.${k}`).toBeLessThanOrEqual(hi);
      }
      expect([0, 3, 4, 6, 8], `${p.id}.fxKaleido`).toContain(p.look.fxKaleido);
      expect(['off', 'x', 'y', 'xy'], `${p.id}.fxMirror`).toContain(p.look.fxMirror);
      for (const s of p.sheets) {
        for (const [k, [lo, hi]] of Object.entries(SHEET_RANGES)) {
          const v = s[k as keyof typeof SHEET_RANGES];
          expect(v, `${p.id} sheet ${k}`).toBeGreaterThanOrEqual(lo);
          expect(v, `${p.id} sheet ${k}`).toBeLessThanOrEqual(hi);
        }
      }
    }
  });

  it('puts every Halo preset’s sheets on Halo rings, and no other preset’s', () => {
    for (const p of GENRE_PRESETS) {
      const halo = p.look.arrangement === 'halo';
      for (const s of p.sheets) expect(s.shape === 'halo', p.id).toBe(halo);
    }
  });

  it('recognises a look until something in it changes', () => {
    for (const p of GENRE_PRESETS) {
      for (const count of [1, 4, 6]) {
        const { settings, layers } = applied(p, count);
        expect(presetMatches(p, settings, layers), `${p.id} × ${count}`).toBe(true);
        // Only one preset matches any scene.
        expect(GENRE_PRESETS.filter((q) => presetMatches(q, settings, layers)).map((q) => q.id)).toEqual([p.id]);
      }
      const { settings, layers } = applied(p, 4);
      expect(presetMatches(p, { ...settings, bloom: settings.bloom + 0.1 }, layers)).toBe(false);
      const moved = layers.map((l, i) => (i === 1 ? { ...l, visual: { ...l.visual, shape: l.visual.shape === 'blob' ? 'flat' : 'blob' } } : l)) as LayerPrefs[];
      expect(presetMatches(p, settings, moved)).toBe(false);
      // Things a look never sets (labels, your titles) do not matter.
      expect(presetMatches(p, { ...settings, labels: !settings.labels, titleTrack: 'Song' } as Settings, layers)).toBe(true);
    }
  });

  it('nests Halo rings outward, within the Amount slider, for any number of sheets', () => {
    for (let n = 1; n <= 8; n++) {
      expect(haloAmount(0, n)).toBe(0.25);
      for (let i = 1; i < n; i++) expect(haloAmount(i, n) - haloAmount(i - 1, n)).toBeGreaterThanOrEqual(0.15);
      expect(haloAmount(n - 1, n)).toBeLessThanOrEqual(1.5 + 1e-9);
    }
  });
});
