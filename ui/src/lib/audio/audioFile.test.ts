import { describe, expect, it } from 'vitest';
import { alignToSong, audioStartFor, firstSoundAt, isAudioFileName } from './audioFile';

describe('audio file helpers', () => {
  it('recognises common audio formats and nothing else', () => {
    expect(['mix.wav', 'MIX.MP3', 'a.flac', 'b.ogg', 'c.m4a', 'd.opus'].every(isAudioFileName)).toBe(true);
    expect(['song.mid', 'notes.txt', 'wav'].some(isAudioFileName)).toBe(false);
  });

  it('finds the first audible sample across channels, ignoring noise below the threshold', () => {
    const sr = 1000;
    const left = new Float32Array(2000).fill(0.001); // −60 dBFS hiss
    const right = new Float32Array(2000);
    right[1250] = 0.5;
    expect(firstSoundAt([left, right], sr)).toBeCloseTo(1.25);
    expect(firstSoundAt([new Float32Array(100)], sr)).toBe(0);
  });

  it('maps song time to a file position for both offset directions', () => {
    // Audio plays 0.5 s later than the MIDI: at song 0 it waits 0.5 s (0.25 s at 2×).
    expect(audioStartFor(0, 0.5, 1, 60)).toEqual({ delay: 0.5, at: 0 });
    expect(audioStartFor(0, 0.5, 2, 60)).toEqual({ delay: 0.25, at: 0 });
    // Audio skips a 2 s lead-in: song 0 starts 2 s into the file.
    expect(audioStartFor(0, -2, 1, 60)).toEqual({ delay: 0, at: 2 });
    expect(audioStartFor(30, -2, 1, 60)).toEqual({ delay: 0, at: 32 });
    // Past the end of the file there is nothing to play.
    expect(audioStartFor(59, -2, 1, 60)).toBeNull();
  });

  it('lays the file out on the song timeline for video soundtracks', () => {
    const file = Float32Array.from([1, 2, 3, 4, 5]); // 1 Hz "sample rate" keeps the maths visible
    expect(Array.from(alignToSong([file], 1, 0, 7)[0])).toEqual([1, 2, 3, 4, 5, 0, 0]);
    expect(Array.from(alignToSong([file], 1, 2, 6)[0])).toEqual([0, 0, 1, 2, 3, 4]); // plays 2 s later
    expect(Array.from(alignToSong([file], 1, -2, 4)[0])).toEqual([3, 4, 5, 0]); // skips a 2 s lead-in
    expect(Array.from(alignToSong([file], 1, 9, 3)[0])).toEqual([0, 0, 0]); // starts after the song ends
  });
});
