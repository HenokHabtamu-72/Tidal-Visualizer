import { backendNow } from './backend';
import { bytesToBase64, parsePacket } from './protocol';
import type { AudioSlotInfo, FieldHeader, LayerSource, SendEntry } from './protocol';
import { ensureField } from '../visualization/audioField';

/** Thin, typed wrappers over the plug-in's native functions. */

function backend() {
  const b = backendNow();
  if (!b) throw new Error('TIDAL is still starting.');
  return b;
}

export function call<T = unknown>(name: string, ...args: unknown[]): Promise<T> {
  return backend().call<T>(name, ...args);
}

export function fetchBinary(path: string): Promise<ArrayBuffer> {
  return backend().fetchBinary(path);
}

export async function fetchJson<T>(path: string): Promise<T> {
  return JSON.parse(new TextDecoder().decode(await fetchBinary(path))) as T;
}

export const setSource = (layer: number, s: LayerSource) => call<LayerSource[]>('tidal_setSource', layer, s.kind, s.input, s.sendId);
export const getSources = () => call<{ sources: LayerSource[]; sourcesVersion: number; sends: SendEntry[]; registryVersion: number }>('tidal_getSources');
export const setMidi = (layer: number, name: string, bytes: Uint8Array) => call<boolean>('tidal_setMidi', layer, name, bytesToBase64(bytes));
export const clearMidi = (layer: number) => call('tidal_clearMidi', layer);
export const clearAudio = (slot: number) => call('tidal_clearAudio', slot);
export const setAudioOffset = (slot: number, seconds: number) => call('tidal_setAudioOffset', slot, seconds);
export const audioInfo = (slot: number) => call<AudioSlotInfo>('tidal_audioInfo', slot);
export const clearCapture = (key: string) => call('tidal_clearCapture', key);
export const log = (message: string) => void call('tidal_log', message).catch(() => undefined);

export interface PickedFile {
  name: string;
  path: string;
  size: number;
  kind: 'midi' | 'audio' | 'image' | 'other';
  b64?: string;
}

export const pickFiles = (kind: 'midi' | 'audio' | 'image' | 'any', multiple: boolean) => call<PickedFile[]>('tidal_pickFiles', kind, multiple);

/** Your artwork (slot 0) or logo (slot 1), stored in the project. */
export const setImage = (slot: number, name: string, mime: string, bytes: Uint8Array) => call<boolean>('tidal_setImage', slot, name, mime, bytesToBase64(bytes));
export const clearImage = (slot: number) => call('tidal_clearImage', slot);

/** Decodes and analyses an audio file in the plug-in; resolves when it is ready (or failed). */
export async function loadAudio(slot: number, path: string): Promise<AudioSlotInfo> {
  const result = await call<AudioSlotInfo & { ok?: boolean; error?: string }>('tidal_loadAudio', slot, path);
  if (!result || result.ok === false) throw new Error(result?.error || 'Could not load the audio file.');
  return result;
}

/** Copies a dropped file into the plug-in's media folder (so the project can find it again). */
export async function uploadFile(file: File, onProgress?: (done: number) => void): Promise<string> {
  const begin = await call<{ ok: boolean; id?: number; error?: string }>('tidal_upload', 'begin', file.name, file.size);
  if (!begin.ok || begin.id === undefined) throw new Error(begin.error || 'Could not read the file.');
  const id = begin.id;
  const chunk = 2 * 1024 * 1024;
  try {
    for (let at = 0; at < file.size; at += chunk) {
      const bytes = new Uint8Array(await file.slice(at, at + chunk).arrayBuffer());
      const r = await call<{ ok: boolean; error?: string }>('tidal_upload', 'chunk', id, bytesToBase64(bytes));
      if (!r.ok) throw new Error(r.error || 'Could not save the file.');
      onProgress?.(Math.min(1, (at + chunk) / file.size));
    }
    const end = await call<{ ok: boolean; path?: string; error?: string }>('tidal_upload', 'end', id);
    if (!end.ok || !end.path) throw new Error(end.error || 'Could not save the file.');
    return end.path;
  } catch (err) {
    await call('tidal_upload', 'abort', id).catch(() => undefined);
    throw err;
  }
}

/** Fetches a whole analysis field into the registry. */
export async function loadField(key: string) {
  const { json, blob } = parsePacket<FieldHeader>(await fetchBinary(`api/field/${key}`));
  const field = ensureField(key);
  field.setAll(json.cols, blob, json.onsets, json.extent);
  return field;
}

export async function fetchFloats(path: string): Promise<Float32Array> {
  const buffer = await fetchBinary(path);
  return new Float32Array(buffer.slice(0, buffer.byteLength - (buffer.byteLength % 4)));
}

/** Saves bytes (a PNG) into the export folder; returns the path. */
export async function saveFile(name: string, bytes: Uint8Array): Promise<string> {
  const r = await call<{ ok: boolean; path?: string; error?: string }>('tidal_saveFile', name, bytesToBase64(bytes));
  if (!r.ok || !r.path) throw new Error(r.error || 'Could not save the file.');
  return r.path;
}

/** A file in the export folder written piece by piece (video renders). */
export async function openExport(name: string) {
  const begin = await call<{ ok: boolean; id?: number; path?: string; error?: string }>('tidal_export', 'begin', name);
  if (!begin.ok || begin.id === undefined) throw new Error(begin.error || 'Could not create the video file.');
  const id = begin.id;
  return {
    path: begin.path ?? '',
    async write(position: number, bytes: Uint8Array) {
      const r = await call<{ ok: boolean; error?: string }>('tidal_export', 'write', id, position, bytesToBase64(bytes));
      if (!r.ok) throw new Error(r.error || 'Could not write the video file.');
    },
    async close(keep: boolean) {
      const r = await call<{ ok: boolean; path?: string }>('tidal_export', 'end', id, keep);
      return r.path ?? '';
    },
  };
}

export const revealFile = (path: string) => call('tidal_folder', 'reveal', path);
export const openExportFolder = () => call('tidal_folder', 'open');
export const chooseExportFolder = () => call<{ folder: string }>('tidal_folder', 'choose');
export const setFullscreen = (on: boolean) => call('tidal_setFullscreen', on);
export const setMode = (mode: 'visualizer' | 'send') => call('tidal_setMode', mode);
export const openUrl = (url: string) => call('tidal_openUrl', url);
