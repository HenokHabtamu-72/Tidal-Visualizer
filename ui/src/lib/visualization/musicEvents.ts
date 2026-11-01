import { BANDS, COLS_PER_SEC, COLUMN_BYTES } from '../bridge/protocol';
import type { AudioField } from './audioField';

/**
 * The song's big moments, read from a captured spectrogram: where it drops (a calm passage
 * breaking into a full one: an EDM drop, a chorus landing) and where its most intense stretch is
 * (for short clips). Everything is a pure function of the data, so playback and renders agree.
 */

/** Bands below ~120 Hz (two per semitone from MIDI pitch 16): kick and bass. */
const LOW_BANDS = 84;
const F = COLS_PER_SEC;

export interface Energy {
  /** Mean landscape level per column, 0–1. */
  total: Float32Array;
  /** Mean level of the low bands per column, 0–1. */
  low: Float32Array;
}

export function energyOf(field: Pick<AudioField, 'data' | 'cols'>): Energy {
  const n = field.cols;
  const total = new Float32Array(n);
  const low = new Float32Array(n);
  const d = field.data;
  for (let c = 0; c < n; c++) {
    const row = c * COLUMN_BYTES;
    let s = 0;
    let l = 0;
    for (let b = 0; b < BANDS; b++) {
      const v = d[row + b * 4];
      s += v;
      if (b < LOW_BANDS) l += v;
    }
    total[c] = s / (BANDS * 255);
    low[c] = l / (LOW_BANDS * 255);
  }
  return { total, low };
}

function prefix(x: Float32Array): Float64Array {
  const p = new Float64Array(x.length + 1);
  for (let i = 0; i < x.length; i++) p[i + 1] = p[i] + x[i];
  return p;
}
const mean = (p: Float64Array, a: number, b: number) => (p[b] - p[a]) / Math.max(1, b - a);

/**
 * Song times (seconds) where the music drops: the next 2 s much fuller than the 6 s before, the low
 * end rising with it, and at least 12 s after the previous drop. Placed on the sharpest rise of the
 * low end near that point (the first kick of the drop).
 */
export function findDrops(e: Energy): number[] {
  const n = e.total.length;
  const pre = 6 * F;
  const post = 2 * F;
  if (n < pre + post + F) return [];
  const PT = prefix(e.total);
  const PL = prefix(e.low);
  const sorted = Float32Array.from(e.total).sort();
  const loud = sorted[Math.floor(sorted.length * 0.9)];
  const score = new Float32Array(n).fill(-1);
  for (let c = pre; c <= n - post; c++) {
    const before = mean(PT, c - pre, c);
    const after = mean(PT, c, c + post);
    const lowBefore = mean(PL, c - pre, c);
    const lowAfter = mean(PL, c, c + post);
    if (after > before * 1.3 + 0.03 && after > loud * 0.6 && lowAfter > lowBefore * 1.4 + 0.02) score[c] = after - before;
  }
  const drops: number[] = [];
  let last = -Infinity;
  for (let c = pre; c <= n - post; ) {
    if (score[c] < 0) {
      c++;
      continue;
    }
    // One run of candidates: its strongest point.
    let best = c;
    for (; c <= n - post && score[c] >= 0; c++) if (score[c] > score[best]) best = c;
    // The first kick of the drop: the sharpest rise of the low end, from just before that point to
    // the end of the fuller stretch (a build's snare roll swells first, but carries little low end).
    let at = best;
    let rise = -Infinity;
    for (let k = Math.max(3, best - F / 2); k <= Math.min(n - 1, best + post); k++) {
      const r = e.low[k] - e.low[k - 3];
      if (r > rise) [rise, at] = [r, k];
    }
    if (at - last >= 12 * F) {
      drops.push(at / F);
      last = at;
    }
  }
  return drops;
}

/** The start of the most intense `seconds` of the song (fullest sound), snapped to a bar line. */
export function bestWindow(e: Energy, seconds: number, bpm: number): number {
  const n = e.total.length;
  const len = Math.round(seconds * F);
  if (n <= len) return 0;
  const P = prefix(e.total);
  const PL = prefix(e.low);
  let best = 0;
  let bestScore = -Infinity;
  for (let c = 0; c + len <= n; c += 3) {
    const s = mean(P, c, c + len) + 0.5 * mean(PL, c, c + len);
    if (s > bestScore) [bestScore, best] = [s, c];
  }
  const bar = 240 / Math.min(300, Math.max(30, bpm || 120));
  const start = Math.floor(best / F / bar) * bar;
  return Math.max(0, Math.min(start, (n - len) / F));
}

// ------------------------------------------------------------------------------- cached access

export interface MusicAnalysis {
  energy: Energy;
  drops: number[];
}

const cache = new WeakMap<AudioField, { changes: number; at: number; result: MusicAnalysis }>();

/** The field's energy and drops, recomputed at most every 2 s while a live capture grows. */
export function analyse(field: AudioField): MusicAnalysis {
  const c = cache.get(field);
  const now = typeof performance !== 'undefined' ? performance.now() : 0;
  if (c && (c.changes === field.changes || now - c.at < 2000)) return c.result;
  const energy = energyOf(field);
  const result = { energy, drops: findDrops(energy) };
  cache.set(field, { changes: field.changes, at: now, result });
  return result;
}

export interface DropState {
  /** 1 at the drop, easing to 0 over ~1.5 s. */
  hit: number;
  /** 0 → 1 over the 4 s before a drop (the build), then 0. */
  build: number;
}

/** Where the song stands relative to its drops at time t. */
export function dropStateAt(drops: number[], t: number): DropState {
  let hit = 0;
  let build = 0;
  // Last drop at or before t, and the next one after it.
  let lo = 0;
  let hi = drops.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (drops[mid] <= t) lo = mid + 1;
    else hi = mid;
  }
  if (lo > 0) {
    const age = t - drops[lo - 1];
    hit = Math.exp(-age / 0.55);
  }
  if (lo < drops.length) {
    const ahead = drops[lo] - t;
    if (ahead < 4) build = 1 - ahead / 4;
  }
  return { hit, build: build * build };
}
