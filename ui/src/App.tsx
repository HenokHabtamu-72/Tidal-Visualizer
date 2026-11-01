import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Keyboard, Minimize, Upload, X } from 'lucide-react';
import { Scene } from './components/scene/Scene';
import { MidiUploadPanel } from './components/ui/MidiUploadPanel';
import { SettingsPanel } from './components/ui/SettingsPanel';
import { TransportBar } from './components/ui/TransportBar';
import { OverlayLayer } from './components/ui/OverlayLayer';
import { IconButton } from './components/ui/controls';
import { cancelRender, stopRecording } from './components/ui/recording';
import { engine } from './lib/audio/playbackEngine';
import { startLink } from './lib/bridge/link';
import { setFullscreen } from './lib/bridge/native';
import { videoSize } from './lib/export/capture';
import type { Aspect } from './lib/export/capture';
import { formatTime } from './lib/format';
import { applySkin } from './lib/theme/skins';
import { hasRealFiles, useSessionStore, useVibe } from './store/sessionStore';

const SHORTCUTS: [string, string][] = [
  ['Space', 'Play / pause'],
  ['S', 'Stop and return to start'],
  ['← / →', 'Seek 5 s (Shift: 1 s)'],
  ['L', 'Toggle loop'],
  ['V', 'Whole song / time window'],
  ['1 – 8', 'Show / hide a layer'],
  ['H', 'Hide / show interface'],
  ['F', 'Full screen (Esc leaves it)'],
  ['C', 'Reset camera'],
  ['O', 'Auto orbit'],
  ['K', 'Play the camera move'],
  ['P', 'Next genre preset (Shift: previous)'],
  ['?', 'This help'],
];

/** Full screen is a separate window (view 2) on the display TIDAL is on. */
function toggleFullscreen() {
  const view = useSessionStore.getState().link.view;
  void setFullscreen(view !== 2).catch(() => undefined);
}

function useKeyboardShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target instanceof Element ? e.target : null;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (el?.closest('input:not([type=range]):not([type=checkbox]), textarea, select, [contenteditable=true]')) return;
      if (el?.matches('input[type=range]') && e.key.startsWith('Arrow')) return;
      const s = useSessionStore.getState();
      if (s.rendering) return; // the render owns the clock and camera until it finishes
      const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      switch (key) {
        case ' ':
          e.preventDefault();
          s.togglePlay();
          break;
        case 's':
        case 'Home':
          s.stop();
          break;
        case 'ArrowLeft':
        case 'ArrowRight': {
          e.preventDefault();
          const d = (e.shiftKey ? 1 : 5) * (key === 'ArrowLeft' ? -1 : 1);
          s.seek(engine.getTime() + d);
          break;
        }
        case 'l':
          s.setLoop(!s.loop);
          break;
        case 'v':
          s.setSettings({ viewMode: s.settings.viewMode === 'full' ? 'window' : 'full' });
          break;
        case 'h':
          s.setUi({ uiVisible: !s.uiVisible });
          break;
        case 'f':
          toggleFullscreen();
          break;
        case 'c':
          s.resetCamera();
          break;
        case 'o':
          s.setSettings({ autoOrbit: !s.settings.autoOrbit });
          break;
        case 'k':
          s.setSettings({ cinematic: !s.settings.cinematic });
          break;
        case 'p':
          s.stepGenrePreset(e.shiftKey ? -1 : 1);
          break;
        case '?':
          s.setUi({ helpOpen: !s.helpOpen });
          break;
        case 'Escape':
          if (s.link.view === 2 && !s.helpOpen && !s.settingsOpen) toggleFullscreen();
          s.setUi({ helpOpen: false, settingsOpen: false });
          break;
        default:
          if (/^[1-8]$/.test(key) && Number(key) <= s.settings.layerCount) s.toggleVisible(Number(key) - 1);
      }
    };
    // Mouse clicks shouldn't leave buttons focused, or Space would re-trigger them instead of play/pause.
    const onPointerUp = () => {
      const a = document.activeElement as HTMLElement | null;
      if (a?.tagName === 'BUTTON') a.blur();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerup', onPointerUp);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerup', onPointerUp);
    };
  }, []);
}

/** Dropping files anywhere (outside a specific slot) fills layers in order. */
function useGlobalDrop() {
  const [over, setOver] = useState(false);
  useEffect(() => {
    let depth = 0;
    const hasFiles = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files');
    const enter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth++;
      setOver(true);
    };
    const leave = () => {
      depth = Math.max(0, depth - 1);
      if (depth === 0) setOver(false);
    };
    const overFn = (e: DragEvent) => hasFiles(e) && e.preventDefault();
    const drop = (e: DragEvent) => {
      e.preventDefault();
      depth = 0;
      setOver(false);
      const files = Array.from(e.dataTransfer?.files ?? []);
      if (files.length) void useSessionStore.getState().loadAny(files);
    };
    window.addEventListener('dragenter', enter);
    window.addEventListener('dragleave', leave);
    window.addEventListener('dragover', overFn);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragenter', enter);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('dragover', overFn);
      window.removeEventListener('drop', drop);
    };
  }, []);
  return over;
}

/**
 * A box of the video's shape (whole multiples of its ratio, 16 × 9, 4 × 5…) fitting the window, with
 * the pixel ratio that makes the canvas exactly `target` in size: used while recording or rendering,
 * and (at the normal pixel ratio) to preview the video frame while Export is open.
 */
function useCaptureBox(target: { width: number; height: number } | null) {
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);
  const width = target?.width ?? 0;
  const height = target?.height ?? 0;
  useEffect(() => {
    if (!width) return setBox(null);
    const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
    const g = gcd(width, height);
    const [rw, rh] = [width / g, height / g];
    const fit = () => {
      const unit = Math.max(1, Math.floor(Math.min(window.innerWidth / rw, window.innerHeight / rh)));
      setBox({ w: unit * rw, h: unit * rh });
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [width, height]);
  return box && width ? { ...box, dpr: (width + 0.25) / box.w } : null;
}

/** Where Reels and TikTok draw their own buttons and captions over a 9:16 video. */
function FrameGuides({ aspect, w, h }: { aspect: Aspect; w: number; h: number }) {
  if (aspect !== '9:16') return null;
  return (
    <div className="frame-guides" style={{ width: w, height: h }} aria-hidden>
      <div className="guide-top" />
      <div className="guide-bottom">
        <span>Captions and buttons on Reels and TikTok</span>
      </div>
      <div className="guide-side" />
    </div>
  );
}

function RenderOverlay() {
  const rendering = useSessionStore((s) => s.rendering);
  if (!rendering) return null;
  const { frame, total, startedAt, phase, size, aspect } = rendering;
  const { width, height } = videoSize(size, aspect);
  const done = frame / total;
  const elapsed = (performance.now() - startedAt) / 1000;
  const eta = done > 0.02 ? (elapsed / done) * (1 - done) : null;
  const label = phase === 'audio' ? 'Preparing audio' : phase === 'saving' ? 'Saving file' : `Frame ${frame.toLocaleString()} / ${total.toLocaleString()}`;
  return (
    <div className="render-overlay" role="dialog" aria-label="Rendering video">
      <div className="module render-card">
        <div className="render-row">
          <strong>
            Rendering {width}×{height}
          </strong>
          <span className="muted">{Math.round(done * 100)}%</span>
        </div>
        <div className="render-bar">
          <div style={{ transform: `scaleX(${done})` }} />
        </div>
        <div className="render-row small">
          <span>{label}</span>
          <span>{eta !== null ? `About ${formatTime(eta)} left` : ''}</span>
        </div>
        <p className="small">Every frame is drawn at exact timing, so the video plays smoothly even if this preview stutters.</p>
        <button type="button" className="btn wide light" onClick={cancelRender}>
          Cancel
        </button>
      </div>
    </div>
  );
}

function Identity() {
  const slots = useSessionStore((s) => s.slots);
  const count = useSessionStore((s) => s.settings.layerCount);
  const demo = slots.some((s) => s.demo);
  const loaded = slots.slice(0, count).filter((s) => (s.midi && !s.demo) || s.stem).length;
  const live = slots.slice(0, count).some((s) => s.source.kind === 'live');
  const playing = useSessionStore((s) => s.host.playing);
  return (
    <motion.div className="identity" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.16 }}>
      <span className="logo-mark" aria-hidden>
        <svg viewBox="0 0 20 20" width="20" height="20">
          <path d="M4 12.5c2-3 4-3 6 0s4 3 6 0M4 8c2-3 4-3 6 0s4 3 6 0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      </span>
      <span className="wordmark">TIDAL</span>
      <span className={`badge ${demo ? 'is-demo' : live || hasRealFiles(slots) ? 'is-live' : ''}`}>{demo ? 'Demo' : live ? (playing ? 'Live' : 'Ready') : hasRealFiles(slots) ? `${loaded} of ${count} files` : 'No sources'}</span>
    </motion.div>
  );
}

function RecordingBadge() {
  const recording = useSessionStore((s) => s.recording);
  const [, tick] = useState(0);
  useEffect(() => {
    if (!recording) return;
    const id = window.setInterval(() => tick((n) => n + 1), 500);
    return () => window.clearInterval(id);
  }, [recording]);
  if (!recording) return null;
  return (
    <button type="button" className="rec-badge" onClick={() => void stopRecording()} title="Stop and save the recording">
      <span className="rec-dot" /> Rec {formatTime((performance.now() - recording.startedAt) / 1000)}
      <span className="muted">
        {recording.size === 'viewport' ? 'Viewport' : Object.values(videoSize(recording.size, recording.aspect)).join('×')} · Stop
      </span>
    </button>
  );
}

function HelpOverlay() {
  const setUi = useSessionStore((s) => s.setUi);
  return (
    <motion.div className="overlay" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.12 }} onClick={() => setUi({ helpOpen: false })}>
      <div className="module help" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Keyboard shortcuts">
        <header className="module-head">
          <span className="module-title">
            <Keyboard size={14} /> Keyboard. <span className="count">Shortcuts.</span>
          </span>
          <IconButton size="sm" tip="Close" tipSide="left" onClick={() => setUi({ helpOpen: false })}>
            <X size={14} />
          </IconButton>
        </header>
        <dl className="shortcut-list">
          {SHORTCUTS.map(([k, d]) => (
            <div key={k}>
              <dt>
                <kbd>{k}</kbd>
              </dt>
              <dd>{d}</dd>
            </div>
          ))}
        </dl>
      </div>
    </motion.div>
  );
}

function CinematicHint() {
  const setUi = useSessionStore((s) => s.setUi);
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    let t = window.setTimeout(() => setVisible(false), 2600);
    const move = () => {
      setVisible(true);
      window.clearTimeout(t);
      t = window.setTimeout(() => setVisible(false), 1800);
    };
    window.addEventListener('pointermove', move);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener('pointermove', move);
    };
  }, []);
  return (
    <button type="button" className={`cinematic-hint ${visible ? 'is-visible' : ''}`} onClick={() => setUi({ uiVisible: true })}>
      <kbd>H</kbd> Show controls
    </button>
  );
}

/** The plug-in window pauses while the full-screen window shows the scene. */
function CinemaOverlay() {
  return (
    <div className="cinema-overlay" role="status">
      <Minimize size={20} />
      <strong>Showing full screen</strong>
      <span className="muted">Press Esc there to come back.</span>
      <button type="button" className="btn light" onClick={() => void setFullscreen(false)}>
        Leave full screen
      </button>
    </div>
  );
}

export default function App() {
  const vibe = useVibe();
  // The interface follows the vibe: type, colours, shapes and panel material.
  useEffect(() => void applySkin(vibe), [vibe]);
  const connected = useSessionStore((s) => s.link.connected);
  if (!connected) return <Startup />;
  return <Main />;
}

function Startup() {
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    startLink().catch((err: Error) => setError(err.message));
  }, []);
  return <div className="app startup">{error && <p className="startup-error">TIDAL could not start: {error}</p>}</div>;
}

function Main() {
  const uiVisible = useSessionStore((s) => s.uiVisible);
  const settingsOpen = useSessionStore((s) => s.settingsOpen);
  const helpOpen = useSessionStore((s) => s.helpOpen);
  const toast = useSessionStore((s) => s.toast);
  const recording = useSessionStore((s) => s.recording);
  const paused = useSessionStore((s) => s.link.cinema && s.link.view === 1);
  const dropping = useGlobalDrop();
  const rendering = useSessionStore((s) => s.rendering);
  const exportAspect = useSessionStore((s) => s.exportAspect);
  // While Export is open, the view takes the video's shape, so what you see is what renders.
  const previewing = useSessionStore((s) => !s.rendering && !s.recording && s.uiVisible && s.settingsOpen && s.settingsTab === 'export' && s.framePreview);
  const box = useCaptureBox(
    rendering
      ? videoSize(rendering.size, rendering.aspect)
      : recording && recording.size !== 'viewport'
        ? videoSize(recording.size, recording.aspect)
        : previewing
          ? videoSize('1080p', exportAspect)
          : null,
  );
  useKeyboardShortcuts();

  return (
    <div className="app">
      <div className={`stage ${box ? 'is-boxed' : ''}`} style={box ? { width: box.w, height: box.h } : undefined}>
        <Scene fixedDpr={previewing ? undefined : box?.dpr} paused={paused} />
        <OverlayLayer />
      </div>
      {previewing && box && <FrameGuides aspect={exportAspect} w={box.w} h={box.h} />}

      <AnimatePresence>
        {uiVisible && (
          <motion.div key="ui" className="ui-layer" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }}>
            <Identity />
            <MidiUploadPanel />
            <AnimatePresence>{settingsOpen && <SettingsPanel key="settings" />}</AnimatePresence>
            <TransportBar />
          </motion.div>
        )}
      </AnimatePresence>

      {!uiVisible && <CinematicHint />}
      <RecordingBadge />
      <RenderOverlay />

      <AnimatePresence>
        {toast && (
          <motion.div key={toast.text} className={`toast ${toast.kind}`} role="status" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }}>
            {toast.text}
            {toast.action && (
              <button type="button" className="toast-action" onClick={toast.action.run}>
                {toast.action.label}
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>{helpOpen && <HelpOverlay key="help" />}</AnimatePresence>
      {paused && <CinemaOverlay />}

      <AnimatePresence>
        {dropping && (
          <motion.div key="drop" className="drop-overlay" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <Upload size={24} />
            <div>Drop up to eight MIDI files and your audio mix</div>
            <span className="muted">MIDI fills free layers in order; an audio file becomes the soundtrack of your videos. Drop on a layer to drive that sheet with it.</span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
