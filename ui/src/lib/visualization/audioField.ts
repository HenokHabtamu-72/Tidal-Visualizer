import * as THREE from 'three';
import type { NoteTrack } from '../../types';
import { AUDIO_PITCH_HIGH, AUDIO_PITCH_LOW, BANDS, COLS_PER_SEC, COLUMN_BYTES } from '../bridge/protocol';

/**
 * The spectrogram behind an audio layer: song-time-indexed columns from the plug-in's analysis,
 * mirrored here and uploaded as a texture. Stored transposed (one texture row per 1/30 s), so a
 * newly analysed slice is a single cheap row upload while the song plays.
 */

let maxTextureSize = 8192;
/** Called once the renderer knows the GPU's limit. */
export function setMaxTextureSize(size: number) {
  maxTextureSize = Math.max(2048, Math.min(16384, size));
}

const nextPow2 = (n: number) => 2 ** Math.ceil(Math.log2(Math.max(1, n)));

export class AudioField {
  readonly key: string;
  /** Rows × COLUMN_BYTES; row c holds song time c / COLS_PER_SEC. */
  data = new Uint8Array(0);
  capacity = 0;
  /** One past the last row with data. */
  cols = 0;
  /** Seconds of song covered by data. */
  extent = 0;
  /** Song time of the newest live column and when it arrived (performance.now()). */
  liveHead = -1;
  liveHeadAt = 0;
  /** Bumps when `texture` is replaced (a React dependency). */
  version = 0;
  /** Bumps on every change. */
  changes = 0;
  texture: THREE.DataTexture | null = null;

  /** Histogram of the landscape channel, for the automatic relief gain. */
  private hist = new Uint32Array(256);
  private gain = 1;
  private gainDirty = true;
  private texData: Uint8Array = new Uint8Array(0);
  private texRows = 0;
  private factor = 1;
  private onsetT: number[] = [];
  private onsetP: number[] = [];
  private onsetS: number[] = [];
  private track: NoteTrack | null = null;

  constructor(key: string) {
    this.key = key;
  }

  /** Seconds the texture spans along v (its rows), for the shader. */
  get textureDuration() {
    return (this.texRows * this.factor) / COLS_PER_SEC;
  }

  /** Half a texel along time: row centres sit at whole columns. */
  get textureHalfTexel() {
    return this.texRows > 0 ? 0.5 / this.texRows : 0;
  }

  get hasData() {
    return this.cols > 0;
  }

  /**
   * How much to lift this layer's relief so it uses the full height, like a MIDI file normalised
   * on load: a quiet track (a soft pad on a Send) stands as tall as the master. From the 95th
   * percentile of the landscape heard so far; between 0.8× and 3.5×.
   */
  get reliefGain(): number {
    if (!this.gainDirty) return this.gain;
    this.gainDirty = false;
    let total = 0;
    for (let v = 6; v < 256; v++) total += this.hist[v];
    if (total < BANDS * 4) return (this.gain = 1);
    let acc = 0;
    let p95 = 255;
    for (let v = 6; v < 256; v++) {
      acc += this.hist[v];
      if (acc >= total * 0.95) {
        p95 = v;
        break;
      }
    }
    this.gain = Math.min(3.5, Math.max(0.8, 0.8 / (p95 / 255)));
    return this.gain;
  }

  private countColumn(c: number) {
    const row = c * COLUMN_BYTES;
    for (let b = 0; b < BANDS; b++) this.hist[this.data[row + b * 4]]++;
    this.gainDirty = true;
  }

  /** Replaces everything (a full field from the plug-in). */
  setAll(cols: number, rows: Uint8Array, onsets: number[], extent: number) {
    this.reserve(Math.max(cols, 1), false);
    this.data.fill(0);
    this.data.set(rows.subarray(0, cols * COLUMN_BYTES));
    this.hist.fill(0);
    for (let c = 0; c < cols; c++) this.countColumn(c);
    this.cols = cols;
    this.extent = Math.max(extent, cols / COLS_PER_SEC);
    this.setOnsets(onsets);
    this.rebuildTexture();
    this.changes++;
  }

  /** New or re-analysed columns (live). `rows` holds COLUMN_BYTES per listed column. */
  writeColumns(columns: number[], rows: Uint8Array, offset: number) {
    if (!columns.length) return;
    const last = Math.max(...columns);
    const grew = this.reserve(last + 1, true);
    columns.forEach((c, i) => {
      if (c < 0) return;
      this.data.set(rows.subarray(offset + i * COLUMN_BYTES, offset + (i + 1) * COLUMN_BYTES), c * COLUMN_BYTES);
      this.countColumn(c);
      if (!grew) this.uploadRow(c);
    });
    this.cols = Math.max(this.cols, last + 1);
    this.extent = Math.max(this.extent, this.cols / COLS_PER_SEC);
    if (grew) this.rebuildTexture();
    this.changes++;
  }

  /** Replaces the onsets in [t0, t1) with new (time, pitch, strength) triples. */
  mergeOnsets(t0: number, t1: number, triples: number[]) {
    const keep = (i: number) => this.onsetT[i] < t0 || this.onsetT[i] >= t1;
    const t: number[] = [];
    const p: number[] = [];
    const s: number[] = [];
    let j = 0;
    const pushNew = (until: number) => {
      for (; j < triples.length && triples[j] < until; j += 3) {
        t.push(triples[j]);
        p.push(triples[j + 1]);
        s.push(triples[j + 2]);
      }
    };
    for (let i = 0; i < this.onsetT.length; i++) {
      if (!keep(i)) continue;
      pushNew(this.onsetT[i]);
      t.push(this.onsetT[i]);
      p.push(this.onsetP[i]);
      s.push(this.onsetS[i]);
    }
    pushNew(Infinity);
    this.onsetT = t;
    this.onsetP = p;
    this.onsetS = s;
    this.track = null;
  }

  clear() {
    this.cols = 0;
    this.extent = 0;
    this.liveHead = -1;
    this.data.fill(0);
    this.hist.fill(0);
    this.gainDirty = true;
    this.setOnsets([]);
    this.rebuildTexture();
    this.changes++;
  }

  dispose() {
    this.texture?.dispose();
    this.texture = null;
  }

  /** Onsets as a note-like track, so ripples reuse the MIDI pulse code. */
  pulseTrack(): NoteTrack {
    if (this.track) return this.track;
    const n = this.onsetT.length;
    const start = new Float32Array(this.onsetT);
    const end = new Float32Array(n);
    for (let i = 0; i < n; i++) end[i] = start[i] + 0.3;
    this.track = {
      count: n,
      start,
      end,
      pitch: new Float32Array(this.onsetP) as unknown as Uint8Array,
      velocity: new Float32Array(this.onsetS),
      duration: this.extent,
      pitchMin: AUDIO_PITCH_LOW,
      pitchMax: AUDIO_PITCH_HIGH,
    };
    return this.track;
  }

  /** Mean level per column (0–1) over `buckets` time buckets: the density strip under the scrubber. */
  levels(duration: number, buckets: number): Float32Array {
    const out = new Float32Array(buckets);
    if (!this.cols || duration <= 0) return out;
    for (let b = 0; b < buckets; b++) {
      const c0 = Math.floor(((b / buckets) * duration) * COLS_PER_SEC);
      const c1 = Math.min(this.cols, Math.max(c0 + 1, Math.floor((((b + 1) / buckets) * duration) * COLS_PER_SEC)));
      let sum = 0;
      let count = 0;
      for (let c = c0; c < c1; c++) {
        const row = c * COLUMN_BYTES;
        for (let k = 0; k < BANDS; k += 6) {
          sum += this.data[row + k * 4];
          count++;
        }
      }
      out[b] = count ? sum / count / 255 : 0;
    }
    return out;
  }

  // ------------------------------------------------------------------------------------ private

  private setOnsets(triples: number[]) {
    this.onsetT = [];
    this.onsetP = [];
    this.onsetS = [];
    for (let i = 0; i + 2 < triples.length; i += 3) {
      this.onsetT.push(triples[i]);
      this.onsetP.push(triples[i + 1]);
      this.onsetS.push(triples[i + 2]);
    }
    this.track = null;
  }

  /** Grows the CPU mirror to hold `rows`; returns true if it had to grow. */
  private reserve(rows: number, keep: boolean): boolean {
    if (rows <= this.capacity) return false;
    const capacity = nextPow2(Math.max(rows, 512));
    const data = new Uint8Array(capacity * COLUMN_BYTES);
    if (keep) data.set(this.data);
    this.data = data;
    this.capacity = capacity;
    return true;
  }

  private rebuildTexture() {
    this.texture?.dispose();
    const rows = Math.max(1, this.capacity);
    this.factor = Math.max(1, Math.ceil(rows / maxTextureSize));
    this.texRows = Math.ceil(rows / this.factor);
    if (this.factor === 1) {
      this.texData = this.data;
    } else {
      this.texData = new Uint8Array(this.texRows * COLUMN_BYTES);
      for (let r = 0; r < this.texRows; r++) this.poolRow(r);
    }
    const tex = new THREE.DataTexture(this.texData, BANDS, this.texRows, THREE.RGBAFormat, THREE.UnsignedByteType);
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
    this.texture = tex;
    this.version++;
  }

  /** Long songs: one texture row holds the maximum of `factor` columns. */
  private poolRow(r: number) {
    const out = r * COLUMN_BYTES;
    this.texData.fill(0, out, out + COLUMN_BYTES);
    for (let c = r * this.factor; c < Math.min(this.capacity, (r + 1) * this.factor); c++) {
      const src = c * COLUMN_BYTES;
      for (let k = 0; k < COLUMN_BYTES; k++) {
        const v = this.data[src + k];
        if (v > this.texData[out + k]) this.texData[out + k] = v;
      }
    }
  }

  private uploadRow(column: number) {
    const tex = this.texture;
    if (!tex) return;
    const row = Math.floor(column / this.factor);
    if (this.factor > 1) this.poolRow(row);
    tex.addUpdateRange(row * COLUMN_BYTES, COLUMN_BYTES);
    tex.needsUpdate = true;
  }
}

// ----------------------------------------------------------------------------------- registry

const fields = new Map<string, AudioField>();
const listeners = new Set<() => void>();

export function getField(key: string | null): AudioField | null {
  return key ? (fields.get(key) ?? null) : null;
}

export function ensureField(key: string): AudioField {
  let f = fields.get(key);
  if (!f) {
    f = new AudioField(key);
    fields.set(key, f);
    notifyFields();
  }
  return f;
}

export function dropField(key: string) {
  const f = fields.get(key);
  if (!f) return;
  f.dispose();
  fields.delete(key);
  notifyFields();
}

export function allFields(): AudioField[] {
  return [...fields.values()];
}

/** React to fields appearing, disappearing or replacing their texture. */
export function subscribeFields(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function notifyFields() {
  for (const fn of listeners) fn();
}
