import {
  AudioBufferSource,
  CanvasSource,
  Mp4OutputFormat,
  Output,
  QUALITY_HIGH,
  StreamTarget,
  WebMOutputFormat,
  canEncodeAudio,
  getFirstEncodableAudioCodec,
  getFirstEncodableVideoCodec,
} from 'mediabunny';
import type { StreamTargetChunk } from 'mediabunny';
import { registerAacEncoder } from '@mediabunny/aac-encoder';
import { engine } from '../../lib/audio/playbackEngine';
import { renderSynthsOffline } from '../../lib/audio/synthRender';
import { alignToSong } from '../../lib/audio/audioFile';
import { CanvasRecorder, saveBlob, timestampedName, videoSize } from '../../lib/export/capture';
import type { Aspect, VideoFormat } from '../../lib/export/capture';
import type { CameraMove } from '../../lib/visualization/cinematic';
import { formatBytes } from '../../lib/format';
import { frame, snapViewTo } from '../../lib/visualization/viewState';
import { OverlayCompositor, loadOverlayFonts, overlayOn } from '../../lib/brand/overlayState';
import { useSessionStore } from '../../store/sessionStore';
import type { RenderState, SoundtrackChoice } from '../../store/sessionStore';
import { addFrameTap, getSceneCanvas, getSceneState } from '../scene/Scene';
import { call, fetchBinary, fetchJson, openExport, revealFile } from '../../lib/bridge/native';
import { reloadLiveFields } from '../../lib/bridge/link';

// ------------------------------------------------------------------------------------ helpers

/** Seconds held after the song ends, so the video doesn't cut on the last note. */
const RENDER_TAIL = 1;

let cancelRequested = false;
export const cancelRender = () => {
  cancelRequested = true;
};

/** Yields to the browser; unlike setTimeout this is not throttled when the window is in the background. */
const yieldToBrowser = () =>
  new Promise<void>((resolve) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => resolve();
    channel.port2.postMessage(null);
  });

let aacChecked = false;
/** AAC everywhere: the web view's own encoder when it has one, otherwise a bundled one. */
async function ensureAac() {
  if (aacChecked) return;
  aacChecked = true;
  try {
    if (!(await canEncodeAudio('aac'))) registerAacEncoder();
  } catch {
    registerAacEncoder();
  }
}

/** Which soundtrack 'auto' means right now. */
export function resolveSoundtrack(choice: SoundtrackChoice): Exclude<SoundtrackChoice, 'auto'> {
  const s = useSessionStore.getState();
  const hasMidi = s.timeline.tracks.some((t) => t && t.count > 0);
  if (choice === 'master') return s.masterCaptured > 0.25 ? 'master' : 'none';
  if (choice === 'file') return s.audio?.status === 'ready' ? 'file' : 'none';
  if (choice === 'synth') return hasMidi ? 'synth' : 'none';
  if (choice === 'none') return 'none';
  if (s.masterCaptured > 0.25) return 'master';
  if (s.audio?.status === 'ready') return 'file';
  if (hasMidi) return 'synth';
  return 'none';
}

/** 16-bit stereo audio from the plug-in (the master recording, your file, or a live recording). */
async function fetchPcm(key: 'main' | 'soundtrack' | 'liverec', fromFrame = 0, maxFrames = Infinity): Promise<AudioBuffer | null> {
  const info = await fetchJson<{ sampleRate: number; frames: number }>(`api/pcminfo/${key}`);
  const frames = Math.min(info.frames - fromFrame, maxFrames);
  if (!(info.sampleRate > 0) || frames <= 0) return null;
  const buffer = new AudioBuffer({ numberOfChannels: 2, length: frames, sampleRate: info.sampleRate });
  const left = buffer.getChannelData(0);
  const right = buffer.getChannelData(1);
  const chunk = 1 << 18;
  for (let at = 0; at < frames; at += chunk) {
    if (cancelRequested) throw new Error('cancelled');
    const count = Math.min(chunk, frames - at);
    const bytes = await fetchBinary(`api/pcm/${key}/${fromFrame + at}/${count}`);
    const pcm = new Int16Array(bytes, 0, Math.floor(bytes.byteLength / 4) * 2);
    for (let i = 0; i < count && i * 2 + 1 < pcm.length; i++) {
      left[at + i] = pcm[i * 2] / 32768;
      right[at + i] = pcm[i * 2 + 1] / 32768;
    }
  }
  return buffer;
}

/** A buffer exactly `duration` long, padded with silence (the song may outlast the recording). */
function fitTo(buffer: AudioBuffer, duration: number, offset = 0): AudioBuffer {
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c));
  const aligned = alignToSong(channels, buffer.sampleRate, offset, duration);
  const out = new AudioBuffer({ length: aligned[0].length, numberOfChannels: aligned.length, sampleRate: buffer.sampleRate });
  aligned.forEach((ch, c) => out.copyToChannel(ch, c));
  return out;
}

/** The video's sound from song time `start`: the master as recorded, your file at its offset, the synth voices, or none. */
async function soundtrack(choice: Exclude<SoundtrackChoice, 'auto'>, start: number, duration: number): Promise<AudioBuffer | null> {
  const s = useSessionStore.getState();
  if (choice === 'master') {
    const pcm = await fetchPcm('main');
    return pcm ? fitTo(pcm, duration, -start) : null;
  }
  if (choice === 'file') {
    const pcm = await fetchPcm('soundtrack');
    return pcm ? fitTo(pcm, duration, (s.audio?.offset ?? 0) - start) : null;
  }
  if (choice === 'synth') {
    const kinds = s.layers.map((l) => l.synth);
    const muted = s.slots.map((slot) => slot.muted);
    const synth = await renderSynthsOffline(s.timeline.tracks, kinds, muted, start + duration);
    return synth && start > 0 ? fitTo(synth, duration, -start) : synth;
  }
  return null;
}

/** A file in the export folder, fed by the muxer chunk by chunk. */
async function exportTarget(name: string) {
  const file = await openExport(name);
  const writable = new WritableStream<StreamTargetChunk>({
    write: (chunk) => file.write(chunk.position, chunk.data),
  });
  return { file, target: new StreamTarget(writable, { chunked: true, chunkSize: 4 * 1024 * 1024 }) };
}

// ------------------------------------------------------------------------- frame-perfect render

export interface RenderOptions {
  size: RenderState['size'];
  aspect: Aspect;
  fps: number;
  camera: CameraMove;
  soundtrack: SoundtrackChoice;
  /** A clip: song time to start at, and its length in seconds (otherwise the whole song). */
  start?: number;
  length?: number;
  /** For the self-test: render only this many seconds and delete the file afterwards. */
  testSeconds?: number;
}

/**
 * Renders the whole song frame by frame: the clock is set to exactly i/fps, the scene advances by
 * exactly one frame, and that frame is encoded. The machine's speed does not matter, so the video
 * is smooth even when real-time playback is not.
 */
export async function renderVideo(o: RenderOptions): Promise<{ ok: boolean; path?: string; codec?: string; error?: string }> {
  const store = useSessionStore.getState();
  const root = getSceneState();
  if (store.rendering || store.recording) return { ok: false, error: 'busy' };
  if (!root) {
    store.showToast('The 3D view is not ready yet — close and reopen TIDAL, then try again.', 'error');
    return { ok: false, error: 'no scene' };
  }
  if (typeof VideoEncoder === 'undefined') {
    store.showToast('Rendering needs WebCodecs, which this system’s web view lacks. Use Record live instead.', 'error');
    return { ok: false, error: 'no WebCodecs' };
  }
  cancelRequested = false;
  engine.pause();
  const song = engine.getDuration();
  const start = Math.max(0, Math.min(o.start ?? 0, Math.max(0, song - 0.5)));
  const duration = o.testSeconds ?? Math.min(o.length ?? Infinity, song + RENDER_TAIL - start);
  const total = Math.ceil(duration * o.fps);
  const startedAt = performance.now();
  const progress = (phase: RenderState['phase'], frame = 0) =>
    useSessionStore.getState().setRendering({ size: o.size, aspect: o.aspect, frame, total, startedAt, phase, camera: o.camera });
  const want = videoSize(o.size, o.aspect);
  progress('audio');
  root.setFrameloop('never'); // also resets R3F's clock, so frame deltas are exactly 1/fps
  let output: Output | null = null;
  let file: Awaited<ReturnType<typeof exportTarget>>['file'] | null = null;
  try {
    // Everything captured so far, complete, before the first frame.
    await reloadLiveFields();
    const choice = resolveSoundtrack(o.soundtrack);
    const audioBuffer = await soundtrack(choice, start, duration);
    // Wait for the canvas to take the export size (and Ultra quality) before encoding starts.
    const canvas = getSceneCanvas();
    const sized = () => canvas && canvas.width === want.width && canvas.height === want.height;
    for (let i = 0; i < 60 && canvas && !sized(); i++) await new Promise((r) => setTimeout(r, 50));
    if (!canvas || !sized()) throw new Error('the view could not reach the video size — make the TIDAL window larger');
    const { width, height } = canvas;
    // Title and logo: each frame goes through a 2D canvas that adds them.
    const overlay = overlayOn() ? new OverlayCompositor(width, height) : null;
    if (overlay) await loadOverlayFonts(width, height);

    const videoCodec = await getFirstEncodableVideoCodec(['avc', 'vp9', 'vp8'], { width, height });
    if (!videoCodec) throw new Error('this system cannot encode video');
    const mp4 = videoCodec === 'avc';
    if (mp4) await ensureAac();
    const audioCodec = audioBuffer
      ? await getFirstEncodableAudioCodec(mp4 ? ['aac', 'opus'] : ['opus', 'vorbis'], {
          numberOfChannels: audioBuffer.numberOfChannels,
          sampleRate: audioBuffer.sampleRate,
        })
      : null;
    const ext = mp4 ? 'mp4' : 'webm';
    const t = await exportTarget(o.testSeconds ? `tidal-selftest.${ext}` : timestampedName(ext));
    file = t.file;
    output = new Output({ format: mp4 ? new Mp4OutputFormat() : new WebMOutputFormat(), target: t.target });
    const video = new CanvasSource(overlay?.canvas ?? canvas, { codec: videoCodec, quality: QUALITY_HIGH });
    output.addVideoTrack(video, { frameRate: o.fps });
    const audio = audioBuffer && audioCodec ? new AudioBufferSource({ codec: audioCodec, quality: QUALITY_HIGH }) : null;
    if (audio) output.addAudioTrack(audio);
    await output.start();
    if (audio && audioBuffer) {
      await audio.add(audioBuffer);
      audio.close();
    }

    progress('frames');
    snapViewTo(start);
    const t0 = root.clock.elapsedTime;
    for (let i = 0; i < total; i++) {
      if (cancelRequested) throw new Error('cancelled');
      const time = i / o.fps;
      engine.setManualTime(Math.min(start + time, song - 1e-3)); // the tail holds the final state
      root.advance(t0 + time + 1 / o.fps, true);
      overlay?.draw(canvas, time, frame.bass);
      await video.add(time, 1 / o.fps); // captures the canvas synchronously, then waits for the encoder
      if (i % 10 === 0) {
        progress('frames', i);
        await yieldToBrowser();
      }
    }
    video.close();
    progress('saving', total);
    await output.finalize();
    const path = await file.close(!o.testSeconds);
    file = null;
    if (!o.testSeconds) {
      const sound = choice === 'master' ? ' + master' : choice === 'file' ? ' + your audio' : choice === 'synth' ? ' + synth audio' : '';
      store.showToast(`Saved ${mp4 ? 'MP4' : 'WebM'} · ${width}×${height} · ${o.fps} fps${sound}`, 'info', path ? { label: 'Show in folder', run: () => void revealFile(path) } : undefined);
    }
    return { ok: true, path, codec: `${videoCodec}+${audio ? audioCodec : 'none'}` };
  } catch (err) {
    await output?.cancel().catch(() => undefined);
    await file?.close(false).catch(() => undefined);
    const message = (err as Error).message;
    if (!o.testSeconds) store.showToast(message === 'cancelled' ? 'Render cancelled.' : `Render failed: ${message}.`, message === 'cancelled' ? 'info' : 'error');
    return { ok: false, error: message };
  } finally {
    engine.setManualTime(null);
    root.setFrameloop('always');
    useSessionStore.getState().setRendering(null);
  }
}

// --------------------------------------------------------------------------------- live recording

export interface RecordOptions {
  size: 'viewport' | '1080p' | '720p';
  aspect: Aspect;
  fps: number;
  format: VideoFormat;
  /** Internal transport: rewind, play one full pass, then stop automatically. */
  fromStart: boolean;
  /** Record what passes through this track (the master) as the soundtrack. */
  withAudio: boolean;
}

interface Session {
  stop(): Promise<{ path: string; size: number; kind: string } | null>;
  watch: number;
}

let active: Session | null = null;

const wait = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

/** Real-time capture with WebCodecs: the canvas after every rendered frame, plus the master's audio. */
async function startCodecSession(canvas: HTMLCanvasElement, o: RecordOptions): Promise<Session> {
  const videoCodec = await getFirstEncodableVideoCodec(['avc', 'vp9', 'vp8'], { width: canvas.width, height: canvas.height });
  if (!videoCodec) throw new Error('this system cannot encode video');
  const mp4 = videoCodec === 'avc';
  if (mp4) await ensureAac();
  const audioCodec = o.withAudio ? await getFirstEncodableAudioCodec(mp4 ? ['aac', 'opus'] : ['opus', 'vorbis'], { numberOfChannels: 2, sampleRate: 48000 }) : null;
  const { file, target } = await exportTarget(timestampedName(mp4 ? 'mp4' : 'webm'));
  const output = new Output({ format: mp4 ? new Mp4OutputFormat() : new WebMOutputFormat(), target });
  const overlay = overlayOn() ? new OverlayCompositor(canvas.width, canvas.height) : null;
  if (overlay) await loadOverlayFonts(canvas.width, canvas.height);
  const video = new CanvasSource(overlay?.canvas ?? canvas, { codec: videoCodec, quality: QUALITY_HIGH });
  output.addVideoTrack(video, { frameRate: o.fps });
  const audio = audioCodec ? new AudioBufferSource({ codec: audioCodec, quality: QUALITY_HIGH }) : null;
  if (audio) output.addAudioTrack(audio);
  await output.start();
  if (audio) await call('tidal_liveRecord', true);

  const t0 = performance.now();
  const minGap = 1000 / o.fps - 2;
  let last = -Infinity;
  let busy = false;
  let error: Error | null = null;
  const untap = addFrameTap(() => {
    const now = performance.now();
    if (busy || now - last < minGap || error) return; // the encoder is behind: skip this frame
    last = now;
    busy = true;
    overlay?.draw(canvas, (now - t0) / 1000, frame.bass);
    video
      .add((now - t0) / 1000, 1 / o.fps)
      .catch((err: Error) => (error = err))
      .finally(() => (busy = false));
  });

  // Audio arrives from the plug-in a little behind real time: append it as it comes.
  let audioFrames = 0;
  let pumping = Promise.resolve();
  const pump = (final: boolean) =>
    (pumping = pumping.then(async () => {
      if (!audio) return;
      const info = await fetchJson<{ sampleRate: number; frames: number }>('api/pcminfo/liverec');
      if (!(info.sampleRate > 0)) return;
      const ready = info.frames - audioFrames;
      if (ready < (final ? 1 : info.sampleRate / 4)) return;
      const chunk = await fetchPcm('liverec', audioFrames, ready);
      if (chunk) {
        audioFrames += chunk.length;
        await audio.add(chunk);
      }
    }));
  const audioTimer = window.setInterval(() => void pump(false).catch((err: Error) => (error = err)), 400);

  return {
    watch: 0,
    async stop() {
      const stoppedAt = (performance.now() - t0) / 1000;
      untap();
      window.clearInterval(audioTimer);
      try {
        if (audio) {
          await call('tidal_liveRecord', false);
          await pump(true);
          audio.close();
        }
        while (busy) await wait(10);
        // One last frame at the moment of stopping, so the picture lasts as long as the sound.
        if (!error && stoppedAt - (last - t0) / 1000 > 1 / o.fps) {
          await new Promise<void>((resolve) => {
            const untapLast = addFrameTap(() => {
              untapLast();
              overlay?.draw(canvas, stoppedAt, frame.bass);
              video.add(stoppedAt, 1 / o.fps).catch((err: Error) => (error = err)).finally(resolve);
            });
            window.setTimeout(resolve, 3000);
          });
        }
        video.close();
        if (error) throw error;
        await output.finalize();
        const path = await file.close(true);
        return { path, size: 0, kind: mp4 ? 'MP4' : 'WebM' };
      } catch (err) {
        await output.cancel().catch(() => undefined);
        await file.close(false).catch(() => undefined);
        throw err;
      }
    },
  };
}

/** Without WebCodecs: MediaRecorder (picture only). */
function startRecorderSession(canvas: HTMLCanvasElement, o: RecordOptions): Session {
  const recorder = new CanvasRecorder(canvas, null, o.fps, o.format);
  return {
    watch: 0,
    async stop() {
      const blob = await recorder.stop();
      if (blob.size === 0) return null;
      await saveBlob(blob, timestampedName(recorder.format.ext), recorder.format.ext.toUpperCase());
      return { path: '', size: blob.size, kind: recorder.format.ext.toUpperCase() };
    },
  };
}

/** Call from a click handler. */
export async function startRecording(o: RecordOptions) {
  if (active) return;
  const store = useSessionStore.getState();
  store.setUi({ recording: { startedAt: performance.now(), size: o.size, aspect: o.aspect } });
  // Record the chosen camera move (or your own view).
  store.setSettings({ cinematic: store.settings.cameraMove !== 'current' });
  await wait(250); // let the canvas settle at the capture size
  const canvas = getSceneCanvas();
  if (!canvas) {
    store.setUi({ recording: null });
    store.showToast('The 3D view is not available for recording.', 'error');
    return;
  }
  const internal = !engine.isHostDriven();
  if (o.fromStart && internal) {
    engine.seek(0);
    engine.play();
  }
  let session: Session;
  try {
    session = typeof VideoEncoder !== 'undefined' ? await startCodecSession(canvas, o) : startRecorderSession(canvas, o);
  } catch (err) {
    store.setUi({ recording: null });
    store.showToast(`Recording failed: ${(err as Error).message}`, 'error');
    return;
  }
  const duration = engine.getDuration();
  session.watch = window.setInterval(() => {
    // A full pass ends at the song's end (or when non-looping playback stops by itself).
    if (o.fromStart && internal && (engine.getVirtualTime() >= duration || !engine.isPlaying())) void stopRecording();
  }, 100);
  active = session;
}

export async function stopRecording() {
  if (!active) return;
  const session = active;
  active = null;
  window.clearInterval(session.watch);
  const store = useSessionStore.getState();
  store.setUi({ recording: null });
  try {
    const result = await session.stop();
    if (!result) {
      store.showToast('Recording was empty.', 'error');
      return;
    }
    if (result.path) {
      const path = result.path;
      store.showToast(`Saved ${result.kind}${result.size ? ` · ${formatBytes(result.size)}` : ''}`, 'info', { label: 'Show in folder', run: () => void revealFile(path) });
    }
  } catch (err) {
    store.showToast(`Recording failed: ${(err as Error).message}`, 'error');
  }
}

export const isRecording = () => active !== null;
