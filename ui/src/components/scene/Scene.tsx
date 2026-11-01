import { useEffect, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import type { RootState } from '@react-three/fiber';
import type { QualityLevel } from '../../types';
import { PerformanceMonitor } from '@react-three/drei';
import { engine } from '../../lib/audio/playbackEngine';
import { advanceFrame, frame } from '../../lib/visualization/viewState';
import { beatAt, envelopeAt } from '../../lib/audio/rhythm';
import { saveBlob, timestampedName } from '../../lib/export/capture';
import { OverlayCompositor, overlayOn } from '../../lib/brand/overlayState';
import { capturedBassAt, masterBass } from '../../lib/bridge/link';
import { allFields, getField, setMaxTextureSize } from '../../lib/visualization/audioField';
import { analyse, dropStateAt } from '../../lib/visualization/musicEvents';
import { QUALITY, qualityLevel, useSessionStore, useVibe } from '../../store/sessionStore';
import { MAX_LAYERS } from '../../types';
import { Atmosphere } from './Atmosphere';
import { CameraRig, DEFAULT_CAMERA } from './CameraRig';
import { Landscape } from './Landscape';
import { Props } from './Props';
import { TerrainStack } from './TerrainLayer';
import { PostFx } from './PostFx';
import { Artwork } from './Artwork';

let canvasEl: HTMLCanvasElement | null = null;
const frameTaps = new Set<() => void>();
/** Runs `fn` right after each rendered frame (while the drawing buffer is valid), for live capture. */
export function addFrameTap(fn: () => void): () => void {
  frameTaps.add(fn);
  return () => frameTaps.delete(fn);
}
let rootState: RootState | null = null;
/** The WebGL canvas, for capture. */
export const getSceneCanvas = () => canvasEl;
/** The R3F root, for frame-by-frame rendering (advance / frameloop). */
export const getSceneState = () => rootState;

/** Integrated or software GPUs start Auto quality lower instead of stuttering first. */
function startingQuality(gl: WebGLRenderingContext | WebGL2RenderingContext): QualityLevel {
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
  if (/SwiftShader|llvmpipe|Software|Microsoft Basic/i.test(name)) return 'low';
  if (/Intel|UHD|Iris|Radeon\(TM\) Graphics|Radeon Graphics|Vega \d+ Graphics|Mali|Adreno|PowerVR/i.test(name)) return 'medium';
  return 'high';
}

/** Runs first every frame: advances the shared view state from the clock. */
function FrameDriver() {
  const motion = useRef(new Array<number>(MAX_LAYERS).fill(1));
  useFrame((_, dt) => {
    engine.update();
    const s = useSessionStore.getState();
    for (let i = 0; i < MAX_LAYERS; i++) motion.current[i] = s.layers[i].visual.motion * s.settings.animation;
    const step = Math.min(Math.max(dt, 0), 0.1);
    advanceFrame(step, {
      virtualTime: engine.getVirtualTime(),
      duration: s.timeline.duration,
      loop: engine.isLooping(),
      playing: engine.isPlaying(),
      rate: engine.getRate(),
      mode: s.settings.viewMode,
      windowSeconds: s.settings.windowSeconds,
      motion: motion.current,
      cursor: cursorFraction(s),
    });
    // Rhythm for the scenery: a pure function of song time, so videos move exactly like playback.
    frame.beat = beatAt(frame.songTime, s.timeline.bpm);
    const live = engine.isPlaying() || s.rendering !== null;
    let level: number;
    if (engine.isHostDriven()) {
      // The DAW is playing: the master's low end as it is heard.
      level = masterBass.live;
    } else {
      const captured = capturedBassAt(frame.songTime);
      level =
        captured ??
        (s.audio?.status === 'ready' ? envelopeAt(s.audio.bass, frame.songTime - s.audio.offset) : envelopeAt(s.timeline.bass, frame.songTime));
    }
    frame.bass += ((live ? level : 0) - frame.bass) * (1 - Math.exp(-step * 40));
    // Hits gathered by the sheets last frame; drops and builds from the song's spectrogram.
    frame.hit = live ? frame.hitAcc : 0;
    frame.hitAcc = 0;
    const drops = live ? dropTimes(s.timeline.audioKeys) : [];
    const d = dropStateAt(drops, frame.songTime);
    frame.drop = d.hit;
    frame.build = d.build;
  }, -1);
  return null;
}

/** Drops in the master (or, without one, the first audio layer with data). */
function dropTimes(keys: (string | null)[]): number[] {
  for (const key of ['main', ...keys]) {
    const f = key ? getField(key) : null;
    if (f?.hasData) return analyse(f).drops;
  }
  return [];
}

/** Where the playhead sits in the scrolling window: further right when only live audio is shown. */
function cursorFraction(s: ReturnType<typeof useSessionStore.getState>) {
  const shown = s.slots.slice(0, s.settings.layerCount).filter((slot) => slot.visible);
  const allLive = shown.length > 0 && shown.every((slot) => slot.source.kind === 'live');
  return allLive ? 0.8 : 0.38;
}

/** Captures the composited frame right after post-processing renders (priority 1). */
function ScreenshotTaker() {
  const token = useSessionStore((s) => s.screenshotToken);
  const pending = useRef(false);
  const gl = useThree((s) => s.gl);
  useEffect(() => {
    if (token > 0) pending.current = true;
  }, [token]);
  useFrame(() => {
    if (!pending.current) return;
    pending.current = false;
    // With a title or logo, the picture goes through the same 2D overlay videos get (title fully in).
    const target = overlayOn() ? new OverlayCompositor(gl.domElement.width, gl.domElement.height) : null;
    target?.draw(gl.domElement, 3, frame.bass);
    (target?.canvas ?? gl.domElement).toBlob((blob) => blob && void saveBlob(blob, timestampedName('png'), 'PNG'), 'image/png');
  }, 2);
  return null;
}

/** After the composer (priority 1) and the screenshot (2): hands the finished frame to recorders. */
function FrameTapper() {
  useFrame(() => {
    for (const fn of frameTaps) fn();
  }, 3);
  return null;
}

export function Scene({ fixedDpr, paused = false }: { fixedDpr?: number; paused?: boolean }) {
  const level = useSessionStore(qualityLevel);
  const vibe = useVibe();
  const auto = useSessionStore((s) => s.settings.quality === 'auto');
  const lowerAutoQuality = useSessionStore((s) => s.lowerAutoQuality);
  return (
    <Canvas
      frameloop={paused ? 'never' : 'always'}
      dpr={fixedDpr ?? QUALITY[level].dpr}
      gl={{ antialias: false, alpha: false, powerPreference: 'high-performance', stencil: false }}
      camera={{ position: DEFAULT_CAMERA.position, fov: 32, near: 0.1, far: 400 }}
      onCreated={(state) => {
        canvasEl = state.gl.domElement;
        rootState = state;
        setMaxTextureSize(state.gl.capabilities.maxTextureSize);
        useSessionStore.getState().setAutoLevel(startingQuality(state.gl.getContext()));
        // Dev-only handles for inspecting the app from the console.
        if (import.meta.env.DEV) Object.assign(window, { __tidal: state, __store: useSessionStore, __engine: engine, __fields: allFields });
      }}
    >
      <color attach="background" args={[vibe.sky[1]]} />
      {/* Steps down only: each switch rebuilds geometry, so stepping back up would stutter repeatedly. */}
      {auto && !fixedDpr && <PerformanceMonitor onDecline={lowerAutoQuality} />}
      <FrameDriver />
      <Atmosphere />
      <Landscape />
      <Props />
      <TerrainStack />
      <Artwork />
      <CameraRig />
      <PostFx />
      <ScreenshotTaker />
      <FrameTapper />
    </Canvas>
  );
}
