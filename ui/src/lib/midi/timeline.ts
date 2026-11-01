import type { MidiInfo, NoteTrack, ParsedMidi, TempoMode } from '../../types';

/** Notes shorter than this still get an audible/visible body. */
export const MIN_NOTE_SEC = 0.04;
const MIN_PITCH_SPAN = 24;

/**
 * Converts parsed notes into typed arrays for the active tempo mode.
 * 'file' keeps each file's own tempo map; 'common' re-times every note from ticks at `masterBpm`.
 */
export function retime(midi: ParsedMidi, mode: TempoMode, masterBpm: number): NoteTrack {
  const { notes, info } = midi;
  const n = notes.length;
  const start = new Float32Array(n);
  const end = new Float32Array(n);
  const pitch = new Uint8Array(n);
  const velocity = new Float32Array(n);
  const secPerTick = 60 / (masterBpm * info.ppq);
  let duration = 0;
  for (let i = 0; i < n; i++) {
    const note = notes[i];
    const s = mode === 'common' ? note.ticks * secPerTick : note.time;
    const d = mode === 'common' ? note.durationTicks * secPerTick : note.duration;
    start[i] = s;
    end[i] = s + Math.max(d, MIN_NOTE_SEC);
    pitch[i] = note.midi;
    velocity[i] = note.velocity;
    duration = Math.max(duration, end[i]);
  }
  // Sorted by ticks, and both tempo modes are monotonic in ticks, so `start` is already sorted.
  return { count: n, start, end, pitch, velocity, duration, pitchMin: info.pitchMin, pitchMax: info.pitchMax };
}

/** First index whose value is >= x (arr sorted ascending). */
export function lowerBound(arr: ArrayLike<number>, x: number): number {
  let lo = 0;
  let hi = arr.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (arr[mid] < x) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/**
 * Calls `fn(noteIndex, virtualStart)` for every note starting inside the unwrapped window [a, b).
 * Windows split at loop boundaries, so contiguous windows visit each note exactly once per pass.
 */
export function forEachNoteInWindow(
  track: NoteTrack,
  a: number,
  b: number,
  duration: number,
  loop: boolean,
  fn: (index: number, virtualStart: number) => void,
): void {
  let t = a;
  while (t < b) {
    const pass = Math.floor(t / duration);
    if (!loop && pass > 0) return;
    const base = pass * duration;
    const segEnd = Math.min(b, base + duration);
    for (let n = lowerBound(track.start, t - base); n < track.count && track.start[n] < segEnd - base; n++) {
      fn(n, base + track.start[n]);
    }
    t = segEnd;
  }
}

export function initialBpm(info: MidiInfo): number {
  return info.tempos[0]?.bpm ?? 120;
}

export interface TempoSummary {
  /** Initial BPM per loaded file (null = no file in that slot). */
  bpms: (number | null)[];
  /** Files that carry no tempo event at all (120 BPM assumed). */
  missing: boolean[];
  /** Files with tempo changes after the start. */
  variable: boolean[];
  conflict: boolean;
  /** Sensible master tempo: the most common explicit initial tempo. */
  suggested: number;
}

export function summarizeTempo(infos: (MidiInfo | null)[]): TempoSummary {
  const bpms = infos.map((i) => (i ? round2(initialBpm(i)) : null));
  const missing = infos.map((i) => !!i && i.tempos.length === 0);
  const variable = infos.map((i) => !!i && new Set(i.tempos.map((t) => round2(t.bpm))).size > 1);
  const distinct = new Set(bpms.filter((b): b is number => b !== null));
  const counts = new Map<number, number>();
  infos.forEach((info, i) => {
    if (info && !missing[i]) counts.set(bpms[i]!, (counts.get(bpms[i]!) ?? 0) + 1);
  });
  let suggested = 120;
  let best = 0;
  for (const [bpm, c] of counts) if (c > best) [suggested, best] = [bpm, c];
  return { bpms, missing, variable, conflict: distinct.size > 1, suggested };
}

/** Display pitch range [min, span] — padded, at least two octaves, clamped to MIDI. */
export function displayPitchRange(min: number, max: number): [number, number] {
  let lo = min - 2;
  let hi = max + 2;
  if (hi - lo < MIN_PITCH_SPAN) {
    const mid = (lo + hi) / 2;
    lo = mid - MIN_PITCH_SPAN / 2;
    hi = mid + MIN_PITCH_SPAN / 2;
  }
  lo = Math.max(0, lo);
  hi = Math.min(127, Math.max(hi, lo + MIN_PITCH_SPAN));
  return [lo, hi - lo];
}

/** Per-layer display ranges; with `shared` every layer uses the union so pitches line up across sheets. */
export function pitchRanges(tracks: (NoteTrack | null)[], shared: boolean): [number, number][] {
  const loaded = tracks.filter((t): t is NoteTrack => !!t);
  const union = loaded.length
    ? displayPitchRange(Math.min(...loaded.map((t) => t.pitchMin)), Math.max(...loaded.map((t) => t.pitchMax)))
    : displayPitchRange(48, 72);
  return tracks.map((t) => (t && !shared ? displayPitchRange(t.pitchMin, t.pitchMax) : union));
}

function round2(x: number) {
  return Math.round(x * 100) / 100;
}
