/**
 * Values shared with the plug-in (plugin/Source/TidalConstants.h). Change both together.
 *
 * Audio layers come from a song-time-indexed spectrogram: one column per 1/COLS_PER_SEC s, each
 * with BANDS log-frequency bands (two per semitone) and four channels that mirror the MIDI field:
 * R landscape, G live swell, B onsets, A traces.
 */
export const COLS_PER_SEC = 30;
export const BANDS = 240;
export const BANDS_PER_SEMITONE = 2;
/** MIDI pitch at the low edge of band 0. */
export const PITCH_MIN = 16;
/** Pitch span covered by the bands. */
export const PITCH_SPAN = BANDS / BANDS_PER_SEMITONE;
export const ENV_RATE = 100;
export const COLUMN_BYTES = BANDS * 4;

/** The part of the spectrum an audio sheet shows (27.5 Hz – 14 kHz). */
export const AUDIO_PITCH_LOW = 21;
export const AUDIO_PITCH_HIGH = 129;

export interface Packet<T> {
  json: T;
  blob: Uint8Array;
}

/** "TDL1" | u32 JSON length | JSON | padding to 4 bytes | binary blob */
export function parsePacket<T>(buffer: ArrayBuffer): Packet<T> {
  const view = new DataView(buffer);
  const magic = String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3));
  if (magic !== 'TDL1') throw new Error('bad packet');
  const length = view.getUint32(4, true);
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 8, length))) as T;
  const blobStart = Math.ceil((8 + length) / 4) * 4;
  return { json, blob: new Uint8Array(buffer, Math.min(blobStart, buffer.byteLength)) };
}

/** Builds a packet (the mock backend and tests use it). */
export function makePacket(json: unknown, blob: Uint8Array = new Uint8Array(0)): ArrayBuffer {
  const text = new TextEncoder().encode(JSON.stringify(json));
  const blobStart = Math.ceil((8 + text.length) / 4) * 4;
  const out = new Uint8Array(blobStart + blob.length);
  out.set([0x54, 0x44, 0x4c, 0x31]);
  new DataView(out.buffer).setUint32(4, text.length, true);
  out.set(text, 8);
  out.fill(0x20, 8 + text.length, blobStart);
  out.set(blob, blobStart);
  return out.buffer;
}

export function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let out = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) out += String.fromCharCode(...bytes.subarray(i, i + step));
  return btoa(out);
}

// --------------------------------------------------------------------------------------- types

export interface HostInfo {
  valid: boolean;
  playing: boolean;
  time: number;
  ppq: number;
  bpm: number;
  sigNum: number;
  sigDen: number;
  sampleRate: number;
  blockSize: number;
  looping: boolean;
  nonRealtime: boolean;
  /** Milliseconds since the host's last audio block when the packet was made (−1: never). */
  age: number;
}

export interface LiveUpdate {
  key: string;
  cols: number[];
  offset: number;
  onsets: number[];
  extent: number;
  bassStart?: number;
  bass?: number[];
}

export interface LivePacket {
  seq: number;
  reset: boolean;
  host: HostInfo;
  meters: { main: number[]; sidechain: number[]; sidechainActive: boolean };
  liveBass: number;
  sourcesVersion: number;
  audioVersion: number;
  registryVersion: number;
  uiVersion: number;
  uiWriter: number;
  mode: 'visualizer' | 'send';
  cinema: boolean;
  /** The full-screen window's page has started. */
  cinemaReady?: boolean;
  /** Bumps when your artwork or logo changes. */
  imagesVersion?: number;
  liveRecording: boolean;
  updates: LiveUpdate[];
}

export interface FieldHeader {
  key: string;
  cols: number;
  bands: number;
  rate: number;
  extent: number;
  onsets: number[];
}

export type SourceKind = 'empty' | 'midi' | 'live' | 'audio';
export type LiveInput = 'main' | 'sidechain' | 'send';

export interface LayerSource {
  kind: SourceKind;
  input: LiveInput | '';
  sendId: string;
}

export interface SendEntry {
  id: string;
  name: string;
  track: string;
}

export interface AudioSlotInfo {
  slot: number;
  status: 'empty' | 'loading' | 'ready' | 'error';
  error: string;
  path: string;
  name: string;
  offset: number;
  generation: number;
  duration: number;
  sampleRate: number;
  channels: number;
  firstSound: number;
  fileSize: number;
  columns: number;
}

export interface InitData {
  version: string;
  platform: 'windows' | 'mac' | 'linux' | 'browser';
  view: number;
  instanceId: string;
  mode: 'visualizer' | 'send';
  host: string;
  trackName: string;
  ui: string;
  uiVersion: number;
  prefs: string;
  presets: string;
  sources: LayerSource[];
  sourcesVersion: number;
  sends: SendEntry[];
  registryVersion: number;
  midi: { layer: number; name: string; size: number }[];
  /** Your artwork (slot 0) and logo (slot 1), if set. */
  images?: { slot: number; name: string; mime: string; size: number }[];
  imagesVersion?: number;
  audio: AudioSlotInfo[];
  audioVersion: number;
  exportFolder: string;
  liveSeq: number;
  constants: { colsPerSec: number; bands: number; pitchMin: number; bandsPerSemitone: number; envRate: number };
}

/** Key of the analysis feeding an audio layer. */
export function sourceKey(source: LayerSource, layer: number): string | null {
  if (source.kind === 'audio') return `stem-${layer}`;
  if (source.kind !== 'live') return null;
  if (source.input === 'main') return 'main';
  if (source.input === 'sidechain') return 'sidechain';
  return source.sendId ? `send-${source.sendId}` : null;
}

export const SOUNDTRACK_SLOT = 8;
