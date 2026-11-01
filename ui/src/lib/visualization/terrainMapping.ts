import type { NoteTrack } from '../../types';
import { lowerBound } from '../midi/timeline';

/**
 * MIDI → terrain mapping.
 *
 *   X (u) = musical time      Z (v) = MIDI pitch      Y = energy
 *
 * Every note is splatted once, at load time, into a 2D field (time × pitch) with four channels:
 *   R  landscape   smooth sustained ridges; overlapping notes sum and soft-saturate into plateaus
 *   G  sustain     tight attack/release envelope, read at the playhead for the live swell
 *   B  onsets      small bright marks where notes begin
 *   A  traces      thin lines along each note's pitch for its exact duration
 * The shader samples this texture, so per-frame work never touches the full note list.
 */
export interface TerrainField {
  /** Interleaved RGBA, `width × height` texels, row-major (row = pitch). */
  data: Float32Array;
  width: number;
  height: number;
  /** Seconds covered along u ∈ [0, 1]. */
  duration: number;
  /** MIDI pitch covered along v ∈ [0, 1]. */
  pitchMin: number;
  pitchSpan: number;
}

export const FIELD_TAIL_SEC = 2;
const PITCH_PAD = 5;
const COLS_PER_SEC = 32;
const ROWS_PER_SEMITONE = 4;

/** Nonlinear velocity response: soft notes stay visible, loud notes don't dominate. */
export function noteAmplitude(velocity: number): number {
  return 0.3 + 0.7 * Math.pow(Math.min(1, Math.max(0, velocity)), 1.6);
}

const smooth = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

export function buildTerrainField(track: NoteTrack): TerrainField {
  const duration = track.duration + FIELD_TAIL_SEC;
  const pitchMin = track.pitchMin - PITCH_PAD;
  const pitchSpan = track.pitchMax - track.pitchMin + 2 * PITCH_PAD;
  const width = clamp(Math.round(duration * COLS_PER_SEC), 256, 4096);
  const height = clamp(Math.ceil(pitchSpan * ROWS_PER_SEMITONE), 64, 512);
  const dt = duration / width;
  const dp = pitchSpan / height;
  const size = width * height;
  const planes = [new Float32Array(size), new Float32Array(size), new Float32Array(size), new Float32Array(size)];
  const tBuf = new Float32Array(width);
  const pBuf = new Float32Array(height);

  const colOf = (t: number) => (t / dt) - 0.5; // fractional column whose centre is at time t
  const rowOf = (p: number) => (p - pitchMin) / dp - 0.5;

  /** Separable splat: plane += amp · T(time) ⊗ P(pitch). */
  const splat = (
    plane: Float32Array,
    t0: number,
    t1: number,
    timeFn: (t: number) => number,
    pitch: number,
    sigma: number,
    amp: number,
  ) => {
    const c0 = clamp(Math.floor(colOf(t0)), 0, width - 1);
    const c1 = clamp(Math.ceil(colOf(t1)), 0, width - 1);
    const r0 = clamp(Math.floor(rowOf(pitch - 3 * sigma)), 0, height - 1);
    const r1 = clamp(Math.ceil(rowOf(pitch + 3 * sigma)), 0, height - 1);
    for (let c = c0; c <= c1; c++) tBuf[c] = timeFn((c + 0.5) * dt);
    for (let r = r0; r <= r1; r++) {
      const d = (pitchMin + (r + 0.5) * dp - pitch) / sigma;
      pBuf[r] = amp * Math.exp(-0.5 * d * d);
    }
    for (let r = r0; r <= r1; r++) {
      const pr = pBuf[r];
      const row = r * width;
      for (let c = c0; c <= c1; c++) plane[row + c] += pr * tBuf[c];
    }
  };

  const [R, G, B, A] = planes;
  const edge = Math.max(0.02, dt);
  const onsetSigma = Math.max(0.05, 0.8 * dt);
  const traceSigma = Math.max(0.22, 0.6 * dp);

  for (let i = 0; i < track.count; i++) {
    const s = track.start[i];
    const e = track.end[i];
    const p = track.pitch[i];
    const len = e - s;
    const a = noteAmplitude(track.velocity[i]);
    // Short notes make compact bumps; long notes make extended ridges.
    const shape = 0.55 + 0.45 * smooth(len / 0.6);

    // Landscape: soft shoulders so ridges read as terrain, not bars (fine detail lives in A/B).
    const rise = 0.25;
    const rel = clamp(0.45 + 0.25 * len, 0.45, 1.6);
    splat(R, s - rise, e + rel, (t) => (t < s ? smooth((t - s + rise) / rise) : t <= e ? 1 : 1 - smooth((t - e) / rel)), p, 1.6, a * shape);

    splat(G, s - 0.03, e + 1.0, (t) => (t < s ? smooth((t - s + 0.03) / 0.03) : t <= e ? 1 : Math.exp(-(t - e) / 0.25)), p, 0.9, a);

    splat(B, s - 3 * onsetSigma, s + 3 * onsetSigma, (t) => Math.exp(-0.5 * ((t - s) / onsetSigma) ** 2), p, 0.55, a);

    splat(A, s - edge, e + edge, (t) => smooth((t - s + edge) / edge) * (1 - smooth((t - e) / edge)), p, traceSigma, 0.55 + 0.45 * a);
  }

  // Normalise the landscape per file so dense and sparse music both use the full relief range.
  const k = clamp(1.7 / percentile(R, 0.95), 0.3, 2.2);
  const data = new Float32Array(size * 4);
  for (let i = 0; i < size; i++) {
    data[i * 4] = 1 - Math.exp(-k * R[i]);
    data[i * 4 + 1] = 1 - Math.exp(-1.2 * G[i]);
    data[i * 4 + 2] = 1 - Math.exp(-1.5 * B[i]);
    data[i * 4 + 3] = Math.min(1, A[i]);
  }
  return { data, width, height, duration, pitchMin, pitchSpan };
}

/** q-th percentile of the non-negligible values (histogram, no sort). */
function percentile(values: Float32Array, q: number): number {
  let max = 0;
  for (let i = 0; i < values.length; i++) if (values[i] > max) max = values[i];
  if (max <= 0.01) return 1;
  const bins = new Uint32Array(512);
  let n = 0;
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (v > 0.01) {
      bins[Math.min(511, Math.floor((v / max) * 512))]++;
      n++;
    }
  }
  let acc = 0;
  for (let b = 0; b < 512; b++) {
    acc += bins[b];
    if (acc >= q * n) return ((b + 1) / 512) * max;
  }
  return max;
}

// ---------------------------------------------------------------------------------------------
// Note-onset pulses (ripples), gathered each frame from the notes just behind the playhead.

export const PULSE_LIFE_SEC = 2.2;

export interface PulseView {
  /** 'full': u = song time / duration. 'window': u follows the unwrapped (virtual) playhead. */
  mode: 'full' | 'window';
  viewStart: number;
  viewSpan: number;
  /** Wrapped song time in [0, loopDuration). */
  songTime: number;
  /** Unwrapped time used by the window view. */
  virtualTime: number;
  /** Duration of one loop pass, or 0 when not looping. */
  loopDuration: number;
  /** True once playback has wrapped at least once (previous pass's notes may still ripple). */
  wrapped: boolean;
  pitchMin: number;
  pitchSpan: number;
}

/**
 * Writes up to `max` pulses as [u, v, ageSeconds, strength] into `out`, newest first.
 * Returns the count. Only scans notes whose onset lies inside the pulse lifetime.
 */
export function writePulses(track: NoteTrack, view: PulseView, out: Float32Array, max: number): number {
  let count = 0;
  const push = (i: number, age: number) => {
    const songOnset = track.start[i];
    const at = view.mode === 'full' ? songOnset : view.virtualTime - age;
    const u = (at - view.viewStart) / view.viewSpan;
    if (u < -0.15 || u > 1.15) return;
    const len = track.end[i] - songOnset;
    const o = count * 4;
    out[o] = u;
    out[o + 1] = (track.pitch[i] - view.pitchMin) / view.pitchSpan;
    out[o + 2] = age;
    out[o + 3] = noteAmplitude(track.velocity[i]) * (0.6 + 0.4 * smooth(len / 0.5));
    count++;
  };

  const t = view.songTime;
  let i = lowerBound(track.start, t + 1e-6) - 1; // last onset at or before t
  for (; i >= 0 && count < max; i--) {
    const age = t - track.start[i];
    if (age > PULSE_LIFE_SEC) break;
    push(i, age);
  }
  // After a loop wrap, notes from the end of the previous pass are still rippling.
  if (view.loopDuration > 0 && view.wrapped && t < PULSE_LIFE_SEC) {
    const from = view.loopDuration - (PULSE_LIFE_SEC - t);
    for (let j = track.count - 1; j >= 0 && count < max && track.start[j] >= from; j--) {
      push(j, t + view.loopDuration - track.start[j]);
    }
  }
  return count;
}
