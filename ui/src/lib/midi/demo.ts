// Explicit .ts extension so `scripts/make-samples.ts` can run this file directly under Node.
import type { MidiNote, ParsedMidi } from '../../types.ts';

/**
 * A small generative piece (D dorian, four parts) used for the built-in demo and the sample files.
 * It produces real note data that flows through the same pipeline as uploaded MIDI.
 */
export interface DemoOptions {
  seed?: number;
  bpm?: number;
  transpose?: number;
}

const PPQ = 480;

interface Chord {
  root: number;
  pad: number[];
  pcs: number[];
}

const DM9: Chord = { root: 38, pad: [53, 57, 60, 64], pcs: [2, 5, 9, 0, 4] };
const BBMAJ9: Chord = { root: 34, pad: [50, 53, 57, 60], pcs: [10, 2, 5, 9, 0] };
const GM9: Chord = { root: 31, pad: [46, 50, 53, 57], pcs: [7, 10, 2, 5, 9] };
const ASUS4: Chord = { root: 33, pad: [45, 50, 52, 55], pcs: [9, 2, 4, 7] };
const A7: Chord = { root: 33, pad: [45, 49, 52, 55], pcs: [9, 1, 4, 7] };

/** Eight-bar cycle as [chord, bars]. */
const CYCLE: [Chord, number][] = [
  [DM9, 2],
  [BBMAJ9, 2],
  [GM9, 2],
  [ASUS4, 1],
  [A7, 1],
];
const CYCLES = 4;
const DORIAN = [2, 4, 5, 7, 9, 11, 0];

const PHRASES = [
  [1, 0.5, 0.5, 1, 1, 2, -2],
  [1.5, 0.5, 1, 1, 0.5, 0.5, 3],
  [-1, 0.5, 0.5, 1, 1, 1, 3],
  [2, 1, 1, 0.5, 0.5, 0.5, 0.5, 2],
  [0.5, 0.5, 0.5, 0.5, 1, 1, 1, 3],
];
const DENSE_PHRASES = [
  [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 1, 0.5, 0.5, 1, 2],
  [0.75, 0.25, 0.5, 0.5, 1, 0.5, 0.5, 0.5, 0.5, 3],
];

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function chordAtBar(bar: number): Chord {
  let b = bar % 8;
  for (const [chord, bars] of CYCLE) {
    if (b < bars) return chord;
    b -= bars;
  }
  return DM9;
}

/** All pitches in [lo, hi] whose pitch class is in `pcs`. */
function pitchesIn(pcs: number[], lo: number, hi: number): number[] {
  const out: number[] = [];
  for (let p = lo; p <= hi; p++) if (pcs.includes(p % 12)) out.push(p);
  return out;
}

function nearest(pool: number[], target: number): number {
  return pool.reduce((best, p) => (Math.abs(p - target) < Math.abs(best - target) ? p : best), pool[0]);
}

export function createDemoSession(opts: DemoOptions = {}): ParsedMidi[] {
  const rand = mulberry32(opts.seed ?? 7);
  const bpm = opts.bpm ?? 84;
  const tr = opts.transpose ?? 0;
  const spb = 60 / bpm;
  const totalBars = CYCLES * 8 + 2;

  const parts: MidiNote[][] = [[], [], [], []];
  const add = (part: number, midi: number, beat: number, beats: number, velocity: number) => {
    const m = Math.max(0, Math.min(127, Math.round(midi + tr)));
    parts[part].push({
      midi: m,
      velocity: Math.max(0.05, Math.min(1, velocity)),
      ticks: Math.round(beat * PPQ),
      durationTicks: Math.round(beats * PPQ),
      time: beat * spb,
      duration: beats * spb,
      track: 0,
    });
  };
  const jitter = (amount: number) => (rand() - 0.5) * 2 * amount;

  // --- Part 2: pad chords (long sustains → plateaus) ---
  for (let bar = 0; bar < CYCLES * 8; ) {
    const chord = chordAtBar(bar);
    const bars = bar % 8 >= 6 ? 1 : 2;
    const cyc = Math.floor(bar / 8);
    const vel = [0.42, 0.55, 0.72, 0.5][cyc];
    const voices = cyc === 2 ? [...chord.pad, chord.pad[1] + 12] : chord.pad;
    voices.forEach((p, i) => add(1, p, bar * 4 + i * 0.04, bars * 4 - 0.1, vel + jitter(0.05)));
    bar += bars;
  }
  [50, ...DM9.pad, 69].forEach((p, i) => add(1, p, CYCLES * 32 + i * 0.06, 8, 0.48));

  // --- Part 4: bass ---
  for (let bar = 0; bar < CYCLES * 8; bar++) {
    const chord = chordAtBar(bar);
    const cyc = Math.floor(bar / 8);
    const r = chord.root;
    const b0 = bar * 4;
    if (cyc === 0 || (cyc === 3 && bar >= 30)) {
      if (bar % 8 >= 6 || bar % 2 === 0) add(3, r, b0, bar % 8 >= 6 ? 3.9 : 7.9, 0.62 + jitter(0.05));
    } else if (cyc === 2) {
      add(3, r, b0, 1.4, 0.92);
      add(3, r + 12, b0 + 1.5, 0.45, 0.7 + jitter(0.08));
      add(3, r, b0 + 2, 0.9, 0.85);
      add(3, r + 7, b0 + 3, 0.45, 0.75 + jitter(0.08));
      add(3, r + 12, b0 + 3.5, 0.42, 0.68 + jitter(0.08));
    } else {
      const soft = cyc === 3 ? 0.12 : 0;
      add(3, r, b0, 1.75, 0.8 - soft);
      add(3, r, b0 + 2, 0.95, 0.66 - soft + jitter(0.05));
      add(3, r + 7, b0 + 3, 0.9, 0.6 - soft + jitter(0.05));
    }
  }
  add(3, 38, CYCLES * 32, 8, 0.7);
  add(3, 26, CYCLES * 32, 8, 0.55);

  // --- Part 3: arpeggios (dense, short notes) ---
  for (let bar = 0; bar < CYCLES * 8; bar++) {
    const cyc = Math.floor(bar / 8);
    if (cyc === 0 && bar < 4) continue;
    const pool = pitchesIn(chordAtBar(bar).pcs, 62, 93);
    const step = cyc === 2 ? 0.25 : cyc === 3 && bar >= 28 ? 1 : 0.5;
    const n = Math.round(4 / step);
    const span = cyc === 2 ? Math.min(pool.length, 10) : Math.min(pool.length, 6);
    for (let k = 0; k < n; k++) {
      const phase = k % (2 * span - 2);
      const idx = phase < span ? phase : 2 * span - 2 - phase;
      const accent = k % (n / 4) === 0 ? 0.12 : 0;
      const base = [0.34, 0.5, 0.62, 0.42][cyc] - (cyc === 3 ? (bar - 24) * 0.025 : 0);
      add(2, pool[idx + (cyc === 2 && bar % 2 ? 2 : 0)] ?? pool[idx], bar * 4 + k * step, step * 0.92, base + accent + jitter(0.06));
    }
  }
  pitchesIn(DM9.pcs, 62, 81).forEach((p, i) => add(2, p, CYCLES * 32 + i, 1.6, 0.4 - i * 0.03));

  // --- Part 1: melody (phrased random walk over D dorian, chord tones on strong beats) ---
  const ranges: [number, number][] = [
    [62, 72],
    [62, 77],
    [69, 86],
    [62, 74],
  ];
  let prev = 69;
  for (let bar = 0; bar < CYCLES * 8; bar += 2) {
    const cyc = Math.floor(bar / 8);
    if (cyc === 0 && bar < 4) continue;
    const [lo, hi] = ranges[cyc];
    const scale = pitchesIn(DORIAN, lo, hi);
    const phrase =
      cyc === 0
        ? [2, 2, 4]
        : cyc === 2 && rand() < 0.6
          ? DENSE_PHRASES[Math.floor(rand() * DENSE_PHRASES.length)]
          : PHRASES[Math.floor(rand() * PHRASES.length)];
    let beat = bar * 4;
    phrase.forEach((len, i) => {
      if (len < 0) {
        beat -= len;
        return;
      }
      const strong = beat % 1 === 0 && beat % 2 === 0;
      const chordTones = pitchesIn(chordAtBar(Math.floor(beat / 4)).pcs, lo, hi);
      let target = prev + Math.round(jitter(2.4)) + (i === phrase.length - 1 ? -1 : 0);
      target = Math.max(lo, Math.min(hi, target));
      const pitch = nearest(strong && chordTones.length ? chordTones : scale, target);
      prev = pitch;
      const vel = [0.48, 0.62, 0.8, 0.52][cyc] + (strong ? 0.07 : 0) + jitter(0.07);
      add(0, pitch, beat, len * 0.92, vel);
      beat += len;
    });
  }
  add(0, 74, CYCLES * 32 + 0.5, 6.5, 0.5);

  const names = ['Melody', 'Pads', 'Arpeggio', 'Bass'];
  const instruments = ['electric piano', 'pad 2 (warm)', 'harp', 'synth bass 1'];
  const end = (totalBars * 4) * spb;
  return parts.map((notes, i) => {
    notes.sort((a, b) => a.ticks - b.ticks || a.midi - b.midi);
    const pitches = notes.map((n) => n.midi);
    return {
      notes,
      info: {
        fileName: `Demo · ${names[i]}`,
        fileSize: 0,
        title: names[i],
        ppq: PPQ,
        duration: Math.min(end, Math.max(...notes.map((n) => n.time + n.duration))),
        noteCount: notes.length,
        tracks: [{ name: names[i], instrument: instruments[i], channel: i, noteCount: notes.length, percussion: false }],
        tempos: [{ bpm, time: 0 }],
        timeSignature: [4, 4],
        pitchMin: Math.min(...pitches),
        pitchMax: Math.max(...pitches),
      },
    };
  });
}
