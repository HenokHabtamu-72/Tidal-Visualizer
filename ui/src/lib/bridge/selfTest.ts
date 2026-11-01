import type { InitData } from './protocol';
import { backendNow, dataChannel } from './backend';
import { renderVideo } from '../../components/ui/recording';
import { addFrameTap, getSceneCanvas } from '../../components/scene/Scene';
import { useSessionStore } from '../../store/sessionStore';
import { setFullscreen } from './native';

/**
 * Started by the build machines (TIDAL_SELFTEST): checks what this system's web view offers,
 * that data flows from the plug-in, that the scene renders, and that a short video renders and
 * saves. The report goes back to the plug-in, which writes it to a file.
 */
export async function runSelfTest(init: InitData) {
  const report: Record<string, unknown> = {
    version: init.version,
    platform: init.platform,
    userAgent: navigator.userAgent,
    secureContext: window.isSecureContext,
    location: location.href,
    charset: document.characterSet,
    textCheck: '·×…'.split('').map((c) => c.charCodeAt(0).toString(16)).join(' '),
  };
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    report.webgl2 = !!gl;
    if (gl) {
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      report.renderer = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
      report.maxTextureSize = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    }
    report.videoEncoder = typeof VideoEncoder !== 'undefined';
    report.audioEncoder = typeof AudioEncoder !== 'undefined';
    report.mediaRecorder = typeof MediaRecorder !== 'undefined';
    if (report.videoEncoder) {
      report.h264 = (await VideoEncoder.isConfigSupported({ codec: 'avc1.640028', width: 1280, height: 720, bitrate: 8e6, framerate: 30 })).supported;
    }
    if (report.audioEncoder) {
      report.aac = (await AudioEncoder.isConfigSupported({ codec: 'mp4a.40.2', sampleRate: 48000, numberOfChannels: 2, bitrate: 192000 })).supported;
    }

    const live = await backendNow()!.fetchBinary('api/live/0');
    report.liveBytes = live.byteLength;
    report.dataChannel = dataChannel();

    // Frames actually drawn by the scene over two seconds.
    let frames = 0;
    let running = true;
    const count = () => {
      frames++;
      if (running) requestAnimationFrame(count);
    };
    requestAnimationFrame(count);
    await wait(2000);
    running = false;
    report.framesIn2s = frames;
    const canvas = getSceneCanvas();
    report.canvas = canvas ? `${canvas.width}x${canvas.height}` : null;

    // The whole video pipeline: render one second, encode, write through the plug-in, delete.
    useSessionStore.getState().loadDemo();
    await wait(500);
    report.render = await renderVideo({ size: '720p', aspect: '16:9', fps: 30, camera: 'tour', soundtrack: 'synth', testSeconds: 1 });

    // A picture of the scene, taken right after a frame is drawn (while the WebGL buffer is valid).
    report.thumbnail = await new Promise<string>((resolve) => {
      const untap = addFrameTap(() => {
        untap();
        const c = getSceneCanvas();
        if (!c) return resolve('');
        const thumb = document.createElement('canvas');
        thumb.width = 640;
        thumb.height = Math.round((640 * c.height) / Math.max(1, c.width));
        thumb.getContext('2d')?.drawImage(c, 0, 0, thumb.width, thumb.height);
        resolve(thumb.toDataURL('image/jpeg', 0.75));
      });
      setTimeout(() => resolve(''), 8000);
    });

    // Full screen: a second web view in a window of its own. Its page must start, and it must close.
    report.fullscreen = await testFullscreen(wait);
  } catch (err) {
    report.error = String((err as Error)?.stack ?? err);
  }
  await backendNow()!.call('tidal_selfTest', JSON.stringify(report));
}

async function testFullscreen(wait: (ms: number) => Promise<unknown>) {
  const link = () => useSessionStore.getState().link;
  const until = async (ok: () => boolean, ms: number) => {
    for (let t = 0; t < ms && !ok(); t += 100) await wait(100);
    return ok();
  };
  const started = performance.now();
  await setFullscreen(true);
  const opened = await until(() => link().cinemaReady, 30000);
  const openMs = Math.round(performance.now() - started);
  await wait(1500); // let it draw for a moment
  await setFullscreen(false);
  const closed = await until(() => !link().cinema, 10000);
  return { ok: opened && closed, opened, closed, openMs };
}
