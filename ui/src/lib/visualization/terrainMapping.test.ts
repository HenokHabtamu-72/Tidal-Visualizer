import { describe, expect, it } from 'vitest';
import type { NoteTrack } from '../../types';
import { buildTerrainField, noteAmplitude, writePulses } from './terrainMapping';
import type { TerrainField } from './terrainMapping';

/** [pitch, start, end, velocity] */
function track(notes: [number, number, number, number][]): NoteTrack {
  const sorted = [...notes].sort((a, b) => a[1] - b[1]);
  return {
    count: sorted.length,
    start: Float32Array.from(sorted.map((n) => n[1])),
    end: Float32Array.from(sorted.map((n) => n[2])),
    pitch: Uint8Array.from(sorted.map((n) => n[0])),
    velocity: Float32Array.from(sorted.map((n) => n[3])),
    duration: Math.max(...sorted.map((n) => n[2])),
    pitchMin: Math.min(...sorted.map((n) => n[0])),
    pitchMax: Math.max(...sorted.map((n) => n[0])),
  };
}

/** Field value of a channel (0 R landscape, 1 G sustain, 2 B onsets, 3 A traces) at a time and pitch. */
function at(f: TerrainField, channel: number, t: number, pitch: number): number {
  const c = Math.min(f.width - 1, Math.max(0, Math.round((t / f.duration) * f.width - 0.5)));
  const r = Math.min(f.height - 1, Math.max(0, Math.round(((pitch - f.pitchMin) / f.pitchSpan) * f.height - 0.5)));
  return f.data[(r * f.width + c) * 4 + channel];
}

describe('buildTerrainField', () => {
  it('raises terrain only around the note’s time and pitch', () => {
    const f = buildTerrainField(track([[60, 1, 3, 1], [84, 6, 7, 0.5]]));
    expect(at(f, 0, 2, 60)).toBeGreaterThan(0.5);
    expect(at(f, 0, 2, 72)).toBeLessThan(0.02);
    expect(at(f, 0, 4.5, 60)).toBeLessThan(0.02);
    expect(at(f, 3, 2, 60)).toBeGreaterThan(0.5); // note trace for its exact duration
    expect(at(f, 2, 1, 60)).toBeGreaterThan(at(f, 2, 2, 60)); // onset mark at the start
  });

  it('makes louder notes taller while soft notes stay visible', () => {
    const f = buildTerrainField(track([[60, 1, 2, 1], [60, 5, 6, 0.25]]));
    const loud = at(f, 0, 1.5, 60);
    const soft = at(f, 0, 5.5, 60);
    expect(loud).toBeGreaterThan(soft * 1.5);
    expect(soft).toBeGreaterThan(0.15);
    expect(noteAmplitude(0)).toBeCloseTo(0.3);
    expect(noteAmplitude(1)).toBeCloseTo(1);
  });

  it('turns long notes into extended ridges and short notes into compact bumps', () => {
    const f = buildTerrainField(track([[60, 1, 1.1, 1], [72, 5, 9, 1]]));
    const span = (pitch: number) => {
      let n = 0;
      for (let t = 0; t < f.duration; t += 0.05) if (at(f, 0, t, pitch) > 0.3) n++;
      return n * 0.05;
    };
    expect(span(72)).toBeGreaterThan(3.5);
    expect(span(60)).toBeLessThan(1);
  });

  it('joins chord tones into one connected landscape, but not distant pitches', () => {
    const close = buildTerrainField(track([[60, 1, 3, 0.8], [63, 1, 3, 0.8]]));
    expect(at(close, 0, 2, 61.5)).toBeGreaterThan(0.3);
    const far = buildTerrainField(track([[60, 1, 3, 0.8], [72, 1, 3, 0.8]]));
    expect(at(far, 0, 2, 66)).toBeLessThan(0.05);
  });

  it('fades the sustain envelope after the note ends', () => {
    const f = buildTerrainField(track([[60, 1, 3, 1]]));
    expect(at(f, 1, 4.2, 60)).toBeLessThan(0.1 * at(f, 1, 2, 60));
  });
});

describe('writePulses', () => {
  const t = track([[60, 0, 0.5, 1], [64, 1, 1.5, 1], [67, 2, 2.5, 0.5], [72, 9.5, 9.9, 1]]);
  const base = { mode: 'full' as const, viewStart: 0, viewSpan: 10, virtualTime: 2.5, loopDuration: 0, wrapped: false, pitchMin: 60, pitchSpan: 12 };

  it('returns recent onsets newest first, positioned on the sheet', () => {
    const out = new Float32Array(32 * 4);
    const n = writePulses(t, { ...base, songTime: 2.5 }, out, 32);
    expect(n).toBe(2); // the onset at 0 s is older than the pulse lifetime
    expect(Array.from(out.slice(0, 4))).toEqual([expect.closeTo(0.2, 5), expect.closeTo(7 / 12, 5), 0.5, expect.any(Number)]);
    expect(out[4]).toBeCloseTo(0.1);
    expect(out[6]).toBeCloseTo(1.5);
  });

  it('keeps rippling the previous pass across a loop wrap', () => {
    const out = new Float32Array(32 * 4);
    const n = writePulses(t, { ...base, songTime: 0.3, virtualTime: 10.3, loopDuration: 10, wrapped: true }, out, 32);
    expect(n).toBe(2);
    expect(out[2]).toBeCloseTo(0.3); // onset at 0 in this pass
    expect(out[6]).toBeCloseTo(0.8); // onset at 9.5 s in the previous pass
  });
});
