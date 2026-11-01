import { useEffect, useMemo, useRef } from 'react';
import { motion } from 'framer-motion';
import { EyeOff, Keyboard, Maximize, Palette, Pause, Play, Repeat, SlidersHorizontal, Square } from 'lucide-react';
import { engine } from '../../lib/audio/playbackEngine';
import { formatTime } from '../../lib/format';
import { useSessionStore } from '../../store/sessionStore';
import { meters } from '../../lib/bridge/link';
import { getField, subscribeFields } from '../../lib/visualization/audioField';
import { setFullscreen } from '../../lib/bridge/native';
import { IconButton } from './controls';

const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2];

function niceStep(duration: number): number {
  const target = duration / 6;
  return [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800].find((s) => s >= target) ?? 3600;
}

const tenths = (t: number) => `${formatTime(t)}.${Math.floor((t % 1) * 10)}`;

/** One row per layer in its colour: note density for MIDI, loudness for audio. */
function DensityStrip() {
  const timeline = useSessionStore((s) => s.timeline);
  const count = useSessionStore((s) => s.settings.layerCount);
  const colors = useSessionStore((s) => s.layers.map((l) => l.visual.color).join(','));
  const live = useSessionStore((s) => s.host.playing);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const draw = () => {
      const c = canvas.current;
      const ctx = c?.getContext('2d');
      if (!c || !ctx) return;
      const W = (c.width = 1200);
      const H = (c.height = 48);
      ctx.clearRect(0, 0, W, H);
      const rowH = H / count;
      const colorList = colors.split(',');
      for (let i = 0; i < count; i++) {
        ctx.fillStyle = colorList[i];
        const t = timeline.tracks[i];
        if (t) {
          for (let n = 0; n < t.count; n++) {
            const x = (t.start[n] / timeline.duration) * W;
            const w = Math.max(1, ((t.end[n] - t.start[n]) / timeline.duration) * W);
            ctx.globalAlpha = 0.15 + 0.4 * t.velocity[n];
            ctx.fillRect(x, i * rowH + 2, w, rowH - 4);
          }
        }
        const field = getField(timeline.audioKeys[i]);
        if (field?.hasData) {
          const buckets = 300;
          const levels = field.levels(timeline.duration, buckets);
          const bw = W / buckets;
          for (let b = 0; b < buckets; b++) {
            if (levels[b] <= 0.02) continue;
            ctx.globalAlpha = Math.min(0.75, 0.1 + levels[b] * 0.9);
            ctx.fillRect(b * bw, i * rowH + 2, bw + 0.5, rowH - 4);
          }
        }
      }
      ctx.globalAlpha = 1;
    };
    draw();
    const unsubscribe = subscribeFields(draw);
    // Captures grow while the DAW plays.
    const id = live ? window.setInterval(draw, 1000) : 0;
    return () => {
      unsubscribe();
      window.clearInterval(id);
    };
  }, [timeline, colors, count, live]);
  return <canvas ref={canvas} className="density" aria-hidden />;
}

function Timeline() {
  const duration = useSessionStore((s) => s.timeline.duration);
  const hostDriven = useSessionStore((s) => s.hostDriven);
  const seek = useSessionStore((s) => s.seek);
  const input = useRef<HTMLInputElement>(null);
  const fill = useRef<HTMLDivElement>(null);
  const time = useRef<HTMLSpanElement>(null);
  const dragging = useRef(false);

  useEffect(() => {
    let raf = 0;
    let shown = '';
    const loop = () => {
      const t = engine.getTime();
      const d = engine.getDuration();
      if (fill.current) fill.current.style.transform = `translateX(${(Math.min(1, t / d) - 1) * 100}%)`; // compositor-only
      if (input.current && !dragging.current) input.current.value = String(t);
      const text = tenths(engine.isHostDriven() ? engine.getVirtualTime() : t);
      if (time.current && text !== shown) {
        shown = text;
        time.current.textContent = text;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  const ticks = useMemo(() => {
    const step = niceStep(duration);
    const out: number[] = [];
    for (let t = 0; t <= duration - step * 0.5; t += step) out.push(t);
    return out;
  }, [duration]);

  return (
    <div className="deck-cell deck-timeline">
      <span ref={time} className="readout" aria-live="off">
        0:00.0
      </span>
      <div className={`scrubber ${hostDriven ? 'is-following' : ''}`} title={hostDriven ? 'Following your DAW — seek there' : undefined}>
        <div className="scrub-track">
          <DensityStrip />
          <div className="scrub-fill" ref={fill} />
          <input
            ref={input}
            type="range"
            aria-label="Playback position"
            min={0}
            max={duration}
            step={0.01}
            defaultValue={0}
            disabled={hostDriven}
            onPointerDown={() => (dragging.current = true)}
            onPointerUp={() => (dragging.current = false)}
            onChange={(e) => seek(Number(e.target.value))}
          />
        </div>
        <div className="ticks" aria-hidden>
          {ticks.map((t) => (
            <span key={t} style={{ left: `${(t / duration) * 100}%` }}>
              {formatTime(t)}
            </span>
          ))}
        </div>
      </div>
      <span className="readout-total">{formatTime(duration)}</span>
    </div>
  );
}

/** DAW sync: lit while your DAW's transport drives TIDAL; click to stop following it. */
function DawChip() {
  const follow = useSessionStore((s) => s.followHost);
  const host = useSessionStore((s) => s.host);
  const hostDriven = useSessionStore((s) => s.hostDriven);
  const plugin = useSessionStore((s) => s.link.plugin);
  const setFollowHost = useSessionStore((s) => s.setFollowHost);
  const bpm = host.valid && host.bpm > 0 ? `${Math.round(host.bpm * 10) / 10} BPM` : 'no tempo';
  const tip = !follow
    ? 'Not following the DAW: TIDAL runs on its own transport. Click to follow your DAW again.'
    : hostDriven
      ? 'Following your DAW: its playhead and tempo drive TIDAL. Click to run TIDAL on its own.'
      : 'Following your DAW. Press play there, or preview here with Space while it is stopped.';
  return (
    <button
      type="button"
      className={`daw-chip ${follow ? '' : 'is-off'} ${hostDriven ? 'is-live' : ''}`}
      onClick={() => setFollowHost(!follow)}
      data-tip={tip}
      aria-pressed={follow}
      aria-label={tip}
    >
      <span className="daw-dot" />
      <span className="daw-label">{follow ? (plugin ? 'DAW' : 'Host') : 'Free'}</span>
      <span className="daw-bpm">
        {bpm}
        {host.valid && follow ? ` · ${host.sigNum}/${host.sigDen}` : ''}
      </span>
    </button>
  );
}

/** Level of this track (the master), and whether it is being recorded for exports. */
function MasterMeter() {
  const bars = useRef<(HTMLDivElement | null)[]>([]);
  const peaks = useRef<(HTMLDivElement | null)[]>([]);
  const playing = useSessionStore((s) => s.host.playing);
  const captured = useSessionStore((s) => s.masterCaptured);
  useEffect(() => {
    let raf = 0;
    const smooth = [0, 0];
    const toMeter = (a: number) => Math.max(0, Math.min(1, (20 * Math.log10(Math.max(a, 1e-6)) + 60) / 60));
    const loop = () => {
      for (let c = 0; c < 2; c++) {
        const target = toMeter(meters.main[c] ?? 0);
        smooth[c] += (target - smooth[c]) * (target > smooth[c] ? 0.5 : 0.12);
        const bar = bars.current[c];
        if (bar) bar.style.transform = `scaleX(${smooth[c]})`;
        const peak = peaks.current[c];
        if (peak) peak.style.left = `${toMeter(meters.main[c + 2] ?? 0) * 100}%`;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);
  const title = playing
    ? `Recording this track for exports · ${formatTime(captured)} so far`
    : captured > 0
      ? `${formatTime(captured)} of this track recorded for exports`
      : 'This track’s level. Press play in your DAW to record it for exports.';
  return (
    <div className="meter-cell" title={title}>
      <span className={`capture-dot ${playing ? 'is-on' : ''}`} aria-hidden />
      <div className="meter" aria-label="Master level">
        {[0, 1].map((c) => (
          <div key={c} className="meter-row">
            <div className="meter-fill" ref={(el) => void (bars.current[c] = el)} />
            <div className="meter-peak" ref={(el) => void (peaks.current[c] = el)} />
          </div>
        ))}
      </div>
    </div>
  );
}

export function TransportBar() {
  const playing = useSessionStore((s) => s.playing);
  const hostDriven = useSessionStore((s) => s.hostDriven);
  const loop = useSessionStore((s) => s.loop);
  const speed = useSessionStore((s) => s.speed);
  const viewMode = useSessionStore((s) => s.settings.viewMode);
  const settingsOpen = useSessionStore((s) => s.settingsOpen);
  const settingsTab = useSessionStore((s) => s.settingsTab);
  const looks = settingsTab === 'presets' || settingsTab === 'vibe';
  const view = useSessionStore((s) => s.link.view);
  const st = useSessionStore.getState();
  const daw = hostDriven ? ' — your DAW is playing' : '';

  return (
    <motion.footer
      className="module deck"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 8 }}
      transition={{ duration: 0.16 }}
    >
      <div className="deck-cell deck-transport">
        <IconButton size="lg" tip={hostDriven ? 'Your DAW is playing' : playing ? 'Pause (Space)' : 'Play (Space)'} onClick={st.togglePlay} className="play-btn" disabled={hostDriven}>
          {playing ? <Pause size={18} /> : <Play size={18} />}
        </IconButton>
        <IconButton tip={`Stop and return to start (S)${daw}`} onClick={st.stop} disabled={hostDriven}>
          <Square size={14} />
        </IconButton>
        <IconButton tip={loop ? 'Loop on (L)' : 'Loop off (L)'} active={loop} onClick={() => st.setLoop(!loop)}>
          <Repeat size={14} />
        </IconButton>
        <DawChip />
      </div>

      <Timeline />

      <div className="deck-cell">
        <div className="segmented" role="radiogroup" aria-label="Terrain time view">
          {(['full', 'window'] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={viewMode === m}
              className={viewMode === m ? 'is-active' : ''}
              data-tip={m === 'full' ? 'Whole song on the terrain (V)' : 'Scrolling time window (V)'}
              onClick={() => st.setSettings({ viewMode: m })}
            >
              {m === 'full' ? 'Song' : 'Window'}
            </button>
          ))}
        </div>
        <select className="select" aria-label="Preview speed" title="Speed of TIDAL's own transport" value={speed} disabled={hostDriven} onChange={(e) => st.setSpeed(Number(e.target.value))}>
          {SPEEDS.map((s) => (
            <option key={s} value={s}>
              {s}×
            </option>
          ))}
        </select>
      </div>

      <div className="deck-cell">
        <MasterMeter />
      </div>

      <div className="deck-cell deck-utility">
        <IconButton tip="Hide interface (H)" onClick={() => st.setUi({ uiVisible: false })}>
          <EyeOff size={14} />
        </IconButton>
        {view === 1 && (
          <IconButton tip="Full screen (F)" onClick={() => void setFullscreen(true)}>
            <Maximize size={14} />
          </IconButton>
        )}
        <IconButton tip="Keyboard shortcuts (?)" tipSide="left" onClick={() => st.setUi({ helpOpen: true })}>
          <Keyboard size={14} />
        </IconButton>
        <IconButton
          tip="Genre presets and vibes"
          tipSide="left"
          active={settingsOpen && looks}
          onClick={() => st.setUi({ settingsOpen: !(settingsOpen && looks), settingsTab: looks ? settingsTab : 'presets' })}
        >
          <Palette size={14} />
        </IconButton>
        <IconButton
          tip="Scene, brand, export"
          tipSide="left"
          active={settingsOpen && !looks}
          onClick={() => st.setUi({ settingsOpen: !(settingsOpen && !looks), settingsTab: looks ? 'scene' : settingsTab })}
        >
          <SlidersHorizontal size={14} />
        </IconButton>
      </div>
    </motion.footer>
  );
}
