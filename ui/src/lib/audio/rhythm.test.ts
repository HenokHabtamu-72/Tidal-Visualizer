import { describe, expect, it } from 'vitest';
import type { NoteTrack } from '../../types';
import { ENV_RATE, audioBassEnvelope, beatKick, beatPulse, beatStep, envelopeAt, midiBassEnvelope } from './rhythm';

function track(notes: [number, number, number][]): NoteTrack {
  return {
    count: notes.length,
    start: Float32Array.from(notes.map((n) => n[0])),
    end: Float32Array.from(notes.map((n) => n[0] + 0.2)),
    pitch: Uint8Array.from(notes.map((n) => n[1])),
    velocity: Float32Array.from(notes.map((n) => n[2])),
    duration: 4,
    pitchMin: 30,
    pitchMax: 90,
  };
}

describe('midiBassEnvelope', () => {
  it('hits on low notes, decays, and ignores high notes when there is bass', () => {
    const env = midiBassEnvelope([track([[1, 36, 1], [2, 84, 1]])], 4);
    expect(envelopeAt(env, 1)).toBeGreaterThan(0.9);
    expect(envelopeAt(env, 1.4)).toBeLessThan(envelopeAt(env, 1.05));
    expect(envelopeAt(env, 2)).toBe(0);
    expect(envelopeAt(env, 0.5)).toBe(0);
  });

  it('falls back to every note when nothing is in the bass register', () => {
    const env = midiBassEnvelope([track([[1, 84, 1]])], 4);
    expect(envelopeAt(env, 1)).toBeGreaterThan(0.5);
  });
});

describe('audioBassEnvelope', () => {
  it('follows a 55 Hz tone but not a 4 kHz one', () => {
    const rate = 8000;
    const signal = new Float32Array(rate * 2);
    for (let i = 0; i < rate; i++) signal[i] = Math.sin((2 * Math.PI * 4000 * i) / rate); // treble first second
    for (let i = rate; i < rate * 2; i++) signal[i] = 0.5 * Math.sin((2 * Math.PI * 55 * i) / rate); // bass second
    const env = audioBassEnvelope([signal], rate);
    expect(env.length).toBe(2 * ENV_RATE);
    expect(envelopeAt(env, 1.5)).toBeGreaterThan(0.8);
    expect(envelopeAt(env, 0.5)).toBeLessThan(0.1);
  });
});

describe('beat helpers', () => {
  it('beatStep lands on whole steps and holds between hits', () => {
    expect(beatStep(3)).toBeCloseTo(3, 5);
    expect(beatStep(3.5)).toBeCloseTo(4, 5);
    expect(beatStep(3.9)).toBeCloseTo(4, 5);
    expect(beatStep(3.2)).toBeGreaterThan(3.5);
  });

  it('beatPulse peaks on the beat and decays', () => {
    expect(beatPulse(2)).toBe(1);
    expect(beatPulse(2.5)).toBeLessThan(0.1);
  });

  it('beatKick peaks after a smooth rise and never jumps, even across the beat', () => {
    expect(beatKick(3.15)).toBeCloseTo(1, 6);
    expect(beatKick(3.6)).toBeLessThan(0.2);
    for (let b = 0; b < 4; b += 0.001) expect(Math.abs(beatKick(b + 0.001) - beatKick(b))).toBeLessThan(0.03);
  });
});
