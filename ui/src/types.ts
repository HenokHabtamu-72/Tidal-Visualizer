/** Layers (sheets) the app can hold; how many are in use is settings.layerCount. */
export const MAX_LAYERS = 8;
export const DEFAULT_LAYER_COUNT = 4;

export type SynthKind = 'piano' | 'pad' | 'pluck' | 'bass';
export type TempoMode = 'file' | 'common';
export type ViewMode = 'full' | 'window';
export type Quality = 'auto' | 'high' | 'medium' | 'low';
/** 'ultra' is only used while rendering a video offline, where frame time does not matter. */
export type QualityLevel = Exclude<Quality, 'auto'> | 'ultra';

/** One note as read from a MIDI file. Ticks are kept so the note can be re-timed. */
export interface MidiNote {
  midi: number;
  velocity: number; // 0..1
  ticks: number;
  durationTicks: number;
  time: number; // seconds, using the file's own tempo map
  duration: number; // seconds, using the file's own tempo map
  track: number;
}

export interface TrackInfo {
  name: string;
  instrument: string;
  channel: number;
  noteCount: number;
  percussion: boolean;
}

export interface TempoInfo {
  bpm: number;
  time: number;
}

export interface MidiInfo {
  fileName: string;
  fileSize: number;
  title: string;
  ppq: number;
  duration: number; // seconds, file tempo map
  noteCount: number;
  tracks: TrackInfo[];
  /** Empty when the file carries no tempo events (120 BPM is then assumed). */
  tempos: TempoInfo[];
  timeSignature: [number, number] | null;
  pitchMin: number;
  pitchMax: number;
}

export interface ParsedMidi {
  info: MidiInfo;
  /** Sorted by ticks. */
  notes: MidiNote[];
}

/** Notes re-timed for the active tempo mode, as typed arrays sorted by start time. */
export interface NoteTrack {
  count: number;
  start: Float32Array;
  end: Float32Array;
  pitch: Uint8Array;
  velocity: Float32Array;
  /** End of the last note, seconds. */
  duration: number;
  pitchMin: number;
  pitchMax: number;
}
