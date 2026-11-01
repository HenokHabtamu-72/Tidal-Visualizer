/** Landscape for screens and YouTube, portrait for phones (Reels, Shorts, TikTok). */
export type Aspect = '16:9' | '9:16';

/** Pixel size of a 1080p or 720p video in either aspect. */
export function videoSize(size: '1080p' | '720p', aspect: Aspect): { width: number; height: number } {
  const [long, short] = size === '1080p' ? [1920, 1080] : [1280, 720];
  return aspect === '16:9' ? { width: long, height: short } : { width: short, height: long };
}

export interface VideoFormat {
  id: 'webm' | 'mp4';
  label: string;
  mime: string;
  ext: string;
}

const CANDIDATES: VideoFormat[] = [
  { id: 'webm', label: 'WebM (VP9)', mime: 'video/webm;codecs=vp9,opus', ext: 'webm' },
  { id: 'webm', label: 'WebM (VP8)', mime: 'video/webm;codecs=vp8,opus', ext: 'webm' },
  { id: 'webm', label: 'WebM', mime: 'video/webm', ext: 'webm' },
  { id: 'mp4', label: 'MP4 (H.264)', mime: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', ext: 'mp4' },
  { id: 'mp4', label: 'MP4', mime: 'video/mp4', ext: 'mp4' },
];

/** The best natively supported recorder format per container (MP4 only where the browser encodes it). */
export function supportedVideoFormats(): VideoFormat[] {
  if (typeof MediaRecorder === 'undefined') return [];
  const out: VideoFormat[] = [];
  for (const f of CANDIDATES) {
    if (!out.some((o) => o.id === f.id) && MediaRecorder.isTypeSupported(f.mime)) out.push(f);
  }
  return out;
}

export function timestampedName(ext: string): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `tidal-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}.${ext}`;
}

/** A browser download (used by the browser preview, where there is no plug-in to save files). */
export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Saves into the export folder and says where, with a button to show it. */
export async function saveBlob(blob: Blob, name: string, label: string) {
  const { useSessionStore } = await import('../../store/sessionStore');
  const store = useSessionStore.getState();
  try {
    const { saveFile, revealFile } = await import('../bridge/native');
    const path = await saveFile(name, new Uint8Array(await blob.arrayBuffer()));
    store.showToast(`Saved ${label} · ${formatBytesShort(blob.size)}`, 'info', path ? { label: 'Show in folder', run: () => void revealFile(path) } : undefined);
  } catch (err) {
    store.showToast(`Could not save the ${label}: ${(err as Error).message}`, 'error');
  }
}

function formatBytesShort(bytes: number) {
  return bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(0)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** Records the WebGL canvas (and optionally the synthesized audio) with MediaRecorder. */
export class CanvasRecorder {
  private recorder: MediaRecorder;
  private chunks: Blob[] = [];
  private stream: MediaStream;
  readonly format: VideoFormat;

  constructor(canvas: HTMLCanvasElement, audio: MediaStream | null, fps: number, format: VideoFormat) {
    this.format = format;
    this.stream = canvas.captureStream(fps);
    audio?.getAudioTracks().forEach((t) => this.stream.addTrack(t));
    const pixels = canvas.width * canvas.height;
    this.recorder = new MediaRecorder(this.stream, {
      mimeType: format.mime,
      videoBitsPerSecond: Math.round(Math.min(40e6, Math.max(6e6, pixels * fps * 0.2))),
      audioBitsPerSecond: 192_000,
    });
    this.recorder.ondataavailable = (e) => {
      if (e.data.size > 0) this.chunks.push(e.data);
    };
    this.recorder.start(1000);
  }

  stop(): Promise<Blob> {
    return new Promise((resolve) => {
      const finish = () => {
        // Only stop the canvas track: the audio track belongs to the engine and is reused.
        this.stream.getVideoTracks().forEach((t) => t.stop());
        resolve(new Blob(this.chunks, { type: this.format.mime.split(';')[0] }));
      };
      if (this.recorder.state === 'inactive') return finish();
      this.recorder.onstop = finish;
      this.recorder.stop();
    });
  }
}
