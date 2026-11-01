import { useEffect, useState } from 'react';
import type { CSSProperties, DragEvent } from 'react';
import { motion } from 'framer-motion';
import { AudioWaveform, ChevronDown, Eye, EyeOff, FileAudio, FileMusic, LoaderCircle, Minus, Plus, Radio, Sparkles, Trash, Upload, X } from 'lucide-react';
import { MAX_LAYERS } from '../../types';
import type { ParsedMidi, SynthKind } from '../../types';
import { hasRealFiles, isAudioLayer, useSessionStore } from '../../store/sessionStore';
import type { LayerSlot } from '../../store/sessionStore';
import { initialBpm } from '../../lib/midi/timeline';
import { formatBpm, formatBytes, formatTime, noteName } from '../../lib/format';
import { inkOn } from '../../lib/visualization/vibes';
import { getField, subscribeFields } from '../../lib/visualization/audioField';
import { sourceKey } from '../../lib/bridge/protocol';
import type { LayerSource, SendEntry } from '../../lib/bridge/protocol';
import { IconButton, Segmented, Slider, Toggle } from './controls';
import { LayerControls } from './LayerControls';

const ms = (s: number) => `${s >= 0 ? '+' : '−'}${Math.abs(Math.round(s * 1000))} ms`;
const seconds = (s: number) => `${s >= 0 ? '+' : '−'}${Math.abs(s).toFixed(2)} s`;

/** Re-renders every half second (live captures grow while the DAW plays). */
function useTick(active: boolean, ms = 500) {
  const [, set] = useState(0);
  useEffect(() => {
    if (!active) return;
    const id = window.setInterval(() => set((n) => n + 1), ms);
    return () => window.clearInterval(id);
  }, [active, ms]);
}

function useFieldsVersion() {
  const [, set] = useState(0);
  useEffect(() => subscribeFields(() => set((n) => n + 1)), []);
}

// ---------------------------------------------------------------------------------- sources

const SOURCE_VALUE = (s: LayerSource) => (s.kind === 'live' ? (s.input === 'send' ? `send:${s.sendId}` : s.input) : s.kind);

function sourceFromValue(value: string): LayerSource {
  if (value === 'main' || value === 'sidechain') return { kind: 'live', input: value, sendId: '' };
  if (value.startsWith('send:')) return { kind: 'live', input: 'send', sendId: value.slice(5) };
  return { kind: value as LayerSource['kind'], input: '', sendId: '' };
}

function SourcePicker({ index }: { index: number }) {
  const source = useSessionStore((s) => s.slots[index].source);
  const sends = useSessionStore((s) => s.sends);
  const setLayerSource = useSessionStore((s) => s.setLayerSource);
  const value = SOURCE_VALUE(source);
  const missingSend = source.kind === 'live' && source.input === 'send' && !sends.some((s) => s.id === source.sendId);
  return (
    <div className="field is-stacked">
      <span className="field-label">Source</span>
      <select className="select source-select" aria-label={`Source of layer ${index + 1}`} value={value} onChange={(e) => void setLayerSource(index, sourceFromValue(e.target.value))}>
        <optgroup label="Live audio">
          <option value="main">This track (master)</option>
          <option value="sidechain">Sidechain input</option>
          {sends.map((s: SendEntry) => (
            <option key={s.id} value={`send:${s.id}`}>
              {s.name}
              {s.track && s.track !== s.name ? ` · ${s.track}` : ''} (TIDAL Send)
            </option>
          ))}
          {missingSend && <option value={value}>Missing Send (removed?)</option>}
        </optgroup>
        <optgroup label="Files">
          <option value="midi">MIDI file</option>
          <option value="audio">Audio file</option>
        </optgroup>
        <option value="empty">Empty</option>
      </select>
      {sends.length === 0 && source.kind !== 'midi' && source.kind !== 'audio' && (
        <p className="small">To add a mixer track: put TIDAL on that track — it opens as a Send — then pick it here.</p>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------------- details

function FileDetails({ index, midi }: { index: number; midi: ParsedMidi }) {
  const rename = useSessionStore((s) => s.rename);
  const name = useSessionStore((s) => s.slots[index].name);
  const { info } = midi;
  const suggestions = [...new Set([...info.tracks.filter((t) => t.noteCount > 0).flatMap((t) => [t.name, t.instrument]), info.title])]
    .filter((s) => s && s !== name)
    .slice(0, 4);
  const tracks = info.tracks.filter((t) => t.noteCount > 0);
  const tempoNote = info.tempos.length === 0 ? 'no tempo in file, 120 assumed' : info.tempos.length > 1 ? `${info.tempos.length} tempo changes` : null;

  return (
    <>
      <dl className="meta-grid">
        <dt>file</dt>
        <dd title={info.fileName}>
          {info.fileName}
          {info.fileSize ? ` · ${formatBytes(info.fileSize)}` : ''}
        </dd>
        <dt>tempo</dt>
        <dd>
          {formatBpm(initialBpm(info))}
          {info.timeSignature && ` · ${info.timeSignature[0]}/${info.timeSignature[1]}`}
          {tempoNote && <span className="muted"> · {tempoNote}</span>}
        </dd>
        <dt>range</dt>
        <dd>
          {noteName(info.pitchMin)}–{noteName(info.pitchMax)} · {info.ppq} ppq
        </dd>
        <dt>tracks</dt>
        <dd>
          <ul className="track-list">
            {tracks.slice(0, 6).map((t, i) => (
              <li key={i}>
                <span>{t.name || `track ${i + 1}`}</span>
                <span className="muted">
                  {t.percussion ? 'drums' : t.instrument} · {t.noteCount}
                </span>
              </li>
            ))}
            {tracks.length > 6 && <li className="muted">+{tracks.length - 6} more</li>}
          </ul>
        </dd>
      </dl>
      {suggestions.length > 0 && (
        <div className="chips" aria-label="Name suggestions">
          <span className="muted">Name</span>
          {suggestions.map((s) => (
            <button key={s} type="button" className="chip" onClick={() => rename(index, s)}>
              {s}
            </button>
          ))}
        </div>
      )}
    </>
  );
}

function StemDetails({ index }: { index: number }) {
  const stem = useSessionStore((s) => s.slots[index].stem);
  const setStemOffset = useSessionStore((s) => s.setStemOffset);
  if (!stem || stem.status !== 'ready') return null;
  const nudge = (d: number) => setStemOffset(index, Math.round((stem.offset + d) * 1000) / 1000);
  return (
    <>
      <dl className="meta-grid">
        <dt>file</dt>
        <dd title={stem.path}>
          {stem.name}
          {stem.fileSize ? ` · ${formatBytes(stem.fileSize)}` : ''}
        </dd>
        <dt>audio</dt>
        <dd>
          {formatTime(stem.duration)} · {(stem.sampleRate / 1000).toFixed(1)} kHz · {stem.channels === 1 ? 'mono' : 'stereo'}
        </dd>
      </dl>
      <Slider label="Starts at" value={stem.offset} min={-30} max={30} step={0.01} onChange={(v) => setStemOffset(index, v)} format={seconds} hint="Where the file starts on your song's timeline" />
      <div className="row-actions">
        <button type="button" className="text-btn" onClick={() => nudge(-0.01)}>
          −10 ms
        </button>
        <button type="button" className="text-btn" onClick={() => nudge(0.01)}>
          +10 ms
        </button>
        <button type="button" className="text-btn" onClick={() => setStemOffset(index, 0)}>
          Reset
        </button>
      </div>
    </>
  );
}

function LiveDetails({ index, slot }: { index: number; slot: LayerSlot }) {
  const field = getField(sourceKey(slot.source, index));
  const playing = useSessionStore((s) => s.host.playing);
  useTick(playing);
  const recorded = field?.extent ?? 0;
  return (
    <p className="small">
      {recorded > 0
        ? `${formatTime(recorded)} of this source recorded. While your DAW plays, its sound shapes the sheet as a 3D spectrum; playing a part again re-records it.`
        : 'Press play in your DAW: this source’s sound will shape the sheet as a 3D spectrum (low notes at the front, highs at the back).'}
    </p>
  );
}

// ----------------------------------------------------------------------------------- channel

function metaFor(slot: LayerSlot, index: number, sends: SendEntry[]): string {
  if (slot.loading && slot.source.kind !== 'audio') return 'parsing…';
  switch (slot.source.kind) {
    case 'midi': {
      const info = slot.midi?.info;
      return info ? `${info.noteCount.toLocaleString()} notes · ${formatTime(info.duration)} · ${Math.round(initialBpm(info))} bpm` : 'MIDI · no file yet';
    }
    case 'audio': {
      const stem = slot.stem;
      if (!stem) return 'Audio · no file yet';
      if (stem.status === 'loading') return `Analysing ${stem.name}…`;
      if (stem.status === 'error') return 'Audio · could not read the file';
      return `Audio · ${formatTime(stem.duration)} · 3D spectrum`;
    }
    case 'live': {
      const field = getField(sourceKey(slot.source, index));
      const where = slot.source.input === 'main' ? 'this track' : slot.source.input === 'sidechain' ? 'sidechain' : sends.find((s) => s.id === slot.source.sendId)?.name;
      if (!where) return 'Live · Send not found (removed from its track?)';
      return field?.hasData ? `Live · ${where} · ${formatTime(field.extent)} recorded` : `Live · ${where} · waiting for audio`;
    }
    default:
      return 'Empty · procedural preview';
  }
}

function Channel({ index }: { index: number }) {
  const slot = useSessionStore((s) => s.slots[index]);
  const color = useSessionStore((s) => s.layers[index].visual.color);
  const expanded = useSessionStore((s) => s.expandedLayer === index);
  const sends = useSessionStore((s) => s.sends);
  const playing = useSessionStore((s) => s.host.playing);
  const { loadFile, removeFile, toggleVisible, toggleMute, rename, setUi, pickFiles, setSynth } = useSessionStore.getState();
  const synth = useSessionStore((s) => s.layers[index].synth);
  const [dragOver, setDragOver] = useState(false);
  const [editing, setEditing] = useState(false);
  useFieldsVersion();
  useTick(slot.source.kind === 'live' && playing, 1000);

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOver(false);
    const file = e.dataTransfer.files[0];
    if (file) void loadFile(index, file);
  };

  const kind = slot.source.kind;
  const hasFile = (kind === 'midi' && !!slot.midi) || (kind === 'audio' && !!slot.stem);
  const pickKind = kind === 'audio' ? 'audio' : kind === 'midi' ? 'midi' : 'any';
  const SourceIcon = kind === 'live' ? Radio : kind === 'audio' ? FileAudio : null;

  return (
    <div
      className={`channel ${dragOver ? 'is-drag' : ''} ${slot.visible ? '' : 'is-hidden'} ${expanded ? 'is-expanded' : ''} ${kind === 'live' ? 'is-live' : ''}`}
      style={{ '--ch': color, '--on-ch': inkOn(color) } as CSSProperties}
      onDragOver={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={onDrop}
    >
      <div className="channel-row">
        <span className="channel-key" aria-hidden>
          {String(index + 1).padStart(2, '0')}
        </span>
        <div>
          {editing ? (
            <input
              className="name-input"
              autoFocus
              defaultValue={slot.name}
              maxLength={40}
              aria-label={`Name of layer ${index + 1}`}
              onBlur={(e) => {
                rename(index, e.target.value);
                setEditing(false);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                if (e.key === 'Escape') setEditing(false);
              }}
            />
          ) : (
            <button type="button" className="channel-name" title="Rename layer" onClick={() => setEditing(true)}>
              {slot.name}
            </button>
          )}
          <div className="channel-meta">
            {(slot.loading || slot.stem?.status === 'loading') && <LoaderCircle size={12} className="spin" />}
            {SourceIcon && !slot.loading && <SourceIcon size={11} className={kind === 'live' && playing ? 'live-icon is-on' : 'live-icon'} />}
            {metaFor(slot, index, sends)}
          </div>
        </div>
        <div className="channel-actions">
          <IconButton size="sm" tipSide="left" tip={slot.visible ? `Hide sheet (${index + 1})` : `Show sheet (${index + 1})`} onClick={() => toggleVisible(index)} active={!slot.visible}>
            {slot.visible ? <Eye size={14} /> : <EyeOff size={14} />}
          </IconButton>
          <IconButton size="sm" tipSide="left" tip={expanded ? 'Close layer settings' : 'Layer settings'} onClick={() => setUi({ expandedLayer: expanded ? null : index })} className={expanded ? 'is-open' : ''}>
            <ChevronDown size={14} />
          </IconButton>
        </div>
      </div>

      {(kind === 'empty' || ((kind === 'midi' || kind === 'audio') && !hasFile)) && !slot.loading && (
        <button type="button" className="dropzone" onClick={() => void pickFiles(pickKind, { layer: index })}>
          <Upload size={12} /> {kind === 'audio' ? 'Drop an audio file' : kind === 'midi' ? 'Drop a .mid file' : 'Drop a .mid or audio file'} or <u>browse</u>
        </button>
      )}
      {slot.error && (
        <div className="channel-error" role="alert">
          {slot.error}
        </div>
      )}

      {expanded && (
        <div className="channel-details">
          <SourcePicker index={index} />
          {kind === 'midi' && slot.midi && <FileDetails index={index} midi={slot.midi} />}
          {kind === 'audio' && <StemDetails index={index} />}
          {kind === 'live' && <LiveDetails index={index} slot={slot} />}
          {(kind === 'midi' || kind === 'audio') && (
            <div className="row-actions">
              <button type="button" className="text-btn" onClick={() => void pickFiles(pickKind, { layer: index })}>
                {kind === 'audio' ? <FileAudio size={12} /> : <FileMusic size={12} />} {hasFile ? 'Replace file' : 'Choose file'}
              </button>
              {hasFile && (
                <button type="button" className="text-btn danger" onClick={() => removeFile(index)}>
                  <Trash size={12} /> Remove
                </button>
              )}
            </div>
          )}
          {kind === 'midi' && (
            <>
              <SynthChoice value={synth} onChange={(k) => setSynth(index, k)} />
              <Toggle label="In the synth soundtrack" checked={!slot.muted} onChange={() => toggleMute(index)} hint="Whether this layer plays in videos that use the synth voices as their sound" />
            </>
          )}
          <LayerControls index={index} />
        </div>
      )}
    </div>
  );
}

const SYNTHS: { value: SynthKind; label: string; hint: string }[] = [
  { value: 'piano', label: 'Piano', hint: 'Soft FM electric piano' },
  { value: 'pad', label: 'Pad', hint: 'Slow, wide pad' },
  { value: 'pluck', label: 'Pluck', hint: 'Short plucked tone' },
  { value: 'bass', label: 'Bass', hint: 'Filtered saw bass' },
];

/** The voice this layer's notes use in a synth soundtrack (TIDAL itself never plays sound). */
function SynthChoice({ value, onChange }: { value: SynthKind; onChange: (k: SynthKind) => void }) {
  return <Segmented label="Synth voice (videos)" value={value} options={SYNTHS} onChange={onChange} />;
}

// ------------------------------------------------------------------------------ soundtrack file

/** Your mix as a file, for videos: overlaid when you export. TIDAL never plays it. */
function AudioStrip() {
  const audio = useSessionStore((s) => s.audio);
  const loading = useSessionStore((s) => s.audioLoading);
  const error = useSessionStore((s) => s.audioError);
  const { loadAudio, removeAudio, setAudioOffset, alignAudio, pickFiles } = useSessionStore.getState();
  const [dragOver, setDragOver] = useState(false);
  const info = audio?.status === 'ready' ? audio.info : null;
  const meta = loading || audio?.status === 'loading'
    ? 'reading the file…'
    : info
      ? `${formatTime(info.duration)} · ${(info.sampleRate / 1000).toFixed(1)} kHz · ${info.channels === 1 ? 'mono' : 'stereo'} · ${formatBytes(info.fileSize)}`
      : 'Optional: the sound of your videos';
  const nudge = (d: number) => audio && setAudioOffset(Math.round((audio.offset + d) * 1000) / 1000);

  return (
    <div
      className={`channel audio-strip ${dragOver ? 'is-drag' : ''}`}
      onDragOver={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setDragOver(false);
        const file = e.dataTransfer.files[0];
        if (file) void loadAudio(file);
      }}
    >
      <div className="channel-row">
        <span className={`channel-key audio-key ${info ? 'is-on' : ''}`} aria-hidden>
          <AudioWaveform size={16} />
        </span>
        <div>
          <div className="channel-name is-static" title={audio?.path}>
            {audio ? audio.info.fileName : 'Soundtrack file'}
          </div>
          <div className="channel-meta">
            {(loading || audio?.status === 'loading') && <LoaderCircle size={12} className="spin" />}
            {meta}
          </div>
        </div>
        <div className="channel-actions">
          {audio ? (
            <IconButton size="sm" tipSide="left" tip="Remove the soundtrack file" onClick={removeAudio}>
              <X size={14} />
            </IconButton>
          ) : (
            <IconButton size="sm" tipSide="left" tip="Choose an audio file" onClick={() => void pickFiles('audio', { soundtrack: true })}>
              <Upload size={14} />
            </IconButton>
          )}
        </div>
      </div>

      {!audio && !loading && (
        <button type="button" className="dropzone" onClick={() => void pickFiles('audio', { soundtrack: true })}>
          <Upload size={12} /> Drop your mix (wav, mp3, flac…) or <u>browse</u>
        </button>
      )}
      {error && (
        <div className="channel-error" role="alert">
          {error}
        </div>
      )}

      {info && audio && (
        <div className="channel-details">
          <Slider label="Sync offset" value={audio.offset} min={-5} max={5} step={0.005} onChange={setAudioOffset} format={ms} hint="Positive plays the audio later than the timeline" />
          <div className="row-actions">
            <button type="button" className="text-btn" onClick={() => nudge(-0.01)}>
              −10 ms
            </button>
            <button type="button" className="text-btn" onClick={() => nudge(0.01)}>
              +10 ms
            </button>
            <button type="button" className="text-btn" onClick={alignAudio} title={`First sound at ${info.firstSound.toFixed(3)} s in the file`}>
              Align to first note
            </button>
            <button type="button" className="text-btn" onClick={() => setAudioOffset(0)}>
              Reset
            </button>
          </div>
          <p className="small">TIDAL stays silent: this file is laid under your videos when you export (Export → Soundtrack).</p>
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------------------------- panel

function Onboarding() {
  const slots = useSessionStore((s) => s.slots);
  const count = useSessionStore((s) => s.settings.layerCount);
  const playing = useSessionStore((s) => s.host.playing);
  const sends = useSessionStore((s) => s.sends);
  const loadSamples = useSessionStore((s) => s.loadSamples);
  const loadDemo = useSessionStore((s) => s.loadDemo);
  const demo = slots.some((s) => s.demo);
  const masterLive = slots[0]?.source.kind === 'live' && slots[0].source.input === 'main';
  const anyFiles = hasRealFiles(slots);
  const extraLive = slots.slice(1, count).some((s) => s.source.kind === 'live');
  if (demo) {
    return (
      <div className="notice">
        <div>
          <strong>Demo:</strong> four generated parts, playing silently. Drop up to {MAX_LAYERS} <code>.mid</code> files to replace them, or{' '}
          <button type="button" className="link" onClick={() => void loadSamples()}>
            load the sample files
          </button>
          .
        </div>
      </div>
    );
  }
  if (anyFiles || extraLive || (playing && !masterLive)) return null;
  return (
    <div className="notice">
      <div>
        {masterLive ? (
          <>
            <strong>Layer 01 listens to this track.</strong> {playing ? 'Shaping the sheet from your mix now.' : 'Press play in your DAW.'}{' '}
          </>
        ) : null}
        {sends.length ? 'Pick a TIDAL Send as a layer’s source, ' : 'Put TIDAL on any other track (it opens as a Send) to add it as a layer, '}
        drop MIDI files, or{' '}
        <button type="button" className="link" onClick={loadDemo}>
          play the demo
        </button>
        .
      </div>
    </div>
  );
}

export function MidiUploadPanel() {
  const open = useSessionStore((s) => s.layersOpen);
  const slots = useSessionStore((s) => s.slots);
  const count = useSessionStore((s) => s.settings.layerCount);
  const { setUi, pickFiles, loadDemo, clearAll, setLayerCount } = useSessionStore.getState();
  const demo = slots.some((s) => s.demo);
  const real = hasRealFiles(slots);
  const active = slots.slice(0, count).filter((s) => s.midi || s.stem || isAudioLayer(s)).length;

  return (
    <motion.aside
      className="module layers-panel"
      initial={{ opacity: 0, x: -8 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -8 }}
      transition={{ duration: 0.16 }}
    >
      <header className="module-head">
        <button type="button" className="module-title" onClick={() => setUi({ layersOpen: !open })} aria-expanded={open}>
          Layers. <span className="count">{active} of {count} in use</span>
          <ChevronDown size={14} style={{ transform: open ? undefined : 'rotate(-90deg)' }} />
        </button>
        <div className="module-actions">
          <div className="stepper" role="group" aria-label="Number of sheets">
            <IconButton size="sm" tip="One sheet fewer" tipSide="bottom" onClick={() => setLayerCount(count - 1)} disabled={count <= 1}>
              <Minus size={13} />
            </IconButton>
            <span className="stepper-value" aria-live="polite">
              {count}
            </span>
            <IconButton size="sm" tip={`One sheet more (up to ${MAX_LAYERS})`} tipSide="bottom" onClick={() => setLayerCount(count + 1)} disabled={count >= MAX_LAYERS}>
              <Plus size={13} />
            </IconButton>
          </div>
          <IconButton size="sm" tip={`Load up to ${MAX_LAYERS} MIDI files (+ one audio file)`} tipSide="bottom" onClick={() => void pickFiles('any', {})}>
            <Upload size={14} />
          </IconButton>
          {real ? (
            <IconButton size="sm" tip="Remove all files from the layers" tipSide="bottom" onClick={clearAll}>
              <Trash size={14} />
            </IconButton>
          ) : (
            !demo && (
              <IconButton size="sm" tip="Play the demo" tipSide="bottom" onClick={loadDemo}>
                <Sparkles size={14} />
              </IconButton>
            )
          )}
        </div>
      </header>

      {open && (
        <div className="module-scroll">
          <Onboarding />
          {Array.from({ length: count }, (_, i) => (
            <Channel key={i} index={i} />
          ))}
          <AudioStrip />
        </div>
      )}
    </motion.aside>
  );
}
