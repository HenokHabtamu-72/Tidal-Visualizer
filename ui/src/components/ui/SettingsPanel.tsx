import { useMemo, useState } from 'react';
import type { CSSProperties } from 'react';
import { motion } from 'framer-motion';
import { Camera, Circle, Eye, EyeOff, FolderOpen, ImageIcon, Palette, Radio, RotateCcw, Save, Square, Trash, Upload, X } from 'lucide-react';
import type { Quality } from '../../types';
import { supportedVideoFormats, videoSize } from '../../lib/export/capture';
import type { Aspect, VideoSize } from '../../lib/export/capture';
import { getField } from '../../lib/visualization/audioField';
import { analyse, bestWindow } from '../../lib/visualization/musicEvents';
import { summarizeTempo } from '../../lib/midi/timeline';
import { formatTime } from '../../lib/format';
import { VIBES } from '../../lib/visualization/vibes';
import { ARRANGEMENTS } from '../../lib/visualization/arrangements';
import { CAMERA_MOVES } from '../../lib/visualization/cinematic';
import { editKey, objectsFor } from '../../lib/visualization/sceneObjects';
import type { ObjectEdit, SceneObject } from '../../lib/visualization/sceneObjects';
import { ArrangementIcon } from './thumbnails';
import models from '../../assets/models/models.json';
import { useSessionStore, useVibe } from '../../store/sessionStore';
import type { ArtworkShow, MirrorMode, SoundtrackChoice } from '../../store/sessionStore';
import { ARTWORK, LOGO } from '../../lib/brand/images';
import type { ImageSlot } from '../../lib/brand/images';
import type { LogoCorner, TitlePlace, TitleShow } from '../../lib/brand/overlay';
import { IconButton, Section, Segmented, Slider, Toggle } from './controls';
import { renderVideo, resolveSoundtrack, startRecording, stopRecording } from './recording';
import { chooseExportFolder, openExportFolder, openUrl, setMode } from '../../lib/bridge/native';
import { displayStyle, skinOf } from '../../lib/theme/skins';

const pct = (v: number) => `${Math.round(v * 100)}%`;
const x2 = (v: number) => `${v.toFixed(2)}×`;
const signed = (v: number) => `${v > 0 ? '+' : ''}${v.toFixed(1)}`;
const degrees = (v: number) => `${Math.round(v)}°`;
const MOVE_OPTIONS = CAMERA_MOVES.map((m) => ({ value: m.id, label: m.label, hint: m.hint }));

/** One slider for everything that shakes and pulses with the music (objects and the camera). */
function VibrationSlider() {
  const vibration = useSessionStore((s) => s.settings.vibration);
  const setSettings = useSessionStore((s) => s.setSettings);
  return (
    <Slider
      label="Vibration"
      value={vibration}
      min={0}
      max={1.5}
      onChange={(v) => setSettings({ vibration: v })}
      format={pct}
      hint="How much the objects and the camera shake with the bass and pulse on the beat (0 = perfectly calm)"
    />
  );
}

function CameraMoveField({ label }: { label: string }) {
  const cameraMove = useSessionStore((s) => s.settings.cameraMove);
  const setSettings = useSessionStore((s) => s.setSettings);
  return <Segmented label={label} value={cameraMove} onChange={(v) => setSettings({ cameraMove: v })} options={MOVE_OPTIONS} />;
}

function TempoSection() {
  const settings = useSessionStore((s) => s.settings);
  const slots = useSessionStore((s) => s.slots);
  const setSettings = useSessionStore((s) => s.setSettings);
  const summary = useMemo(() => summarizeTempo(slots.map((s) => (s.source.kind === 'midi' ? (s.midi?.info ?? null) : null))), [slots]);
  const host = useSessionStore((s) => s.host);
  const dawBpm = host.valid && host.bpm > 0 ? Math.round(host.bpm * 100) / 100 : null;
  const auto = dawBpm ?? summary.suggested;
  const master = settings.masterBpm ?? auto;
  const loaded = summary.bpms.some((b) => b !== null);

  return (
    <Section title="Tempo" sub="One grid or many.">
      <Segmented
        value={settings.tempoMode}
        onChange={(tempoMode) => setSettings({ tempoMode })}
        options={[
          { value: 'file', label: 'File timing', hint: 'Each file plays with its own tempo map; all start at 0:00' },
          { value: 'common', label: 'Common BPM', hint: 'Re-time every file from its ticks at one master tempo' },
        ]}
      />
      {loaded && (
        <div className="tempo-list">
          {summary.bpms.map((b, i) =>
            b === null ? null : (
              <span key={i} className={summary.conflict ? 'warn' : ''}>
                {String(i + 1).padStart(2, '0')} {b} bpm
                {summary.missing[i] && ' (assumed)'}
                {summary.variable[i] && ' (varies)'}
              </span>
            ),
          )}
        </div>
      )}
      {summary.conflict && settings.tempoMode === 'file' && (
        <div className="notice warn">
          <div>Tempos differ between files. Common BPM puts every file on one grid.</div>
        </div>
      )}
      <div className={`field is-stacked ${settings.tempoMode === 'common' ? '' : 'is-disabled'}`}>
        <div className="field-row">
          <label htmlFor="master-bpm" className="field-label">
            Master BPM
          </label>
          <button type="button" className="link" onClick={() => setSettings({ masterBpm: null })} disabled={settings.masterBpm === null}>
            auto {auto}
            {dawBpm ? ' (DAW)' : ''}
          </button>
        </div>
        <input
          id="master-bpm"
          className="number"
          type="number"
          min={20}
          max={300}
          step={0.5}
          value={master}
          disabled={settings.tempoMode !== 'common'}
          onChange={(e) => {
            const v = Number(e.target.value);
            if (v >= 20 && v <= 300) setSettings({ masterBpm: v });
          }}
        />
      </div>
    </Section>
  );
}

function PresetSection() {
  const presets = useSessionStore((s) => s.presets);
  const { savePreset, loadPreset, deletePreset, resetDefaults } = useSessionStore.getState();
  const [name, setName] = useState('');
  return (
    <Section title="Presets" sub="Save the look.">
      <form
        className="inline-form"
        onSubmit={(e) => {
          e.preventDefault();
          savePreset(name);
          setName('');
        }}
      >
        <input className="text" placeholder="Preset name" aria-label="Preset name" value={name} maxLength={32} onChange={(e) => setName(e.target.value)} />
        <button type="submit" className="btn">
          <Save size={14} /> Save
        </button>
      </form>
      {presets.length > 0 && (
        <ul className="preset-list">
          {presets.map((p) => (
            <li key={p.id}>
              <button type="button" className="preset-name" onClick={() => loadPreset(p.id)} title="Load preset">
                {p.name}
              </button>
              <IconButton size="sm" tip="Delete preset" tipSide="left" onClick={() => deletePreset(p.id)}>
                <Trash size={12} />
              </IconButton>
            </li>
          ))}
        </ul>
      )}
      <button type="button" className="text-btn" onClick={resetDefaults}>
        <RotateCcw size={12} /> Reset all visual settings
      </button>
    </Section>
  );
}

const SOUNDTRACKS: { value: SoundtrackChoice; label: string; hint: string }[] = [
  { value: 'auto', label: 'Auto', hint: 'The master recording if there is one, else your soundtrack file, else the synth voices' },
  { value: 'master', label: 'Master', hint: 'What passed through this track while your DAW played' },
  { value: 'file', label: 'File', hint: 'Your soundtrack file (Layers → Soundtrack file)' },
  { value: 'synth', label: 'Synth', hint: 'The MIDI layers played by TIDAL’s synth voices' },
  { value: 'none', label: 'None', hint: 'A silent video' },
];

function SoundtrackField() {
  const choice = useSessionStore((s) => s.soundtrack);
  const captured = useSessionStore((s) => s.masterCaptured);
  const audio = useSessionStore((s) => s.audio);
  const setSoundtrack = useSessionStore((s) => s.setSoundtrack);
  useSessionStore((s) => s.timeline.version);
  const resolved = resolveSoundtrack(choice);
  const status =
    resolved === 'master'
      ? `The master as recorded (${formatTime(captured)} so far). Play the song once in your DAW, or bounce it, to record all of it.`
      : resolved === 'file'
        ? `Your file “${audio?.info.fileName}”, at its sync offset.`
        : resolved === 'synth'
          ? 'The MIDI layers, played by the synth voices.'
          : choice === 'none'
            ? 'No sound.'
            : 'Nothing to use yet: play your song in the DAW, or load a soundtrack file.';
  return (
    <div className="field is-stacked">
      <Segmented label="Soundtrack" value={choice} onChange={setSoundtrack} options={SOUNDTRACKS} />
      <p className="small">{status}</p>
    </div>
  );
}

function ExportFolder() {
  const folder = useSessionStore((s) => s.link.exportFolder);
  const plugin = useSessionStore((s) => s.link.plugin);
  if (!plugin) return null;
  const change = async () => {
    const r = await chooseExportFolder().catch(() => null);
    if (r?.folder) useSessionStore.setState((s) => ({ link: { ...s.link, exportFolder: r.folder } }));
  };
  return (
    <div className="folder-row">
      <span className="field-label">Saves to</span>
      <span className="folder-path" title={folder}>
        {folder}
      </span>
      <button type="button" className="text-btn" onClick={() => void change()}>
        Change
      </button>
      <button type="button" className="text-btn" onClick={() => void openExportFolder()}>
        <FolderOpen size={12} /> Open
      </button>
    </div>
  );
}

const FRAMES: { value: Aspect; label: string; hint: string }[] = [
  { value: '16:9', label: '16:9', hint: 'Wide, for screens and YouTube' },
  { value: '9:16', label: '9:16', hint: 'Vertical, for Reels, Shorts and TikTok' },
  { value: '4:5', label: '4:5', hint: 'Portrait feed post: the tallest Instagram allows in the feed' },
  { value: '1:1', label: '1:1', hint: 'Square feed post' },
];

/** Clip lengths (seconds); 0 = the whole song. */
const LENGTHS = [
  { value: '0', label: 'Song', hint: 'The whole song' },
  { value: '15', label: '15 s', hint: 'A 15-second clip' },
  { value: '30', label: '30 s', hint: 'A 30-second clip' },
  { value: '60', label: '60 s', hint: 'A 60-second clip' },
];

/** The song's drops and its most intense stretch, from the master (or the first audio layer). */
function songMoments(clip: number, bpm: number) {
  const s = useSessionStore.getState();
  for (const key of ['main', ...s.timeline.audioKeys]) {
    const f = key ? getField(key) : null;
    if (!f?.hasData) continue;
    const { energy, drops } = analyse(f);
    return { best: clip > 0 ? bestWindow(energy, clip, bpm) : 0, drops };
  }
  return { best: 0, drops: [] as number[] };
}

function ExportSection() {
  const formats = useMemo(supportedVideoFormats, []);
  const canRender = typeof VideoEncoder !== 'undefined';
  const recording = useSessionStore((s) => s.recording);
  const duration = useSessionStore((s) => s.timeline.duration);
  const bpm = useSessionStore((s) => s.timeline.bpm);
  const hostDriven = useSessionStore((s) => s.hostDriven);
  const choice = useSessionStore((s) => s.soundtrack);
  const takeScreenshot = useSessionStore((s) => s.takeScreenshot);
  const cameraMove = useSessionStore((s) => s.settings.cameraMove);
  const aspect = useSessionStore((s) => s.exportAspect);
  const framePreview = useSessionStore((s) => s.framePreview);
  const setUi = useSessionStore((s) => s.setUi);
  const [mode, setMode] = useState<'render' | 'live'>(canRender ? 'render' : 'live');
  const [renderSize, setRenderSize] = useState<VideoSize>('1080p');
  const [size, setSize] = useState<'viewport' | '1080p' | '720p'>('1080p');
  // Only a wide video can be the window itself; other frames record at a fixed size.
  const liveSize = aspect !== '16:9' && size === 'viewport' ? '1080p' : size;
  const dims = (v: VideoSize) => Object.values(videoSize(v, aspect)).join('×');
  const [fps, setFps] = useState('60');
  const [format, setFormat] = useState(formats[0]?.mime ?? '');
  const [fromStart, setFromStart] = useState(true);
  const [withAudio, setWithAudio] = useState(true);
  const [clip, setClip] = useState(0);
  const [clipStart, setClipStart] = useState<number | null>(null);
  const chosen = formats.find((f) => f.mime === format) ?? formats[0];
  const resolved = resolveSoundtrack(choice);
  const soundLabel = resolved === 'master' ? ' + master' : resolved === 'file' ? ' + your audio' : resolved === 'synth' ? ' + synth audio' : '';
  const moments = useMemo(() => songMoments(clip, bpm), [clip, bpm, duration]);
  const bar = 240 / Math.min(300, Math.max(30, bpm || 120));
  const latest = Math.max(0, duration - clip);
  const start = clip > 0 ? Math.min(latest, clipStart ?? moments.best) : 0;
  const length = clip > 0 ? Math.min(clip, duration + 1 - start) : duration + 1;
  // The build leading into a drop belongs in the clip: start two bars before it.
  const fromDrop = moments.drops.find((d) => d > 2 * bar + 1) ?? moments.drops[0];

  return (
    <Section title="Export" sub="Labels included.">
      <button type="button" className="btn wide" onClick={takeScreenshot}>
        <Camera size={14} /> Save PNG
      </button>
      {canRender && (
        <Segmented
          label="Video"
          value={mode}
          onChange={setMode}
          options={[
            { value: 'render', label: 'Render (smooth)', hint: 'Frame by frame at exact timing; smooth on any computer' },
            { value: 'live', label: 'Record live', hint: 'Real time, including your camera moves; needs a fast computer' },
          ]}
        />
      )}
      <Segmented label="Frame" value={aspect} onChange={(exportAspect) => setUi({ exportAspect })} options={FRAMES} />
      <Toggle label="Preview the frame here" checked={framePreview} onChange={(v) => setUi({ framePreview: v })} hint="While Export is open, the view takes the video's shape (with the Reels and TikTok button areas on 9:16)" />
      <CameraMoveField label="Camera" />
      <VibrationSlider />
      {mode === 'render' ? (
        <>
          <SoundtrackField />
          <div className="grid-2">
            <Segmented label="Size" value={renderSize} onChange={setRenderSize} options={[{ value: '2160p', label: '4K', hint: dims('2160p') }, { value: '1080p', label: dims('1080p') }, { value: '720p', label: dims('720p') }]} />
            <Segmented label="FPS" value={fps} onChange={setFps} options={[{ value: '30', label: '30' }, { value: '60', label: '60' }]} />
          </div>
          <Segmented
            label="Length"
            value={String(clip)}
            onChange={(v) => {
              setClip(Number(v));
              setClipStart(null);
            }}
            options={LENGTHS}
          />
          {clip > 0 && (
            <>
              <Slider label="Starts at" value={start} min={0} max={Math.max(0.01, latest)} step={0.01} onChange={(v) => setClipStart(Math.round(v / bar) * bar)} format={(v) => formatTime(v)} hint="Snaps to the bar lines" />
              <div className="row-actions">
                <button type="button" className="text-btn" onClick={() => setClipStart(moments.best)} title="The fullest-sounding stretch of the song">
                  Best part
                </button>
                <button type="button" className="text-btn" disabled={fromDrop === undefined} onClick={() => fromDrop !== undefined && setClipStart(Math.max(0, fromDrop - 2 * bar))} title="Two bars of build, then the drop">
                  From the drop
                </button>
                <span className="small">
                  {formatTime(start)}–{formatTime(start + length)}
                </span>
              </div>
            </>
          )}
          <button
            type="button"
            className="btn wide primary"
            onClick={() => void renderVideo({ size: renderSize, aspect, fps: Number(fps), camera: cameraMove, soundtrack: choice, start, length: clip > 0 ? length : undefined })}
          >
            <Circle size={12} /> Render {clip > 0 ? `${clip} s clip` : `video (${formatTime(duration + 1)})`}
            {soundLabel}
          </button>
          <p className="small">
            Draws every frame at exact timing and saves an MP4. Smooth even on a slow laptop; slower machines just take longer{renderSize === '2160p' ? ', and 4K takes about four times as long as 1080p' : ''}.
          </p>
        </>
      ) : !canRender && formats.length === 0 ? (
        <p className="small">This system’s web view cannot record video.</p>
      ) : (
        <>
          <Segmented
            label="Video size"
            value={liveSize}
            onChange={setSize}
            options={
              aspect === '16:9'
                ? [
                    { value: '1080p', label: dims('1080p') },
                    { value: 'viewport', label: 'viewport' },
                  ]
                : [
                    { value: '1080p', label: dims('1080p') },
                    { value: '720p', label: dims('720p') },
                  ]
            }
          />
          <div className="grid-2">
            <Segmented label="FPS" value={fps} onChange={setFps} options={[{ value: '30', label: '30' }, { value: '60', label: '60' }]} />
            {!canRender && chosen && (
              <Segmented label="Format" value={chosen.mime} onChange={setFormat} options={formats.map((f) => ({ value: f.mime, label: f.ext, hint: f.label }))} />
            )}
          </div>
          {canRender && <Toggle label="With this track’s sound (the master)" checked={withAudio} onChange={setWithAudio} />}
          <Toggle
            label={hostDriven ? 'Follows your DAW: start and stop it there' : `One full pass from 0:00 (${formatTime(duration)})`}
            checked={fromStart && !hostDriven}
            onChange={setFromStart}
          />
          {recording ? (
            <button type="button" className="btn wide primary is-recording" onClick={() => void stopRecording()}>
              <Square size={12} /> Stop and save
            </button>
          ) : (
            <button
              type="button"
              className="btn wide primary"
              onClick={() =>
                void startRecording({ size: liveSize, aspect, fps: Number(fps), format: chosen ?? { id: 'mp4', label: 'MP4', mime: 'video/mp4', ext: 'mp4' }, fromStart, withAudio: canRender && withAudio })
              }
            >
              <Circle size={12} /> Record video{canRender && withAudio ? ' + sound' : ''}
            </button>
          )}
          <p className="small">
            Records the view in real time, with the sound that passes through this track while you record. Plays the camera move you picked (Your view keeps your own).
            Layer labels are recorded; panels stay out.
          </p>
        </>
      )}
      <ExportFolder />
    </Section>
  );
}

function InstanceSection() {
  const plugin = useSessionStore((s) => s.link.plugin);
  const view = useSessionStore((s) => s.link.view);
  if (!plugin || view !== 1) return null;
  return (
    <Section title="This TIDAL" sub="Visualizer or Send.">
      <p className="small">
        This instance shows the 3D view. On any other track, TIDAL opens as a Send: its sound becomes a layer here. You can turn this one into a Send too.
      </p>
      <button type="button" className="text-btn" onClick={() => void setMode('send')}>
        <Radio size={12} /> Use this TIDAL as a Send
      </button>
    </Section>
  );
}

function VibeSection() {
  const current = useSessionStore((s) => s.settings.vibe);
  const setVibe = useSessionStore((s) => s.setVibe);
  return (
    <Section title="Vibe" sub="Change the whole world.">
      <div className="vibe-grid">
        {VIBES.map((v) => (
          <button
            key={v.id}
            type="button"
            className={`vibe ${v.id === current ? 'is-active' : ''}`}
            aria-pressed={v.id === current}
            title={`${v.name} · based on “${v.ref}” · ${skinOf(v.id).name} interface · recolours the layers`}
            onClick={() => setVibe(v.id)}
          >
            <span
              className={`vibe-preview is-${v.style}`}
              style={{ '--top': v.sky[0], '--horizon': v.sky[1], '--glow': v.sky[2], '--ground': v.ground ?? v.sky[1] } as CSSProperties}
            >
              {v.palette.map((c, i) => (
                <i key={i} style={{ '--c': c, '--i': i } as CSSProperties} />
              ))}
            </span>
            <span className="vibe-name" style={displayStyle(skinOf(v.id), 12.5)}>
              {v.name}
            </span>
            <span className="vibe-ref">{skinOf(v.id).name}</span>
          </button>
        ))}
      </div>
      <p className="small">Picking a vibe recolours the layers with its palette. Give any layer its own colour afterwards in the layer panel.</p>
    </Section>
  );
}

function ArrangementSection() {
  const arrangement = useSessionStore((s) => s.settings.arrangement);
  const count = useSessionStore((s) => s.settings.layerCount);
  const spacing = useSessionStore((s) => s.settings.layerSpacing);
  const moved = useSessionStore((s) => s.layers.slice(0, s.settings.layerCount).some((l) => l.visual.x || l.visual.offset || l.visual.z || l.visual.turn || l.visual.tilt || l.visual.roll));
  const { setSettings, resetPositions } = useSessionStore.getState();
  return (
    <Section title="Arrangement" sub="Where the sheets sit.">
      <div className="arrange-grid" role="radiogroup" aria-label="Arrangement">
        {ARRANGEMENTS.map((a) => (
          <button
            key={a.id}
            type="button"
            role="radio"
            aria-checked={a.id === arrangement}
            className={`arrange-tile ${a.id === arrangement ? 'is-active' : ''}`}
            title={a.hint}
            onClick={() => useSessionStore.getState().setArrangement(a.id)}
          >
            <ArrangementIcon id={a.id} count={count} />
            <span>{a.name}</span>
          </button>
        ))}
      </div>
      <Slider label="Spacing" value={spacing} min={0.8} max={3} onChange={(v) => setSettings({ layerSpacing: v })} format={(v) => v.toFixed(2)} hint="How far apart the sheets sit" />
      <p className="small">Move any sheet anywhere from its layer's settings (Move). Those offsets ride on top of the arrangement.</p>
      <button type="button" className="text-btn" onClick={resetPositions} disabled={!moved}>
        <RotateCcw size={12} /> Reset all moves
      </button>
    </Section>
  );
}

const NO_EDIT: ObjectEdit = {};

/** One object: show / hide, and Move (position, turn, size) on top of where it was designed. */
function ObjectRow({ vibe, object: o }: { vibe: string; object: SceneObject }) {
  const key = editKey(vibe, o.id);
  const e = useSessionStore((s) => s.settings.objects[key]) ?? NO_EDIT;
  const editObject = useSessionStore((s) => s.editObject);
  const set = (patch: ObjectEdit) => editObject(key, patch);
  const moved = !!(e.x || e.y || e.z || e.turn || (e.size !== undefined && e.size !== 1));
  return (
    <div className={`object-row ${e.hidden ? 'is-hidden' : ''}`}>
      <IconButton size="sm" tip={e.hidden ? `Show ${o.name}` : `Hide ${o.name}`} tipSide="left" active={!e.hidden} onClick={() => set({ hidden: !e.hidden })}>
        {e.hidden ? <EyeOff size={13} /> : <Eye size={13} />}
      </IconButton>
      <details className="move">
        <summary>
          {o.name} <span className="muted">{e.hidden ? 'hidden' : moved ? 'moved' : ''}</span>
        </summary>
        <div className="move-body">
          <Slider label="Left · right" value={e.x ?? 0} min={-30} max={30} step={0.1} onChange={(x) => set({ x })} format={signed} />
          <Slider label="Height" value={e.y ?? 0} min={-15} max={15} step={0.1} onChange={(y) => set({ y })} format={signed} />
          <Slider label="Near · far" value={e.z ?? 0} min={-30} max={30} step={0.1} onChange={(z) => set({ z })} format={signed} />
          <Slider label="Turn" value={e.turn ?? 0} min={-180} max={180} step={1} onChange={(turn) => set({ turn })} format={degrees} />
          <Slider label="Size" value={e.size ?? 1} min={0.25} max={3} onChange={(size) => set({ size })} format={x2} />
          <button type="button" className="text-btn" onClick={() => set({ x: 0, y: 0, z: 0, turn: 0, size: 1 })} disabled={!moved}>
            <RotateCcw size={12} /> Back to its place
          </button>
        </div>
      </details>
    </div>
  );
}

function ObjectsSection() {
  const vibe = useVibe();
  const show = useSessionStore((s) => s.settings.props);
  const turns = useSessionStore((s) => s.settings.propMotion);
  const edits = useSessionStore((s) => s.settings.objects);
  const { setSettings, resetObjects } = useSessionStore.getState();
  const list = useMemo(() => objectsFor(vibe.id), [vibe.id]);
  const credits = models.filter((m) => list.some((o) => o.model === m.slug));
  const edited = list.some((o) => edits[editKey(vibe.id, o.id)]);
  return (
    <Section title="Objects" sub={`Made for ${vibe.name}.`}>
      <Toggle label="Show objects" checked={show} onChange={(v) => setSettings({ props: v })} hint="The pieces round the sheets that belong to this vibe" />
      <VibrationSlider />
      <Slider label="Beat turns" value={turns} min={0} max={2} onChange={(v) => setSettings({ propMotion: v })} format={pct} hint="How far floating objects turn on each beat (0 = still)" />
      {show && (
        <div className="object-list">
          {list.map((o) => (
            <ObjectRow key={`${vibe.id}/${o.id}`} vibe={vibe.id} object={o} />
          ))}
        </div>
      )}
      <button type="button" className="text-btn" onClick={() => resetObjects(vibe.id)} disabled={!edited}>
        <RotateCcw size={12} /> Reset this vibe's objects
      </button>
      {credits.length > 0 && (
        <details className="credits">
          <summary>Credits · {credits.length} models from BlendSwap</summary>
          <ul>
            {credits.map((m) => (
              <li key={m.slug}>
                <a
                  href={m.url}
                  target="_blank"
                  rel="noreferrer"
                  onClick={(e) => {
                    if (!useSessionStore.getState().link.plugin) return;
                    e.preventDefault();
                    void openUrl(m.url);
                  }}
                >
                  {m.title}
                </a>{' '}
                <span className="muted">
                  by {m.author} · {m.licence}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </Section>
  );
}

/** How much live audio has been recorded, and a way to start over. */
function CaptureRow() {
  const captured = useSessionStore((s) => s.masterCaptured);
  const clearCaptures = useSessionStore((s) => s.clearCaptures);
  const plugin = useSessionStore((s) => s.link.plugin);
  if (!plugin) return null;
  return (
    <div className="folder-row">
      <span className="field-label">Recorded</span>
      <span className="folder-path">{captured > 0 ? `${formatTime(captured)} of live audio` : 'nothing yet — press play in your DAW'}</span>
      <button type="button" className="text-btn" onClick={clearCaptures} disabled={captured <= 0}>
        <Trash size={12} /> Clear
      </button>
    </div>
  );
}

const KALEIDO = [
  { value: '0', label: 'Off' },
  { value: '3', label: '3' },
  { value: '4', label: '4' },
  { value: '6', label: '6' },
  { value: '8', label: '8' },
];
const MIRROR: { value: MirrorMode; label: string; hint: string }[] = [
  { value: 'off', label: 'Off', hint: 'No mirroring' },
  { value: 'x', label: 'Sides', hint: 'The left half mirrored onto the right' },
  { value: 'y', label: 'Top', hint: 'The top half mirrored onto the bottom' },
  { value: 'xy', label: 'Four', hint: 'One quarter mirrored into all four' },
];

/** Effects that answer the music: hits are onsets on any visible layer, drops are found in the master. */
function EffectsSection() {
  const s = useSessionStore((st) => st.settings);
  const setSettings = useSessionStore((st) => st.setSettings);
  return (
    <Section title="Effects" sub="Hit by the music.">
      <Slider label="Hit flash" value={s.fxFlash} min={0} max={1} onChange={(v) => setSettings({ fxFlash: v })} format={pct} hint="A flash of light on every hit (kick, snare, note)" />
      <Slider label="Colour split" value={s.fxSplit} min={0} max={1} onChange={(v) => setSettings({ fxSplit: v })} format={pct} hint="Red and blue pull apart on hits and drops" />
      <Slider label="Drop punch" value={s.fxDrop} min={0} max={1} onChange={(v) => setSettings({ fxDrop: v })} format={pct} hint="When the song drops: a zoom punch, a jolt and a flash; the build before it pushes slowly in" />
      <Slider label="Glitch" value={s.fxGlitch} min={0} max={1} onChange={(v) => setSettings({ fxGlitch: v })} format={pct} hint="Digital glitches on drops and the hardest hits" />
      <Slider label="Sparks" value={s.fxSparks} min={0} max={1} onChange={(v) => setSettings({ fxSparks: v })} format={pct} hint="Sparks fly off the sheets on hits" />
      <Slider label="Colour drift" value={s.fxHue} min={0} max={1} onChange={(v) => setSettings({ fxHue: v })} format={pct} hint="Colours drift round the wheel and jump on drops" />
      <Slider label="Film grain" value={s.fxGrain} min={0} max={1} onChange={(v) => setSettings({ fxGrain: v })} format={pct} />
      <Slider label="VHS lines" value={s.fxScanlines} min={0} max={1} onChange={(v) => setSettings({ fxScanlines: v })} format={pct} />
      <Segmented label="Kaleidoscope" value={String(s.fxKaleido)} onChange={(v) => setSettings({ fxKaleido: Number(v) })} options={KALEIDO} />
      <Segmented label="Mirror" value={s.fxMirror} onChange={(fxMirror) => setSettings({ fxMirror })} options={MIRROR} />
      <p className="small">Hits come from every visible layer. Drops are found in the master recording (or the first audio layer), so play the song through once to find them all.</p>
    </Section>
  );
}

const ARTWORK_SHOW: { value: ArtworkShow; label: string; hint: string }[] = [
  { value: 'off', label: 'Off', hint: 'Keep the artwork out of the scene' },
  { value: 'card', label: 'Card', hint: 'A floating cover (round, in the centre of a Halo)' },
  { value: 'vinyl', label: 'Vinyl', hint: 'A spinning record with your artwork as its label' },
];
const TITLE_SHOW: { value: TitleShow; label: string; hint: string }[] = [
  { value: 'off', label: 'Off', hint: 'No title' },
  { value: 'intro', label: 'Intro', hint: 'Fades in at the start, holds about five seconds, fades out' },
  { value: 'always', label: 'Always', hint: 'Stays on for the whole video' },
];
const TITLE_PLACE: { value: TitlePlace; label: string; hint: string }[] = [
  { value: 'bottom', label: 'Bottom', hint: 'Lower left (above the captions on 9:16)' },
  { value: 'center', label: 'Centre', hint: 'Large, in the middle' },
  { value: 'top', label: 'Top', hint: 'Upper left' },
];
const LOGO_CORNERS: { value: LogoCorner; label: string; hint: string }[] = [
  { value: 'off', label: 'Off', hint: 'No logo' },
  { value: 'tl', label: 'Top L', hint: 'Top left' },
  { value: 'tr', label: 'Top R', hint: 'Top right' },
  { value: 'bl', label: 'Bot L', hint: 'Bottom left' },
  { value: 'br', label: 'Bot R', hint: 'Bottom right' },
];

function BrandImageRow({ slot, label }: { slot: ImageSlot; label: string }) {
  const image = useSessionStore((s) => (slot === ARTWORK ? s.brand.artwork : s.brand.logo));
  const { pickBrandImage, clearBrandImage } = useSessionStore.getState();
  return (
    <div className="brand-image">
      <span className={`brand-thumb ${slot === ARTWORK ? 'is-art' : 'is-logo'}`}>{image ? <img src={image.url} alt="" /> : <ImageIcon size={16} />}</span>
      <div className="brand-image-text">
        <span className="field-label">{label}</span>
        <span className="small">{image ? `${image.width}×${image.height}` : slot === ARTWORK ? 'PNG or JPEG, square works best' : 'PNG with transparency works best'}</span>
      </div>
      <button type="button" className="text-btn" onClick={() => void pickBrandImage(slot)}>
        <Upload size={12} /> {image ? 'Change' : 'Choose'}
      </button>
      {image && (
        <button type="button" className="text-btn danger" onClick={() => void clearBrandImage(slot)}>
          <Trash size={12} /> Remove
        </button>
      )}
    </div>
  );
}

function BrandSection() {
  const s = useSessionStore((st) => st.settings);
  const hasArt = useSessionStore((st) => !!st.brand.artwork);
  const { setSettings, coloursFromArtwork } = useSessionStore.getState();
  return (
    <>
      <Section title="Artwork" sub="Your cover in the scene.">
        <BrandImageRow slot={ARTWORK} label="Cover art" />
        <Segmented label="Show as" value={s.artworkShow} onChange={(artworkShow) => setSettings({ artworkShow })} options={ARTWORK_SHOW} />
        <Slider label="Size" value={s.artworkSize} min={0.5} max={2} onChange={(v) => setSettings({ artworkSize: v })} format={x2} />
        <Slider label="Bass swell" value={s.artworkPulse} min={0} max={1} onChange={(v) => setSettings({ artworkPulse: v })} format={pct} />
        <button type="button" className="btn wide" disabled={!hasArt} onClick={coloursFromArtwork}>
          <Palette size={14} /> Colour the layers from the artwork
        </button>
        <p className="small">Drop an image anywhere to use it as your artwork. In the Halo arrangement it sits in the middle of the rings.</p>
      </Section>
      <Section title="Title" sub="Over your videos.">
        <label className="field is-stacked">
          <span className="field-label">Artist</span>
          <input className="text" id="title-artist" value={s.titleArtist} maxLength={60} placeholder="Artist name" onChange={(e) => setSettings({ titleArtist: e.target.value })} />
        </label>
        <label className="field is-stacked">
          <span className="field-label">Song</span>
          <input className="text" id="title-track" value={s.titleTrack} maxLength={80} placeholder="Song title" onChange={(e) => setSettings({ titleTrack: e.target.value })} />
        </label>
        <Segmented label="Show" value={s.titleShow} onChange={(titleShow) => setSettings({ titleShow })} options={TITLE_SHOW} />
        <Segmented label="Place" value={s.titlePlace} onChange={(titlePlace) => setSettings({ titlePlace })} options={TITLE_PLACE} />
        <p className="small">Set in this vibe’s typefaces. Shown in the view, PNGs, renders and recordings.</p>
      </Section>
      <Section title="Logo" sub="Your mark in a corner.">
        <BrandImageRow slot={LOGO} label="Logo" />
        <Segmented label="Corner" value={s.logoCorner} onChange={(logoCorner) => setSettings({ logoCorner })} options={LOGO_CORNERS} />
        <Slider label="Size" value={s.logoSize} min={0.05} max={0.3} onChange={(v) => setSettings({ logoSize: v })} format={pct} />
        <Slider label="Opacity" value={s.logoOpacity} min={0.1} max={1} onChange={(v) => setSettings({ logoOpacity: v })} format={pct} />
        <Slider label="Bass pulse" value={s.logoPulse} min={0} max={1} onChange={(v) => setSettings({ logoPulse: v })} format={pct} hint="The logo swells with the kick and bass" />
      </Section>
    </>
  );
}

const TABS = [
  { value: 'vibe', label: 'Vibe' },
  { value: 'scene', label: 'Scene' },
  { value: 'brand', label: 'Brand' },
  { value: 'export', label: 'Export' },
] as const;

export function SettingsPanel() {
  const s = useSessionStore((st) => st.settings);
  const tab = useSessionStore((st) => st.settingsTab);
  const autoLevel = useSessionStore((st) => st.autoLevel);
  const followHost = useSessionStore((st) => st.followHost);
  const { setSettings, setUi, resetCamera, setFollowHost } = useSessionStore.getState();

  return (
    <motion.aside
      className="module settings-panel"
      initial={{ opacity: 0, x: 8 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: 8 }}
      transition={{ duration: 0.16 }}
    >
      <header className="module-head">
        <Segmented value={tab} options={[...TABS]} onChange={(settingsTab) => setUi({ settingsTab })} />
        <IconButton size="sm" tip="Close" tipSide="left" onClick={() => setUi({ settingsOpen: false })}>
          <X size={14} />
        </IconButton>
      </header>
      <div className="module-scroll">
        {tab === 'vibe' && <VibeSection />}

        {tab === 'scene' && (
          <>
            <ArrangementSection />

            <Section title="Scene" sub="Shape the terrain.">
              <Slider label="Terrain scale" value={s.terrainScale} min={0.2} max={2} onChange={(v) => setSettings({ terrainScale: v })} format={x2} hint="Global relief multiplier" />
              <Slider label="Animation" value={s.animation} min={0} max={2} onChange={(v) => setSettings({ animation: v })} format={pct} hint="Ripples, live swell and ambient motion" />
              <Slider label="Unplayed" value={s.futureLevel} min={0} max={1} onChange={(v) => setSettings({ futureLevel: v })} format={pct} hint="Height of terrain ahead of the playhead" />
              <Slider label="Darkness" value={s.darkness} min={0} max={1} onChange={(v) => setSettings({ darkness: v })} format={pct} hint="Background darkness" />
              <Slider label="Fog" value={s.fog} min={0} max={1} onChange={(v) => setSettings({ fog: v })} format={pct} />
              <Slider label="Bloom" value={s.bloom} min={0} max={3} onChange={(v) => setSettings({ bloom: v })} format={pct} />
              <Slider label="Grid" value={s.gridDensity} min={0.4} max={2} onChange={(v) => setSettings({ gridDensity: v })} format={x2} hint="Grid line density" />
              <div className="toggles">
                <Toggle label="Particles" checked={s.particles} onChange={(v) => setSettings({ particles: v })} hint="Floating dust, in vibes that have it" />
                <Toggle label="Sprinkles" checked={s.sprinkles} onChange={(v) => setSettings({ sprinkles: v })} hint="Stars, snow, embers, fireflies, bubbles… in the vibes that have them" />
                <Toggle label="Layer labels" checked={s.labels} onChange={(v) => setSettings({ labels: v })} hint="“01 - Name” beside each sheet; included in PNG, render and recording" />
              </div>
            </Section>

            <EffectsSection />

            <ObjectsSection />

            <Section title="Timeline" sub="What the terrain shows.">
              <Segmented
                label="Terrain shows"
                value={s.viewMode}
                onChange={(viewMode) => setSettings({ viewMode })}
                options={[
                  { value: 'full', label: 'Whole song' },
                  { value: 'window', label: 'Time window' },
                ]}
              />
              {s.viewMode === 'window' && (
                <Slider label="Window" value={s.windowSeconds} min={4} max={60} step={1} onChange={(v) => setSettings({ windowSeconds: v })} format={(v) => `${v} s`} />
              )}
              <Toggle
                label="Follow the DAW’s transport"
                checked={followHost}
                onChange={setFollowHost}
                hint="While your DAW plays, its playhead and tempo drive TIDAL. Off: TIDAL runs on its own transport."
              />
              <CaptureRow />
              <Segmented
                label="Pitch axis"
                value={s.sharedPitch ? 'shared' : 'layer'}
                onChange={(v) => setSettings({ sharedPitch: v === 'shared' })}
                options={[
                  { value: 'layer', label: 'Fit each layer', hint: 'Each sheet spans its own note range' },
                  { value: 'shared', label: 'Shared range', hint: 'All sheets use one pitch range so notes line up' },
                ]}
              />
            </Section>

            <TempoSection />

            <Section
              title="Camera"
              sub="Drag to orbit."
              aside={
                <button type="button" className="link" onClick={resetCamera}>
                  Reset (C)
                </button>
              }
            >
              <CameraMoveField label="Camera move" />
              <div className="toggles">
                <Toggle
                  label="Play the move live (K)"
                  checked={s.cinematic}
                  onChange={(v) => setSettings({ cinematic: v })}
                  hint="Renders always use the camera move; live, drag to take over for a moment"
                />
                <Toggle label="Drift" checked={s.drift} onChange={(v) => setSettings({ drift: v })} hint="Slow sway of about 12°" />
                <Toggle label="Auto orbit (O)" checked={s.autoOrbit} onChange={(v) => setSettings({ autoOrbit: v })} />
              </div>
              {s.autoOrbit && <Slider label="Orbit speed" value={s.orbitSpeed} min={0.05} max={1.5} onChange={(v) => setSettings({ orbitSpeed: v })} format={x2} />}
              <p className="small">Drag to orbit, right-drag to pan, scroll to zoom.</p>
            </Section>

            <Section title="Graphics" sub="Smooth first." aside={s.quality === 'auto' ? <span className="small">Running {autoLevel}</span> : null}>
              <Segmented<Quality>
                value={s.quality}
                onChange={(quality) => setSettings({ quality })}
                options={[
                  { value: 'auto', label: 'Auto', hint: 'Steps down when the frame rate drops' },
                  { value: 'high', label: 'High' },
                  { value: 'medium', label: 'Medium' },
                  { value: 'low', label: 'Low' },
                ]}
              />
            </Section>
          </>
        )}

        {tab === 'brand' && <BrandSection />}

        {tab === 'export' && (
          <>
            <ExportSection />
            <PresetSection />
            <InstanceSection />
          </>
        )}
      </div>
    </motion.aside>
  );
}
