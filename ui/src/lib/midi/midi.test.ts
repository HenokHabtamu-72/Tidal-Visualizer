import { describe, expect, it } from 'vitest';
import * as ToneMidi from '@tonejs/midi';
import { MidiParseError, parseMidiBuffer, suggestLayerName } from './parseMidi';
import { displayPitchRange, forEachNoteInWindow, pitchRanges, retime, summarizeTempo } from './timeline';
import type { NoteTrack } from '../../types';

const Midi: typeof ToneMidi.Midi = ToneMidi.Midi ?? (ToneMidi as unknown as { default: typeof ToneMidi }).default.Midi;

type N = [midi: number, ticks: number, durationTicks: number, velocity: number];

function makeMidi(opts: { bpm?: number | null; notes?: N[]; trackName?: string } = {}): ArrayBuffer {
  const { bpm = 120, notes = [[60, 0, 480, 0.8]], trackName = 'Lead' } = opts;
  const m = new Midi();
  if (bpm) m.header.setTempo(bpm);
  const t = m.addTrack();
  t.name = trackName;
  for (const [midi, ticks, durationTicks, velocity] of notes) t.addNote({ midi, ticks, durationTicks, velocity });
  const bytes = m.toArray();
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

const THREE_NOTES: N[] = [
  [60, 0, 480, 0.8],
  [64, 480, 960, 0.5],
  [67, 960, 480, 1],
];

describe('parseMidiBuffer', () => {
  it('reads pitch, timing, duration, velocity, tempo and tracks', () => {
    const { info, notes } = parseMidiBuffer(makeMidi({ notes: THREE_NOTES }), 'a.mid');
    expect(info.noteCount).toBe(3);
    expect(info.ppq).toBe(480);
    expect(info.tempos.map((t) => Math.round(t.bpm))).toEqual([120]);
    expect([info.pitchMin, info.pitchMax]).toEqual([60, 67]);
    expect(info.duration).toBeCloseTo(1.5, 5); // the 1 s note starting at 0.5 s
    expect(notes.map((n) => n.time)).toEqual([0, 0.5, 1]);
    expect(notes[1].duration).toBeCloseTo(1, 5);
    expect(notes[0].velocity).toBeCloseTo(0.8, 1);
    expect(info.tracks.find((t) => t.noteCount > 0)?.name).toBe('Lead');
    expect(suggestLayerName(info)).toBe('Lead');
  });

  it('rejects empty, non-MIDI, corrupted and note-less files with readable errors', () => {
    expect(() => parseMidiBuffer(new ArrayBuffer(0), 'x.mid')).toThrow(/empty/);
    expect(() => parseMidiBuffer(new TextEncoder().encode('hello world').buffer as ArrayBuffer, 'x.mid')).toThrow(/MThd/);
    expect(() => parseMidiBuffer(makeMidi().slice(0, 20), 'x.mid')).toThrow(MidiParseError);
    expect(() => parseMidiBuffer(makeMidi({ notes: [] }), 'x.mid')).toThrow(/no notes/);
  });
});

describe('tempo handling', () => {
  const at120 = parseMidiBuffer(makeMidi({ bpm: 120, notes: THREE_NOTES }), 'a.mid');
  const at96 = parseMidiBuffer(makeMidi({ bpm: 96, notes: THREE_NOTES }), 'b.mid');
  const noTempo = parseMidiBuffer(makeMidi({ bpm: null, notes: THREE_NOTES }), 'c.mid');

  it('keeps file timing, or re-times from ticks at a common BPM', () => {
    expect(retime(at96, 'file', 120).start[1]).toBeCloseTo(60 / 96, 5);
    const common = retime(at96, 'common', 60);
    expect(common.start[1]).toBeCloseTo(1, 5);
    expect(common.end[1] - common.start[1]).toBeCloseTo(2, 5);
    expect(common.duration).toBeCloseTo(3, 5);
  });

  it('flags conflicting and missing tempo metadata', () => {
    const s = summarizeTempo([at120, at96, null, noTempo].map((m) => m?.info ?? null));
    expect(s.conflict).toBe(true);
    expect(s.missing).toEqual([false, false, false, true]);
    expect(summarizeTempo([at120.info, at96.info, at96.info, null]).suggested).toBe(96);
    expect(summarizeTempo([at96.info, at96.info, null, null]).conflict).toBe(false);
  });
});

describe('pitch ranges', () => {
  it('pads, enforces two octaves, and can share one range across layers', () => {
    expect(displayPitchRange(60, 62)).toEqual([49, 24]);
    const t = (lo: number, hi: number) => ({ pitchMin: lo, pitchMax: hi }) as NoteTrack;
    const [a, b] = pitchRanges([t(40, 50), t(70, 90), null, null], false);
    expect(a[0]).toBeLessThan(40);
    expect(b[0] + b[1]).toBeGreaterThan(90);
    const shared = pitchRanges([t(40, 50), t(70, 90), null, null], true);
    expect(shared[0]).toEqual(shared[1]);
    expect(shared[0][0]).toBeLessThanOrEqual(38);
  });
});

describe('forEachNoteInWindow (scheduler windows)', () => {
  const track = {
    count: 4,
    start: Float32Array.from([0, 0.5, 1, 1.9]),
    end: Float32Array.from([0.4, 0.9, 1.5, 2]),
    pitch: Uint8Array.from([60, 62, 64, 65]),
    velocity: Float32Array.from([1, 1, 1, 1]),
    duration: 2,
    pitchMin: 60,
    pitchMax: 65,
  } satisfies NoteTrack;

  const collect = (loop: boolean, until: number, step: number) => {
    const out: number[] = [];
    for (let a = 0; a < until; a += step) {
      forEachNoteInWindow(track, a, Math.min(a + step, until), track.duration, loop, (_, s) => out.push(Math.round(s * 100) / 100));
    }
    return out;
  };

  it('visits every note exactly once per pass across arbitrary windows and loop wraps', () => {
    expect(collect(true, 6.1, 0.13)).toEqual([0, 0.5, 1, 1.9, 2, 2.5, 3, 3.9, 4, 4.5, 5, 5.9, 6]);
  });

  it('stops at the end when not looping', () => {
    expect(collect(false, 6.1, 0.37)).toEqual([0, 0.5, 1, 1.9]);
  });
});
