// Generates the sample MIDI files in src/assets/samples (run: npm run samples).
// Real Standard MIDI Files, written with @tonejs/midi, for testing the upload pipeline.
import { mkdirSync, writeFileSync } from 'node:fs';
import midiPkg from '@tonejs/midi';
import { createDemoSession } from '../src/lib/midi/demo.ts';
import type { ParsedMidi } from '../src/types.ts';

const { Midi } = midiPkg as unknown as typeof import('@tonejs/midi');
const OUT = new URL('../src/assets/samples/', import.meta.url);
mkdirSync(OUT, { recursive: true });

// GM programs: electric piano, warm pad, harp, synth bass.
const PROGRAMS = [4, 89, 46, 38];

function write(name: string, part: ParsedMidi, program: number, bpm: number | null) {
  const midi = new Midi();
  midi.header.name = part.info.title;
  if (bpm !== null) midi.header.setTempo(bpm);
  midi.header.timeSignatures.push({ ticks: 0, timeSignature: [4, 4] });
  const track = midi.addTrack();
  track.name = part.info.title;
  track.instrument.number = program;
  for (const n of part.notes) track.addNote({ midi: n.midi, ticks: n.ticks, durationTicks: n.durationTicks, velocity: n.velocity });
  writeFileSync(new URL(name, OUT), midi.toArray());
  console.log(`${name.padEnd(28)} ${String(part.notes.length).padStart(4)} notes`);
}

// A coherent four-part set (different seed/key/tempo from the built-in demo).
const set = createDemoSession({ seed: 21, bpm: 96, transpose: 3 });
const names = ['glass-melody.mid', 'aurora-pads.mid', 'tidal-arpeggio.mid', 'deep-bass.mid'];
set.forEach((part, i) => write(names[i], part, PROGRAMS[i], 96));

// Edge cases for testing: no tempo event (120 BPM assumed → conflicts with the set) and a non-MIDI file.
write('extra-no-tempo.mid', set[0], PROGRAMS[0], null);
writeFileSync(new URL('extra-not-midi.mid', OUT), 'This is plain text, not a Standard MIDI File.\n');
console.log('extra-not-midi.mid           (invalid on purpose)');
