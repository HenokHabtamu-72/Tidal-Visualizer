import type { Backend } from './backend';
import { BANDS, BANDS_PER_SEMITONE, COLS_PER_SEC, COLUMN_BYTES, ENV_RATE, PITCH_MIN, base64ToBytes, bytesToBase64, makePacket, parsePacket } from './protocol';
import type { AudioSlotInfo, FieldHeader, InitData, LayerSource, LivePacket, SendEntry } from './protocol';
import { downloadBlob } from '../export/capture';

/**
 * A simulated session for running the UI in a normal browser (development, tests, screenshots):
 * a DAW transport at 124 BPM, this track (a mix) and four Send tracks, whose spectrograms are
 * generated here the way the plug-in analyses audio. Files save as browser downloads.
 *
 * URL options: ?mock=live (captures build up as the song plays; default), ?mock=captured (the whole
 * song recorded), ?mock=empty (a fresh instance); &t=SECONDS starts the DAW there; &stopped.
 */

const BPM = 124;
const SONG = 96; // seconds
const SENDS: SendEntry[] = [
  { id: 'drums', name: 'Drums', track: 'Drums' },
  { id: 'bass', name: 'Bass', track: 'Bass' },
  { id: 'keys', name: 'Keys', track: 'Keys' },
  { id: 'vocals', name: 'Vocals', track: 'Vocals' },
];
const PARTS = ['drums', 'bass', 'keys', 'vocals'] as const;
type Part = (typeof PARTS)[number];

const params = new URLSearchParams(location.search);
const scenario = params.get('mock') ?? 'live';

// ------------------------------------------------------------------------------- the song

const CHORDS = [
  [45, 48, 52], // Am
  [41, 45, 48], // F
  [48, 52, 55], // C
  [43, 47, 50], // G
];
const MELODY = [76, 74, 72, 74, 76, 79, 76, 72, 69, 72, 74, 76, 74, 72, 71, 72];

const bandOf = (pitch: number) => (pitch - PITCH_MIN) * BANDS_PER_SEMITONE - 0.5;

function addTone(levels: Float32Array, pitch: number, amp: number, width = 0.6) {
  const c = bandOf(pitch);
  const w = width * BANDS_PER_SEMITONE;
  for (let b = Math.max(0, Math.floor(c - 4 * w)); b < Math.min(BANDS, Math.ceil(c + 4 * w)); b++) {
    const d = (b - c) / w;
    levels[b] = Math.max(levels[b], amp * Math.exp(-0.5 * d * d));
  }
}

function addNoise(levels: Float32Array, lo: number, hi: number, amp: number, seed: number) {
  for (let b = Math.max(0, Math.floor(bandOf(lo))); b < Math.min(BANDS, Math.ceil(bandOf(hi))); b++) {
    const jitter = 0.75 + 0.25 * Math.sin(b * 12.9898 + seed * 78.233);
    const edge = Math.min(1, (b - bandOf(lo)) / 6, (bandOf(hi) - b) / 6);
    levels[b] = Math.max(levels[b], amp * jitter * Math.max(0, edge));
  }
}

/** Band levels (0–1) of one part at time t. */
function partLevels(part: Part, t: number, out: Float32Array) {
  out.fill(0);
  const beat = (t * BPM) / 60;
  const bar = Math.floor(beat / 4);
  const inBeat = beat - Math.floor(beat);
  const sec = 60 / BPM;
  const chord = CHORDS[bar % 4];
  const section = Math.floor(bar / 8) % 3; // verse / build / drop
  if (part === 'drums') {
    const kick = Math.exp((-inBeat * sec) / 0.11);
    addTone(out, 31 - 6 * (1 - kick), 0.95 * kick, 1.8);
    addNoise(out, 90, 112, 0.35 * Math.exp((-inBeat * sec) / 0.012), beat);
    const backbeat = Math.floor(beat) % 2 === 1 ? Math.exp((-inBeat * sec) / 0.15) : 0;
    addTone(out, 55, 0.7 * backbeat, 1.2);
    addNoise(out, 68, 110, 0.6 * backbeat, beat * 3);
    const eighth = (beat * 2) % 1;
    const hat = Math.exp((-eighth * sec) / 2 / 0.045) * (Math.floor(beat * 2) % 2 ? 0.75 : 0.45);
    addNoise(out, 112, 131, section === 0 ? hat * 0.6 : hat, beat * 7);
  } else if (part === 'bass') {
    const root = chord[0] - 12;
    const pluck = 0.55 + 0.45 * Math.exp((-inBeat * sec) / 0.25);
    const note = section === 2 && Math.floor(beat * 2) % 2 ? root + 12 : root;
    addTone(out, note, 0.9 * pluck);
    addTone(out, note + 12, 0.62 * pluck);
    addTone(out, note + 19, 0.45 * pluck);
    addTone(out, note + 24, 0.3 * pluck);
  } else if (part === 'keys') {
    const swell = 0.6 + 0.25 * Math.sin((beat / 4) * Math.PI * 2) ** 2;
    for (const p of chord) {
      addTone(out, p + 12, 0.7 * swell);
      addTone(out, p + 24, 0.48 * swell);
      addTone(out, p + 31, 0.3 * swell);
    }
  } else {
    if (section === 0 && bar % 8 < 4) return;
    const step = Math.floor(beat * 2);
    const note = MELODY[step % MELODY.length];
    const env = Math.exp((-((beat * 2) % 1) * sec) / 2 / 0.35);
    if ((step + bar) % 5 === 3) return;
    const vibrato = 0.2 * Math.sin(t * 2 * Math.PI * 5.5);
    addTone(out, note + vibrato, 0.85 * (0.5 + 0.5 * env));
    addTone(out, note + 12 + vibrato, 0.55 * (0.5 + 0.5 * env));
    addTone(out, note + 19 + vibrato, 0.36 * env);
    addNoise(out, 100, 118, 0.18 * env, step);
  }
}

interface MockField {
  cols: number;
  data: Uint8Array;
  onsets: number[];
}

/** Turns band levels over time into the plug-in's four channels (as SpectralAnalyzer does). */
function buildField(levelsAt: (t: number, out: Float32Array) => void, seconds: number): MockField {
  const cols = Math.ceil(seconds * COLS_PER_SEC);
  const data = new Uint8Array(cols * COLUMN_BYTES);
  const level = new Float32Array(BANDS);
  const prev = new Float32Array(BANDS);
  const land = new Float32Array(BANDS);
  const live = new Float32Array(BANDS);
  const onsets: number[] = [];
  let lastOnset = -10;
  const fluxHistory: number[] = [];
  for (let c = 0; c < cols; c++) {
    levelsAt(c / COLS_PER_SEC, level);
    let flux = 0;
    let best = 0;
    let bestBand = 0;
    for (let b = 0; b < BANDS; b++) {
      const v = level[b];
      land[b] += (v - land[b]) * (v > land[b] ? 0.6 : 0.16);
      live[b] += (v - live[b]) * (v > live[b] ? 0.95 : 0.5);
      const rise = v - prev[b];
      flux += Math.max(0, rise);
      if (rise > best) {
        best = rise;
        bestBand = b;
      }
    }
    flux /= BANDS;
    const mean = fluxHistory.length ? fluxHistory.reduce((a, x) => a + x, 0) / fluxHistory.length : 0;
    fluxHistory.push(flux);
    if (fluxHistory.length > 48) fluxHistory.shift();
    if (flux > mean * 1.6 + 0.006 && c - lastOnset >= 3) {
      onsets.push(c / COLS_PER_SEC, PITCH_MIN + (bestBand + 0.5) / BANDS_PER_SEMITONE, Math.min(1, Math.max(0.15, (flux - mean) / (mean * 2 + 0.02))));
      lastOnset = c;
    }
    const row = c * COLUMN_BYTES;
    for (let b = 0; b < BANDS; b++) {
      const at = (k: number) => land[Math.max(0, Math.min(BANDS - 1, k))];
      const blurred = (at(b - 2) + 4 * at(b - 1) + 6 * at(b) + 4 * at(b + 1) + at(b + 2)) / 16;
      const v = level[b];
      const peak = b > 1 && b < BANDS - 2 && v > 0.22 && v >= level[b - 1] && v >= level[b + 1] && v >= level[b - 2] && v >= level[b + 2];
      data[row + b * 4] = Math.round(Math.min(1, blurred) * 255);
      data[row + b * 4 + 1] = Math.round(Math.min(1, live[b]) * 255);
      data[row + b * 4 + 2] = Math.round(Math.min(1, Math.max(0, (v - prev[b]) * 4)) * 255);
      data[row + b * 4 + 3] = peak ? Math.round(Math.min(1, 0.35 + v) * 255) : 0;
    }
    prev.set(level);
  }
  return { cols, data, onsets };
}

const tmp = new Float32Array(BANDS);
const partFields = new Map<string, MockField>();

/** ?fields=real: fields made by the plug-in's own analyser (tidal_analyse) from real audio, in public/mock/. */
async function preloadRealFields() {
  if (params.get('fields') !== 'real') return;
  const files: [string, string][] = [['main', 'mix'], ['send-drums', 'drums'], ['send-bass', 'bass'], ['send-keys', 'keys'], ['send-vocals', 'vocals']];
  await Promise.all(
    files.map(async ([key, name]) => {
      const res = await fetch(`mock/${name}.tdlf`);
      if (!res.ok) return;
      const { json, blob } = parsePacket<FieldHeader>(await res.arrayBuffer());
      partFields.set(key, { cols: json.cols, data: blob.slice(0, json.cols * COLUMN_BYTES), onsets: json.onsets });
    }),
  );
}
const realFields = preloadRealFields();

function fieldFor(key: string): MockField | null {
  let f = partFields.get(key);
  if (f) return f;
  if (key === 'main') {
    f = buildField((t, out) => {
      out.fill(0);
      for (const p of PARTS) {
        partLevels(p, t, tmp);
        for (let b = 0; b < BANDS; b++) out[b] = Math.min(1, Math.max(out[b], tmp[b] * 0.92));
      }
    }, SONG);
  } else if (key.startsWith('send-') && PARTS.includes(key.slice(5) as Part)) {
    const part = key.slice(5) as Part;
    f = buildField((t, out) => partLevels(part, t, out), SONG);
  } else {
    return null;
  }
  partFields.set(key, f);
  return f;
}

/** A crude rendition of the song as audio (for testing exports and live recordings). */
function songSample(t: number): number {
  const beat = (t * BPM) / 60;
  const inBeat = beat - Math.floor(beat);
  const sec = 60 / BPM;
  const chord = CHORDS[Math.floor(beat / 4) % 4];
  const f = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
  const kickT = inBeat * sec;
  let s = 0.5 * Math.sin(2 * Math.PI * (50 * kickT + 60 * (1 - Math.exp(-kickT / 0.03)) * 0.03)) * Math.exp(-kickT / 0.12);
  s += 0.18 * Math.sin(2 * Math.PI * f(chord[0] - 12) * t);
  for (const p of chord) s += 0.05 * Math.sin(2 * Math.PI * f(p + 12) * t);
  return s * 0.8;
}

// ---------------------------------------------------------------------------------- backend

export class MockBackend implements Backend {
  readonly kind = 'mock' as const;
  readonly view = 1;
  readonly selfTest = false;
  private hostStart = performance.now() - Number(params.get('t') ?? 0) * 1000;
  private playing = !params.has('stopped');
  private stoppedAt = Number(params.get('t') ?? 0);
  private seq = 0;
  private revealed = new Map<string, number>();
  private sources: LayerSource[];
  private sourcesVersion = 1;
  private midi = new Map<number, { name: string; bytes: Uint8Array }>();
  private images = new Map<number, { name: string; mime: string; bytes: Uint8Array }>();
  private imagesVersion = 1;
  private uploads = new Map<string, { name: string; bytes: Uint8Array }>();
  private audio = new Map<number, AudioSlotInfo & { buffer?: AudioBuffer }>();
  private audioVersion = 1;
  private exports = new Map<number, { name: string; chunks: { position: number; data: Uint8Array }[] }>();
  private nextId = 1;
  private liveRecStart = 0;
  private liveRecFrames = 0;
  private uiVersion = 1;

  constructor() {
    const empty: LayerSource = { kind: 'empty', input: '', sendId: '' };
    const send = (id: string): LayerSource => ({ kind: 'live', input: 'send', sendId: id });
    this.sources = Array.from({ length: 8 }, () => ({ ...empty }));
    this.sources[0] = { kind: 'live', input: 'main', sendId: '' };
    if (scenario !== 'empty') {
      this.sources[1] = send('drums');
      this.sources[2] = send('bass');
      this.sources[3] = send('keys');
    }
    if (scenario === 'captured') for (const key of ['main', ...PARTS.map((p) => `send-${p}`)]) this.revealed.set(key, Math.ceil(SONG * COLS_PER_SEC));
    (window as unknown as { __mock: MockBackend }).__mock = this;
  }

  /** Test helpers: drive the simulated DAW. */
  setHost(playing: boolean, time?: number) {
    const now = performance.now();
    if (time !== undefined) {
      this.hostStart = now - time * 1000;
      this.stoppedAt = time;
    } else if (!playing && this.playing) {
      this.stoppedAt = this.hostTime();
    } else if (playing && !this.playing) {
      this.hostStart = now - this.stoppedAt * 1000;
    }
    this.playing = playing;
  }

  private hostTime() {
    return this.playing ? ((performance.now() - this.hostStart) / 1000) % SONG : this.stoppedAt;
  }

  async fetchBinary(path: string): Promise<ArrayBuffer> {
    const parts = path.replace(/^\/?api\//, '').split('/');
    switch (parts[0]) {
      case 'live':
        return this.livePacket();
      case 'field': {
        const f = parts[1].startsWith('stem-') ? this.stemField(Number(parts[1].slice(5))) : fieldFor(parts[1]);
        const cols = f ? Math.min(f.cols, parts[1].startsWith('stem-') ? f.cols : (this.revealed.get(parts[1]) ?? 0)) : 0;
        const onsets = f ? f.onsets.filter((_, i) => f.onsets[i - (i % 3)] < cols / COLS_PER_SEC) : [];
        return makePacket({ key: parts[1], cols, bands: BANDS, rate: COLS_PER_SEC, extent: cols / COLS_PER_SEC, onsets } satisfies FieldHeader, f ? f.data.subarray(0, cols * COLUMN_BYTES) : undefined);
      }
      case 'bass': {
        if (parts[1] === 'soundtrack') return new Float32Array(this.soundtrackBass()).buffer;
        const cols = this.revealed.get('main') ?? 0;
        const f = fieldFor('main')!;
        const n = Math.floor((cols / COLS_PER_SEC) * ENV_RATE);
        const env = new Float32Array(n);
        for (let i = 0; i < n; i++) {
          const c = Math.min(f.cols - 1, Math.floor((i / ENV_RATE) * COLS_PER_SEC));
          let sum = 0;
          for (let b = 0; b < 40; b++) sum += f.data[c * COLUMN_BYTES + b * 4 + 1];
          env[i] = Math.min(1.25, (sum / 40 / 255) * 1.6);
        }
        return env.buffer;
      }
      case 'pcminfo': {
        const info =
          parts[1] === 'soundtrack'
            ? { sampleRate: this.audio.get(8)?.buffer?.sampleRate ?? 0, frames: this.audio.get(8)?.buffer?.length ?? 0 }
            : parts[1] === 'liverec'
              ? { sampleRate: 48000, frames: this.liveRecFrames || Math.floor(((performance.now() - this.liveRecStart) / 1000) * 48000 * (this.liveRecStart ? 1 : 0)) }
              : { sampleRate: 48000, frames: Math.floor(((this.revealed.get('main') ?? 0) / COLS_PER_SEC) * 48000) };
        return new TextEncoder().encode(JSON.stringify(info)).buffer as ArrayBuffer;
      }
      case 'pcm': {
        const start = Number(parts[2]);
        const count = Number(parts[3]);
        const out = new Int16Array(count * 2);
        const buffer = parts[1] === 'soundtrack' ? this.audio.get(8)?.buffer : null;
        for (let i = 0; i < count; i++) {
          let l: number;
          let r: number;
          if (buffer) {
            l = buffer.getChannelData(0)[start + i] ?? 0;
            r = buffer.getChannelData(buffer.numberOfChannels > 1 ? 1 : 0)[start + i] ?? 0;
          } else {
            l = r = songSample((start + i) / 48000);
          }
          out[i * 2] = Math.max(-32768, Math.min(32767, Math.round(l * 32767)));
          out[i * 2 + 1] = Math.max(-32768, Math.min(32767, Math.round(r * 32767)));
        }
        return out.buffer;
      }
      case 'midi': {
        const m = this.midi.get(Number(parts[1]));
        return m ? (m.bytes.slice().buffer as ArrayBuffer) : new ArrayBuffer(0);
      }
      case 'image': {
        const img = this.images.get(Number(parts[1]));
        return img ? (img.bytes.slice().buffer as ArrayBuffer) : new ArrayBuffer(0);
      }
    }
    // Static files next to the page (the bundled samples are data: URLs and never get here).
    const res = await fetch(path);
    return res.arrayBuffer();
  }

  private livePacket(): ArrayBuffer {
    const t = this.hostTime();
    const updates: LivePacket['updates'] = [];
    const blobs: Uint8Array[] = [];
    let offset = 0;
    if (this.playing && scenario !== 'captured') {
      for (const key of ['main', ...PARTS.map((p) => `send-${p}`)]) {
        const f = fieldFor(key)!;
        const target = Math.min(f.cols, Math.floor(t * COLS_PER_SEC));
        const from = this.revealed.get(key) ?? 0;
        const start = target < from ? Math.max(0, target - 2) : from; // a loop: re-record from the start
        if (target <= start) continue;
        const first = Math.max(start, target - 60);
        const cols = Array.from({ length: target - first }, (_, k) => first + k);
        this.revealed.set(key, Math.max(from, target));
        const blob = f.data.subarray(first * COLUMN_BYTES, target * COLUMN_BYTES);
        blobs.push(blob);
        const onsets = f.onsets.filter((_, i) => {
          const ot = f.onsets[i - (i % 3)];
          return ot >= first / COLS_PER_SEC && ot < target / COLS_PER_SEC;
        });
        updates.push({ key, cols, offset, onsets, extent: Math.max(from, target) / COLS_PER_SEC });
        offset += blob.length;
      }
    }
    const blob = new Uint8Array(offset);
    let at = 0;
    for (const b of blobs) {
      blob.set(b, at);
      at += b.length;
    }
    const mix = fieldFor('main')!;
    const c = Math.min(mix.cols - 1, Math.floor(t * COLS_PER_SEC));
    let level = 0;
    for (let b = 0; b < BANDS; b += 4) level = Math.max(level, mix.data[c * COLUMN_BYTES + b * 4 + 1] / 255);
    const amp = this.playing ? 0.05 + 0.6 * level * level : 0;
    const packet: LivePacket = {
      seq: ++this.seq,
      reset: false,
      host: { valid: true, playing: this.playing, time: t, ppq: (t * BPM) / 60, bpm: BPM, sigNum: 4, sigDen: 4, sampleRate: 48000, blockSize: 512, looping: false, nonRealtime: false, age: 2 },
      meters: { main: [amp * 0.7, amp * 0.68, amp, amp * 0.96], sidechain: [0, 0, 0, 0], sidechainActive: false },
      liveBass: this.playing ? Math.exp((-((t * BPM) / 60) % 1) * 4) * 0.9 : 0,
      sourcesVersion: this.sourcesVersion,
      audioVersion: this.audioVersion,
      registryVersion: 1,
      uiVersion: this.uiVersion,
      uiWriter: 1,
      mode: 'visualizer',
      cinema: false,
      imagesVersion: this.imagesVersion,
      liveRecording: this.liveRecStart > 0,
      updates,
    };
    return makePacket(packet, blob);
  }

  private stemFields = new Map<number, MockField>();
  private stemField(slot: number): MockField | null {
    return this.stemFields.get(slot) ?? null;
  }

  private soundtrackBass(): number[] {
    const buffer = this.audio.get(8)?.buffer;
    if (!buffer) return [];
    const data = buffer.getChannelData(0);
    const hop = Math.round(buffer.sampleRate / ENV_RATE);
    const out: number[] = [];
    let y1 = 0;
    let y2 = 0;
    const a = 1 - Math.exp((-2 * Math.PI * 150) / buffer.sampleRate);
    for (let w = 0; w * hop < data.length; w++) {
      let sum = 0;
      for (let i = w * hop; i < Math.min(data.length, (w + 1) * hop); i++) {
        y1 += a * (data[i] - y1);
        y2 += a * (y1 - y2);
        sum += y2 * y2;
      }
      out.push(Math.min(1.25, Math.sqrt(sum / hop) / 0.22));
    }
    return out;
  }

  async call<T>(name: string, ...args: unknown[]): Promise<T> {
    return (await this.dispatch(name, args)) as T;
  }

  private async dispatch(name: string, a: unknown[]): Promise<unknown> {
    switch (name) {
      case 'tidal_init': {
        await realFields;
        const init: InitData = {
          version: 'preview',
          platform: 'browser',
          view: 1,
          instanceId: 'preview',
          mode: 'visualizer',
          host: 'Browser preview',
          trackName: 'Master',
          ui: localStorage.getItem('tidal:mock:ui') ?? '',
          uiVersion: this.uiVersion,
          prefs: localStorage.getItem('tidal:mock:prefs') ?? '',
          presets: localStorage.getItem('tidal:mock:presets') ?? '',
          sources: this.sources,
          sourcesVersion: this.sourcesVersion,
          sends: scenario === 'empty' ? [] : SENDS,
          registryVersion: 1,
          midi: [...this.midi].map(([layer, m]) => ({ layer, name: m.name, size: m.bytes.length })),
          images: [...this.images].map(([slot, img]) => ({ slot, name: img.name, mime: img.mime, size: img.bytes.length })),
          imagesVersion: this.imagesVersion,
          audio: Array.from({ length: 9 }, (_, slot) => this.audioInfo(slot)),
          audioVersion: this.audioVersion,
          exportFolder: params.has('asplugin') ? '~/Documents/TIDAL' : 'Downloads',
          liveSeq: this.seq,
          constants: { colsPerSec: COLS_PER_SEC, bands: BANDS, pitchMin: PITCH_MIN, bandsPerSemitone: BANDS_PER_SEMITONE, envRate: ENV_RATE },
        };
        return init;
      }
      case 'tidal_setUiState':
        if (!params.has('fresh')) localStorage.setItem('tidal:mock:ui', String(a[0]));
        return true;
      case 'tidal_getUiState':
        return { ui: localStorage.getItem('tidal:mock:ui') ?? '', version: this.uiVersion };
      case 'tidal_savePrefs':
        if (!params.has('fresh')) localStorage.setItem('tidal:mock:prefs', String(a[0]));
        return true;
      case 'tidal_savePresets':
        if (!params.has('fresh')) localStorage.setItem('tidal:mock:presets', String(a[0]));
        return true;
      case 'tidal_getSources':
        return { sources: this.sources, sourcesVersion: this.sourcesVersion, sends: scenario === 'empty' ? [] : SENDS, registryVersion: 1 };
      case 'tidal_setSource': {
        const [layer, kind, input, sendId] = a as [number, LayerSource['kind'], LayerSource['input'], string];
        this.sources[layer] = { kind, input, sendId };
        if (kind === 'live' && input === 'send') this.sources.forEach((s, i) => i !== layer && s.kind === 'live' && s.input === 'send' && s.sendId === sendId && (this.sources[i] = { kind: 'empty', input: '', sendId: '' }));
        this.sourcesVersion++;
        return this.sources;
      }
      case 'tidal_setMidi':
        this.midi.set(a[0] as number, { name: a[1] as string, bytes: base64ToBytes(a[2] as string) });
        return true;
      case 'tidal_clearMidi':
        this.midi.delete(a[0] as number);
        return true;
      case 'tidal_setImage':
        this.images.set(a[0] as number, { name: a[1] as string, mime: a[2] as string, bytes: base64ToBytes(a[3] as string) });
        this.imagesVersion++;
        return true;
      case 'tidal_clearImage':
        this.images.delete(a[0] as number);
        this.imagesVersion++;
        return true;
      case 'tidal_pickFiles':
        return this.pick(a[0] as string, !!a[1]);
      case 'tidal_upload':
        return this.upload(a);
      case 'tidal_loadAudio':
        return this.loadAudio(a[0] as number, a[1] as string);
      case 'tidal_clearAudio':
        this.audio.delete(a[0] as number);
        this.stemFields.delete(a[0] as number);
        this.audioVersion++;
        return true;
      case 'tidal_setAudioOffset': {
        const info = this.audio.get(a[0] as number);
        if (info) info.offset = a[1] as number;
        return true;
      }
      case 'tidal_audioInfo':
        return this.audioInfo(a[0] as number);
      case 'tidal_clearCapture':
        this.revealed.clear();
        return true;
      case 'tidal_export':
        return this.exportOp(a);
      case 'tidal_saveFile':
        downloadBlob(new Blob([base64ToBytes(a[1] as string) as BlobPart]), a[0] as string);
        return { ok: true, path: '' };
      case 'tidal_folder':
        return { folder: 'Downloads' };
      case 'tidal_liveRecord':
        if (a[0]) {
          this.liveRecStart = performance.now();
          this.liveRecFrames = 0;
          return { ok: true };
        }
        this.liveRecFrames = Math.floor(((performance.now() - this.liveRecStart) / 1000) * 48000);
        this.liveRecStart = 0;
        return { ok: true, frames: this.liveRecFrames, sampleRate: 48000 };
      case 'tidal_setFullscreen':
        if (a[0]) void document.documentElement.requestFullscreen?.().catch(() => undefined);
        else if (document.fullscreenElement) void document.exitFullscreen();
        return true;
      case 'tidal_setMode':
        return true;
      case 'tidal_openUrl':
        window.open(String(a[0]), '_blank', 'noopener');
        return true;
      case 'tidal_log':
        console.info('[tidal]', a[0]);
        return true;
      case 'tidal_resource':
        return { mime: 'application/octet-stream', b64: bytesToBase64(new Uint8Array(await this.fetchBinary(String(a[0]).slice(1)))) };
      case 'tidal_selfTest':
        (window as unknown as { __selfTest: unknown }).__selfTest = JSON.parse(String(a[0]));
        return true;
    }
    console.warn('mock: unknown native function', name);
    return null;
  }

  private audioInfo(slot: number): AudioSlotInfo {
    const info = this.audio.get(slot);
    if (info) {
      const { buffer: _buffer, ...rest } = info;
      return rest;
    }
    return { slot, status: 'empty', error: '', path: '', name: '', offset: 0, generation: 0, duration: 0, sampleRate: 0, channels: 0, firstSound: 0, fileSize: 0, columns: 0 };
  }

  private pick(kind: string, multiple: boolean): Promise<unknown[]> {
    return new Promise((resolve) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.multiple = multiple;
      input.accept = kind === 'midi' ? '.mid,.midi' : kind === 'audio' ? 'audio/*' : kind === 'image' ? 'image/*' : '.mid,.midi,audio/*';
      input.onchange = async () => {
        const out = [];
        for (const file of Array.from(input.files ?? [])) {
          const bytes = new Uint8Array(await file.arrayBuffer());
          const isMidi = /\.midi?$/i.test(file.name);
          const isImage = file.type.startsWith('image/');
          const id = `mock-${this.nextId++}`;
          this.uploads.set(id, { name: file.name, bytes });
          out.push({ name: file.name, path: id, size: file.size, kind: isMidi ? 'midi' : isImage ? 'image' : 'audio', b64: isMidi || isImage ? bytesToBase64(bytes) : undefined });
        }
        resolve(out);
      };
      input.click();
    });
  }

  private upload(a: unknown[]) {
    const op = a[0];
    if (op === 'begin') {
      const id = this.nextId++;
      this.uploads.set(String(id), { name: String(a[1]), bytes: new Uint8Array(0) });
      return { ok: true, id };
    }
    const u = this.uploads.get(String(a[1]));
    if (!u) return { ok: false, error: 'no upload' };
    if (op === 'chunk') {
      const chunk = base64ToBytes(String(a[2]));
      const next = new Uint8Array(u.bytes.length + chunk.length);
      next.set(u.bytes);
      next.set(chunk, u.bytes.length);
      u.bytes = next;
      return { ok: true, written: next.length };
    }
    return { ok: true, path: String(a[1]) };
  }

  private async loadAudio(slot: number, path: string) {
    const u = this.uploads.get(path);
    const base: AudioSlotInfo = { ...this.audioInfo(slot), slot, status: 'loading', name: u?.name ?? path, path, generation: this.nextId++ };
    if (!u) return { ...base, status: 'error', error: 'File not found.', ok: false };
    try {
      const ctx = new OfflineAudioContext(1, 1, 48000);
      const buffer = await ctx.decodeAudioData(u.bytes.slice().buffer as ArrayBuffer);
      const info: AudioSlotInfo & { buffer: AudioBuffer } = {
        ...base,
        status: 'ready',
        duration: buffer.duration,
        sampleRate: buffer.sampleRate,
        channels: buffer.numberOfChannels,
        fileSize: u.bytes.length,
        firstSound: 0,
        columns: Math.ceil(buffer.duration * COLS_PER_SEC),
        buffer,
      };
      this.audio.set(slot, info);
      if (slot < 8) {
        // A loudness-shaped stand-in for the plug-in's analysis.
        const data = buffer.getChannelData(0);
        const hop = buffer.sampleRate / COLS_PER_SEC;
        this.stemFields.set(
          slot,
          buildField((t, out) => {
            const i0 = Math.floor(t * buffer.sampleRate);
            let sum = 0;
            for (let i = i0; i < Math.min(data.length, i0 + hop); i++) sum += data[i] * data[i];
            const rms = Math.sqrt(sum / hop);
            partLevels('keys', t, out);
            for (let b = 0; b < BANDS; b++) out[b] *= Math.min(1, rms * 4);
          }, buffer.duration),
        );
      }
      this.audioVersion++;
      return this.audioInfo(slot);
    } catch {
      const info = { ...base, status: 'error' as const, error: `Can't read “${base.name}”.` };
      this.audio.set(slot, info);
      return { ...info, ok: false };
    }
  }

  private exportOp(a: unknown[]) {
    const op = a[0];
    if (op === 'begin') {
      const id = this.nextId++;
      this.exports.set(id, { name: String(a[1]), chunks: [] });
      return { ok: true, id, path: String(a[1]) };
    }
    const e = this.exports.get(a[1] as number);
    if (!e) return { ok: false, error: 'no export' };
    if (op === 'write') {
      e.chunks.push({ position: a[2] as number, data: base64ToBytes(String(a[3])) });
      return { ok: true };
    }
    this.exports.delete(a[1] as number);
    const size = Math.max(0, ...e.chunks.map((c) => c.position + c.data.length));
    const out = new Uint8Array(size);
    for (const c of e.chunks) out.set(c.data, c.position);
    // Kept for tests even when discarded (the plug-in deletes discarded files).
    (window as unknown as { __mockExports: { name: string; bytes: Uint8Array }[] }).__mockExports ??= [];
    (window as unknown as { __mockExports: { name: string; bytes: Uint8Array }[] }).__mockExports.push({ name: e.name, bytes: out });
    if (!a[2]) return { ok: true, path: '' };
    if (!params.has('nodownload')) downloadBlob(new Blob([out]), e.name);
    return { ok: true, path: e.name };
  }
}

