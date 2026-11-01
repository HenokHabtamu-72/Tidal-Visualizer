/** Your own mix as the soundtrack: decoding, alignment and start-point maths (pure, testable). */

export const AUDIO_ACCEPT = '.wav,.mp3,.flac,.ogg,.oga,.opus,.m4a,.aac,audio/*';
export const MAX_AUDIO_BYTES = 300 * 1024 * 1024;

export function isAudioFileName(name: string): boolean {
  return /\.(wav|wave|mp3|flac|ogg|oga|opus|m4a|aac)$/i.test(name);
}

export interface AudioTrackInfo {
  fileName: string;
  fileSize: number;
  duration: number;
  sampleRate: number;
  channels: number;
  /** Seconds until the first audible sample (for aligning lead-in silence with the first note). */
  firstSound: number;
}

/** Seconds until the first sample louder than `thresholdDb` on any channel (0 if none). */
export function firstSoundAt(channels: ArrayLike<number>[], sampleRate: number, thresholdDb = -40): number {
  const threshold = Math.pow(10, thresholdDb / 20);
  const length = channels[0]?.length ?? 0;
  for (let i = 0; i < length; i++) {
    for (const ch of channels) if (Math.abs(ch[i]) > threshold) return i / sampleRate;
  }
  return 0;
}

/**
 * Where to start the file for a song position. File position = song time − offset, so a positive
 * offset plays the audio later than the MIDI. Returns the delay (context seconds after the anchor)
 * and the file position, or null when that song position is past the end of the file.
 */
export function audioStartFor(songTime: number, offset: number, rate: number, fileDuration: number): { delay: number; at: number } | null {
  const at = songTime - offset;
  if (at >= fileDuration) return null;
  return at >= 0 ? { delay: 0, at } : { delay: -at / rate, at: 0 };
}

/**
 * Your file laid out on the song timeline for a video soundtrack: song sample i plays file sample
 * i − offset·sampleRate, silence where the file has no data. Returns `duration` seconds per channel.
 */
export function alignToSong(channels: Float32Array[], sampleRate: number, offset: number, duration: number): Float32Array<ArrayBuffer>[] {
  const length = Math.ceil(duration * sampleRate);
  const shift = Math.round(offset * sampleRate);
  return channels.map((ch) => {
    const out = new Float32Array(length);
    const from = Math.max(0, shift);
    const fileStart = from - shift;
    const count = Math.min(length - from, ch.length - fileStart);
    if (count > 0) out.set(ch.subarray(fileStart, fileStart + count), from);
    return out;
  });
}

export async function decodeAudioFile(
  file: File,
  decode: (data: ArrayBuffer) => Promise<AudioBuffer>,
): Promise<{ buffer: AudioBuffer; info: AudioTrackInfo }> {
  if (!isAudioFileName(file.name) && !file.type.startsWith('audio/')) throw new Error(`“${file.name}” is not an audio file.`);
  if (file.size > MAX_AUDIO_BYTES) throw new Error('Audio file is larger than 300 MB.');
  let buffer: AudioBuffer;
  try {
    buffer = await decode(await file.arrayBuffer());
  } catch {
    throw new Error(`This browser cannot decode “${file.name}”. Try WAV or MP3.`);
  }
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c));
  return {
    buffer,
    info: {
      fileName: file.name,
      fileSize: file.size,
      duration: buffer.duration,
      sampleRate: buffer.sampleRate,
      channels: buffer.numberOfChannels,
      firstSound: firstSoundAt(channels, buffer.sampleRate),
    },
  };
}
