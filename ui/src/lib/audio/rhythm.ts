/**
 * Rhythm signals that drive the scenery: a bass envelope and a beat grid. Both are pure functions of
 * song time, so real-time playback and frame-by-frame video renders move exactly alike.
 */
import type { NoteTrack } from '../../types';

/** Envelope samples per second. */
export const ENV_RATE = 100;

function normalise(env: Float32Array): Float32Array {
  const sorted = Float32Array.from(env).sort();
  const ref = sorted[Math.floor(sorted.length * 0.95)] || sorted[sorted.length - 1] || 1;
  for (let i = 0; i < env.length; i++) env[i] = Math.min(1.25, env[i] / ref);
  return env;
}

/**
 * Bass envelope from the MIDI: every note at or below C4 hits instantly (lower and louder notes
 * harder) and decays over ~0.3 s. With no notes that low, every note drives it, more gently.
 */
export function midiBassEnvelope(tracks: (NoteTrack | null)[], duration: number): Float32Array {
  const n = Math.ceil(duration * ENV_RATE) + 1;
  const env = new Float32Array(n);
  const decay = ENV_RATE * 0.16;
  const tail = Math.ceil(decay * 4);
  const add = (bassOnly: boolean) => {
    for (const t of tracks) {
      if (!t) continue;
      for (let i = 0; i < t.count; i++) {
        const p = t.pitch[i];
        if (bassOnly && p > 60) continue;
        const w = t.velocity[i] * (bassOnly ? Math.min(1, (66 - p) / 24) : 0.5);
        const s = Math.round(t.start[i] * ENV_RATE);
        for (let k = 0; k < tail && s + k < n; k++) env[s + k] = Math.max(env[s + k], w * Math.exp(-k / decay));
      }
    }
  };
  add(true);
  if (!env.some((x) => x > 0)) add(false);
  return normalise(env);
}

/** Bass envelope of your audio file: a two-pole low-pass at ~150 Hz, RMS per 1/ENV_RATE s. */
export function audioBassEnvelope(channels: ArrayLike<number>[], sampleRate: number): Float32Array {
  const len = channels[0]?.length ?? 0;
  const hop = Math.max(1, Math.round(sampleRate / ENV_RATE));
  const n = Math.ceil(len / hop);
  const env = new Float32Array(n);
  const a = 1 - Math.exp((-2 * Math.PI * 150) / sampleRate);
  let y1 = 0;
  let y2 = 0;
  for (let w = 0; w < n; w++) {
    const end = Math.min(len, (w + 1) * hop);
    let sum = 0;
    for (let i = w * hop; i < end; i++) {
      let x = 0;
      for (const ch of channels) x += ch[i];
      x /= channels.length;
      y1 += a * (x - y1);
      y2 += a * (y1 - y2);
      sum += y2 * y2;
    }
    env[w] = Math.sqrt(sum / Math.max(1, end - w * hop));
  }
  return normalise(env);
}

/** Envelope value at time t (seconds from the envelope's start), linearly interpolated; 0 outside. */
export function envelopeAt(env: Float32Array, t: number): number {
  const x = t * ENV_RATE;
  if (!(x >= 0) || x >= env.length - 1) return 0;
  const i = Math.floor(x);
  return env[i] + (env[i + 1] - env[i]) * (x - i);
}

/** Beats elapsed at song time t for a steady tempo. */
export const beatAt = (t: number, bpm: number) => (t * bpm) / 60;

/**
 * A step per beat: snaps from n to n + 1 over the first `attack` of each beat with a small
 * overshoot (ease-out-back), then holds. Multiply by an angle for on-the-beat rotation.
 */
export function beatStep(beat: number, attack = 0.32): number {
  const whole = Math.floor(beat);
  const f = Math.min(1, (beat - whole) / attack) - 1;
  const c1 = 1.70158;
  return whole + 1 + (c1 + 1) * f * f * f + c1 * f * f;
}

/** 1 on each beat, decaying through it — a kick-like pulse. */
export const beatPulse = (beat: number, sharpness = 6) => Math.exp(-(beat - Math.floor(beat)) * sharpness);

/**
 * A pulse for things that move: like beatPulse, but it rises over the first `rise` of the beat from
 * where the last one left off, so motion driven by it never jumps between video frames.
 */
export function beatKick(beat: number, sharpness = 5, rise = 0.15): number {
  const f = beat - Math.floor(beat);
  const tail = Math.exp(-(1 - rise) * sharpness);
  if (f >= rise) return Math.exp(-(f - rise) * sharpness);
  const s = f / rise;
  return tail + (1 - tail) * s * s * (3 - 2 * s);
}
