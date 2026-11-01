import * as ToneMidi from '@tonejs/midi';
import type { MidiNote, ParsedMidi, TrackInfo } from '../../types';

// @tonejs/midi ships CommonJS: bundlers expose `Midi` directly, Node exposes it under `default`.
const Midi: typeof ToneMidi.Midi =
  ToneMidi.Midi ?? (ToneMidi as unknown as { default: typeof ToneMidi }).default.Midi;

export const MAX_FILE_BYTES = 32 * 1024 * 1024;

export class MidiParseError extends Error {}

export function isMidiFileName(name: string): boolean {
  return /\.(mid|midi)$/i.test(name);
}

/** Validates and parses a Standard MIDI File entirely in memory. Throws MidiParseError with a user-facing message. */
export function parseMidiBuffer(buffer: ArrayBuffer, fileName: string): ParsedMidi {
  if (buffer.byteLength === 0) throw new MidiParseError('The file is empty.');
  if (buffer.byteLength > MAX_FILE_BYTES) throw new MidiParseError('File is larger than 32 MB.');
  const magic = String.fromCharCode(...new Uint8Array(buffer, 0, Math.min(4, buffer.byteLength)));
  if (magic !== 'MThd') throw new MidiParseError('Not a Standard MIDI File (missing MThd header).');

  let midi: InstanceType<typeof Midi>;
  try {
    midi = new Midi(buffer);
  } catch (err) {
    throw new MidiParseError(`The MIDI data is corrupted (${(err as Error).message || 'parse error'}).`);
  }

  const notes: MidiNote[] = [];
  const tracks: TrackInfo[] = [];
  midi.tracks.forEach((t, track) => {
    tracks.push({
      name: t.name.trim(),
      instrument: t.instrument.name,
      channel: t.channel,
      noteCount: t.notes.length,
      percussion: t.instrument.percussion,
    });
    for (const n of t.notes) {
      if (!Number.isFinite(n.time) || !Number.isFinite(n.duration)) continue;
      notes.push({
        midi: n.midi,
        velocity: n.velocity,
        ticks: n.ticks,
        durationTicks: n.durationTicks,
        time: n.time,
        duration: n.duration,
        track,
      });
    }
  });
  if (notes.length === 0) throw new MidiParseError('This MIDI file contains no notes.');
  notes.sort((a, b) => a.ticks - b.ticks || a.midi - b.midi);

  let pitchMin = 127;
  let pitchMax = 0;
  let end = 0;
  for (const n of notes) {
    pitchMin = Math.min(pitchMin, n.midi);
    pitchMax = Math.max(pitchMax, n.midi);
    end = Math.max(end, n.time + n.duration);
  }
  const ts = midi.header.timeSignatures[0]?.timeSignature;

  return {
    notes,
    info: {
      fileName,
      fileSize: buffer.byteLength,
      title: midi.header.name.trim(),
      ppq: midi.header.ppq,
      duration: end,
      noteCount: notes.length,
      tracks,
      tempos: midi.header.tempos.map((t) => ({ bpm: t.bpm, time: t.time ?? 0 })),
      timeSignature: ts && ts.length >= 2 ? [ts[0], ts[1]] : null,
      pitchMin,
      pitchMax,
    },
  };
}

export async function parseMidiFile(file: File): Promise<ParsedMidi> {
  if (!isMidiFileName(file.name)) throw new MidiParseError(`“${file.name}” is not a .mid or .midi file.`);
  if (file.size > MAX_FILE_BYTES) throw new MidiParseError('File is larger than 32 MB.');
  return parseMidiBuffer(await file.arrayBuffer(), file.name);
}

/** A readable layer name from the file's own metadata. */
export function suggestLayerName(info: ParsedMidi['info']): string {
  const named = info.tracks.find((t) => t.noteCount > 0 && t.name);
  if (named) return named.name;
  if (info.title) return info.title;
  const withNotes = info.tracks.find((t) => t.noteCount > 0);
  if (withNotes?.percussion) return 'Percussion';
  return info.fileName.replace(/\.(mid|midi)$/i, '');
}
