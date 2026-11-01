import { create } from 'zustand';
import type { NoteTrack, ParsedMidi, Quality, QualityLevel, SynthKind, TempoMode, ViewMode } from '../types';
import { DEFAULT_LAYER_COUNT, MAX_LAYERS } from '../types';
import { MidiParseError, isMidiFileName, parseMidiBuffer, suggestLayerName } from '../lib/midi/parseMidi';
import { displayPitchRange, pitchRanges, retime, summarizeTempo } from '../lib/midi/timeline';
import { createDemoSession } from '../lib/midi/demo';
import { engine } from '../lib/audio/playbackEngine';
import { isAudioFileName } from '../lib/audio/audioFile';
import type { AudioTrackInfo } from '../lib/audio/audioFile';
import { DEFAULT_VIBE, paletteColor, vibeById } from '../lib/visualization/vibes';
import { haloAmount } from '../lib/visualization/arrangements';
import type { ArrangementId } from '../lib/visualization/arrangements';
import { GENRE_PRESETS, presetById } from '../lib/presets/genres';
import type { ShapeId } from '../lib/visualization/shapes';
import type { ObjectEdit } from '../lib/visualization/sceneObjects';
import type { CameraMove } from '../lib/visualization/cinematic';
import type { Aspect } from '../lib/export/capture';
import { ARTWORK, decodeImage, paletteFromImage, prepareImage } from '../lib/brand/images';
import type { BrandImage, ImageSlot } from '../lib/brand/images';
import type { LogoCorner, TitlePlace, TitleShow } from '../lib/brand/overlay';
import { midiBassEnvelope } from '../lib/audio/rhythm';
import { AUDIO_PITCH_HIGH, AUDIO_PITCH_LOW, SOUNDTRACK_SLOT, base64ToBytes, sourceKey } from '../lib/bridge/protocol';
import type { AudioSlotInfo, LayerSource, SendEntry } from '../lib/bridge/protocol';
import * as native from '../lib/bridge/native';
import { getField } from '../lib/visualization/audioField';
// Bundled (inlined in the single-file build), so the sample link works anywhere.
import glassMelody from '../assets/samples/glass-melody.mid?url';
import auroraPads from '../assets/samples/aurora-pads.mid?url';
import tidalArpeggio from '../assets/samples/tidal-arpeggio.mid?url';
import deepBass from '../assets/samples/deep-bass.mid?url';

/** Ordered to match the default sounds: piano, pad, pluck, bass. */
const SAMPLE_FILES: [string, string][] = [
  ['glass-melody.mid', glassMelody],
  ['aurora-pads.mid', auroraPads],
  ['tidal-arpeggio.mid', tidalArpeggio],
  ['deep-bass.mid', deepBass],
];

export interface LayerVisual {
  intensity: number;
  offset: number;
  displacement: number;
  contour: number;
  glow: number;
  motion: number;
  /** Any colour (#rrggbb); its role depends on the vibe (glowing lines, or the sheet's surface). */
  color: string;
  /** Move: offsets on top of the arrangement — position (x, offset = height, z) and degrees of turn / tilt / roll. */
  x: number;
  z: number;
  turn: number;
  tilt: number;
  roll: number;
  /** The surface the sheet is draped over (see lib/visualization/shapes) and how strongly. */
  shape: ShapeId;
  shapeAmount: number;
}

export interface LayerPrefs {
  visual: LayerVisual;
  synth: SynthKind;
}

/** An audio file driving a layer (a stem). */
export interface StemState {
  status: 'loading' | 'ready' | 'error';
  name: string;
  path: string;
  error: string | null;
  duration: number;
  sampleRate: number;
  channels: number;
  fileSize: number;
  offset: number;
}

export interface LayerSlot {
  midi: ParsedMidi | null;
  demo: boolean;
  loading: boolean;
  error: string | null;
  name: string;
  customName: boolean;
  visible: boolean;
  /** Left out of the synth soundtrack. */
  muted: boolean;
  /** What drives this sheet: a MIDI file, live audio (this track, the sidechain, a Send) or an audio file. */
  source: LayerSource;
  stem: StemState | null;
}

export interface Settings {
  terrainScale: number;
  animation: number;
  layerSpacing: number;
  darkness: number;
  fog: number;
  bloom: number;
  gridDensity: number;
  futureLevel: number;
  viewMode: ViewMode;
  windowSeconds: number;
  sharedPitch: boolean;
  tempoMode: TempoMode;
  /** null = follow the DAW's tempo (or, without one, the files' most common tempo). */
  masterBpm: number | null;
  autoOrbit: boolean;
  orbitSpeed: number;
  drift: boolean;
  quality: Quality;
  particles: boolean;
  labels: boolean;
  /** Scenery vibe id (see lib/visualization/vibes). */
  vibe: string;
  /** The objects round the sheets (see lib/visualization/sceneObjects). */
  props: boolean;
  /** How far floating objects turn on each beat (0 = still). */
  propMotion: number;
  /** How much everything shakes with the bass and pulses on the beat: objects and the camera (0 = calm). */
  vibration: number;
  /** Stars, snow, embers… in the vibes that have them. */
  sprinkles: boolean;
  /** Your hide / move edits, keyed by editKey(vibe, object). */
  objects: Record<string, ObjectEdit>;
  /** Play the camera move live (renders always use it). */
  cinematic: boolean;
  /** The camera move for renders, recordings and live playback. */
  cameraMove: CameraMove;
  /** Sheets in use (1–8). Layers past this keep their files but are hidden. */
  layerCount: number;
  /** Where the sheets sit (see lib/visualization/arrangements). */
  arrangement: ArrangementId;
  // Effects (0 = off). Hits are onsets on any visible layer; drops are found in the master.
  /** Light flash on every hit. */
  fxFlash: number;
  /** Colour split (chromatic aberration) on hits. */
  fxSplit: number;
  /** On drops: a zoom punch, a camera jolt and a flash. */
  fxDrop: number;
  /** Digital glitch on drops. */
  fxGlitch: number;
  /** Kaleidoscope segments (0 = off). */
  fxKaleido: number;
  /** Mirror the frame: left onto right, top onto bottom, or both. */
  fxMirror: MirrorMode;
  /** Film grain. */
  fxGrain: number;
  /** VHS scan lines. */
  fxScanlines: number;
  /** Colours drift round the wheel over time and jump on drops. */
  fxHue: number;
  /** Sparks fly off the sheets on hits. */
  fxSparks: number;
  // Branding: your artwork in the scene, a title card and your logo over videos.
  /** The artwork as a floating cover or a spinning record (at the centre of a Halo), or hidden. */
  artworkShow: ArtworkShow;
  artworkSize: number;
  /** How much the artwork swells with the bass. */
  artworkPulse: number;
  titleShow: TitleShow;
  titleArtist: string;
  titleTrack: string;
  titlePlace: TitlePlace;
  logoCorner: LogoCorner;
  /** Logo size as a share of the frame's short side. */
  logoSize: number;
  logoOpacity: number;
  /** How much the logo pulses with the bass. */
  logoPulse: number;
}

export type MirrorMode = 'off' | 'x' | 'y' | 'xy';
export type ArtworkShow = 'off' | 'card' | 'vinyl';

export interface Preset {
  id: string;
  name: string;
  settings: Settings;
  layers: LayerPrefs[];
}

export interface Timeline {
  /** MIDI layers' notes (null for other layers). */
  tracks: (NoteTrack | null)[];
  /** Audio layers' analysis keys (null for other layers). */
  audioKeys: (string | null)[];
  duration: number;
  pitchRanges: [number, number][];
  version: number;
  /** Tempo the scenery and the cinematic camera move to. */
  bpm: number;
  /** Bass envelope from the MIDI (see lib/audio/rhythm). */
  bass: Float32Array;
}

export type CaptureSize = 'viewport' | '2160p' | '1080p' | '720p';

export interface RecordingState {
  startedAt: number;
  size: CaptureSize;
  aspect: Aspect;
}

/** Offline, frame-by-frame video render in progress. */
export interface RenderState {
  size: Exclude<CaptureSize, 'viewport'>;
  frame: number;
  total: number;
  startedAt: number;
  phase: 'audio' | 'frames' | 'saving';
  aspect: Aspect;
  camera: CameraMove;
}

/** Your mix as a file: the soundtrack videos can use. The audio itself stays in the plug-in. */
export interface AudioTrack {
  info: AudioTrackInfo;
  status: 'loading' | 'ready' | 'error';
  path: string;
  /** Seconds; positive plays the audio later than the timeline. */
  offset: number;
  /** Bass envelope of the file itself (file time), which can drive the scenery. */
  bass: Float32Array;
}

/** What a rendered video sounds like. 'auto' picks the master recording, then your file, then the synths. */
export type SoundtrackChoice = 'auto' | 'master' | 'file' | 'synth' | 'none';

export interface LinkState {
  connected: boolean;
  plugin: boolean;
  view: number;
  platform: string;
  version: string;
  hostName: string;
  trackName: string;
  exportFolder: string;
  /** The full-screen window is showing (this view pauses). */
  cinema: boolean;
  /** The full-screen window's page has started. */
  cinemaReady: boolean;
}

export interface HostDisplay {
  valid: boolean;
  playing: boolean;
  bpm: number;
  sigNum: number;
  sigDen: number;
}

export interface ToastAction {
  label: string;
  run: () => void;
}

export const DEFAULT_SETTINGS: Settings = {
  terrainScale: 1,
  animation: 1,
  layerSpacing: 1.5,
  darkness: 0.55,
  fog: 0.5,
  bloom: 1,
  gridDensity: 1,
  futureLevel: 0.45,
  viewMode: 'window',
  windowSeconds: 16,
  sharedPitch: false,
  tempoMode: 'file',
  masterBpm: null,
  autoOrbit: false,
  orbitSpeed: 0.35,
  drift: true,
  quality: 'auto',
  particles: true,
  labels: true,
  vibe: DEFAULT_VIBE,
  props: true,
  propMotion: 1,
  vibration: 0.3,
  sprinkles: true,
  objects: {},
  cinematic: false,
  cameraMove: 'tour',
  layerCount: DEFAULT_LAYER_COUNT,
  arrangement: 'stack',
  fxFlash: 0.3,
  fxSplit: 0,
  fxDrop: 0.5,
  fxGlitch: 0,
  fxKaleido: 0,
  fxMirror: 'off',
  fxGrain: 0,
  fxScanlines: 0,
  fxHue: 0,
  fxSparks: 0,
  artworkShow: 'card',
  artworkSize: 1,
  artworkPulse: 0.5,
  titleShow: 'off',
  titleArtist: '',
  titleTrack: '',
  titlePlace: 'bottom',
  logoCorner: 'tr',
  logoSize: 0.12,
  logoOpacity: 0.9,
  logoPulse: 0.3,
};

const DEFAULT_SYNTHS: SynthKind[] = ['piano', 'pad', 'pluck', 'bass'];

/** Move offsets at rest. */
export const NO_MOVE = { x: 0, offset: 0, z: 0, turn: 0, tilt: 0, roll: 0 } as const;

export const EMPTY_SOURCE: LayerSource = { kind: 'empty', input: '', sendId: '' };
export const MASTER_SOURCE: LayerSource = { kind: 'live', input: 'main', sendId: '' };

export const defaultLayerPrefs = (i: number, vibe = DEFAULT_VIBE): LayerPrefs => ({
  synth: DEFAULT_SYNTHS[i % 4],
  visual: {
    ...NO_MOVE,
    intensity: 1,
    displacement: 1,
    contour: 0.5,
    glow: 1,
    motion: 1,
    color: paletteColor(vibeById(vibe), i),
    shape: 'flat',
    shapeAmount: 1,
  },
});

/** What a look never changes: how many sheets (that is about your sources) and the song's title. */
const keptByLooks = (s: Settings) => ({ layerCount: s.layerCount, titleArtist: s.titleArtist, titleTrack: s.titleTrack });

const layerLabel = (i: number) => `Layer ${String(i + 1).padStart(2, '0')}`;

const emptySlot = (i: number, source: LayerSource = EMPTY_SOURCE): LayerSlot => ({
  midi: null,
  demo: false,
  loading: false,
  error: null,
  name: layerLabel(i),
  customName: false,
  visible: true,
  muted: false,
  source,
  stem: null,
});

/**
 * Real-time tiers stay within a laptop GPU's budget; the floor reflection (a second full scene
 * render) is only on High. Ultra is for offline video renders, where frame time does not matter.
 */
export const QUALITY: Record<
  QualityLevel,
  { dpr: [number, number]; segments: [number, number]; particles: number; reflector: number; msaa: number; bloomLevels: number }
> = {
  ultra: { dpr: [1, 2], segments: [320, 200], particles: 1400, reflector: 512, msaa: 4, bloomLevels: 8 },
  high: { dpr: [1, 1.5], segments: [256, 160], particles: 1000, reflector: 256, msaa: 4, bloomLevels: 7 },
  medium: { dpr: [1, 1.25], segments: [192, 120], particles: 600, reflector: 0, msaa: 2, bloomLevels: 6 },
  low: { dpr: [0.75, 1], segments: [128, 80], particles: 250, reflector: 0, msaa: 0, bloomLevels: 5 },
};
const LEVELS: QualityLevel[] = ['low', 'medium', 'high'];

/** The display range of an audio sheet's pitch (frequency) axis. */
export const AUDIO_DISPLAY_RANGE = displayPitchRange(AUDIO_PITCH_LOW, AUDIO_PITCH_HIGH);

interface SessionState {
  slots: LayerSlot[];
  layers: LayerPrefs[];
  settings: Settings;
  timeline: Timeline;
  presets: Preset[];
  /** Quality chosen by the performance monitor while settings.quality is 'auto'. */
  autoLevel: QualityLevel;

  playing: boolean;
  /** The DAW's transport is driving the view right now. */
  hostDriven: boolean;
  followHost: boolean;
  host: HostDisplay;
  loop: boolean;
  speed: number;

  uiVisible: boolean;
  layersOpen: boolean;
  settingsOpen: boolean;
  settingsTab: 'presets' | 'vibe' | 'scene' | 'brand' | 'export';
  /** The video frame chosen in Export; the view takes its shape while Export is open. */
  exportAspect: Aspect;
  /** Show the chosen video frame (and the Reels / TikTok safe areas) while Export is open. */
  framePreview: boolean;
  helpOpen: boolean;
  expandedLayer: number | null;
  toast: { text: string; kind: 'info' | 'error'; action?: ToastAction } | null;
  cameraResetToken: number;
  screenshotToken: number;
  recording: RecordingState | null;
  rendering: RenderState | null;

  link: LinkState;
  sends: SendEntry[];
  /** Seconds of the master (this track) recorded so far: the "Master" soundtrack. */
  masterCaptured: number;
  soundtrack: SoundtrackChoice;

  audio: AudioTrack | null;
  audioLoading: boolean;
  audioError: string | null;

  loadFile: (i: number, file: File) => Promise<void>;
  loadMidiBytes: (i: number, name: string, bytes: Uint8Array, remember?: boolean) => Promise<void>;
  loadFiles: (files: File[]) => Promise<void>;
  /** Routes dropped/picked files: MIDI fills layers, one audio file becomes the export soundtrack. */
  loadAny: (files: File[]) => Promise<void>;
  /** Your artwork (slot 0) and logo (slot 1), decoded. */
  brand: { artwork: BrandImage | null; logo: BrandImage | null };
  /** Stores an image in the project (downscaled) and shows it. */
  setBrandImage: (slot: ImageSlot, bytes: Uint8Array, name: string) => Promise<void>;
  pickBrandImage: (slot: ImageSlot) => Promise<void>;
  clearBrandImage: (slot: ImageSlot) => Promise<void>;
  /** Recolours the layers from the artwork's palette. */
  coloursFromArtwork: () => void;
  /** Native file dialog. */
  pickFiles: (kind: 'midi' | 'audio' | 'any', target: { layer?: number; soundtrack?: boolean }) => Promise<void>;
  loadAudio: (file: File | { path: string; name: string }) => Promise<void>;
  removeAudio: () => void;
  setAudioOffset: (offset: number) => void;
  /** Lines up the audio's first audible sample with the first MIDI note. */
  alignAudio: () => void;
  /** An audio file drives this layer (a stem). */
  loadLayerAudio: (i: number, file: File | { path: string; name: string }) => Promise<void>;
  setStemOffset: (i: number, offset: number) => void;
  setLayerSource: (i: number, source: LayerSource) => Promise<void>;
  loadSamples: () => Promise<void>;
  loadDemo: () => void;
  removeFile: (i: number) => void;
  clearAll: () => void;
  clearCaptures: () => void;

  setLayerVisual: (i: number, patch: Partial<LayerVisual>) => void;
  setSynth: (i: number, kind: SynthKind) => void;
  toggleVisible: (i: number) => void;
  toggleMute: (i: number) => void;
  rename: (i: number, name: string) => void;
  setSettings: (patch: Partial<Settings>) => void;
  /** Changes the arrangement; Halo nests the sheets as rings, leaving it flattens them again. */
  setArrangement: (id: ArrangementId) => void;
  /** Shows 1–8 sheets; layers beyond the count keep their files but are hidden. */
  setLayerCount: (n: number) => void;
  /** Clears every layer's Move offsets, back to the arrangement. */
  resetPositions: () => void;
  /** Hides, shows, moves or resizes one object (key: editKey(vibe, object)). */
  editObject: (key: string, patch: ObjectEdit) => void;
  /** Puts every object of a vibe back where it was designed, and shows them all. */
  resetObjects: (vibe: string) => void;
  /** Switches the scenery and recolours the layers with its palette. */
  setVibe: (id: string) => void;
  /** Auto quality only ever steps down: switching rebuilds geometry, so oscillating would stutter. */
  lowerAutoQuality: () => void;
  setAutoLevel: (level: QualityLevel) => void;
  setRendering: (rendering: RenderState | null) => void;
  setSoundtrack: (choice: SoundtrackChoice) => void;

  togglePlay: () => void;
  stop: () => void;
  seek: (t: number) => void;
  setLoop: (loop: boolean) => void;
  setSpeed: (speed: number) => void;
  setFollowHost: (follow: boolean) => void;

  /** A ready-made genre look (see lib/presets/genres). */
  applyGenrePreset: (id: string) => void;
  /** The next (1) or previous (−1) genre preset after the one applied last. */
  stepGenrePreset: (dir: 1 | -1) => void;
  savePreset: (name: string) => void;
  loadPreset: (id: string) => void;
  deletePreset: (id: string) => void;
  resetDefaults: () => void;

  setUi: (patch: Partial<Pick<SessionState, 'uiVisible' | 'layersOpen' | 'settingsOpen' | 'settingsTab' | 'helpOpen' | 'expandedLayer' | 'recording' | 'exportAspect' | 'framePreview'>>) => void;
  showToast: (text: string, kind?: 'info' | 'error', action?: ToastAction) => void;
  resetCamera: () => void;
  takeScreenshot: () => void;

  /** Plug-in → store: sources or the list of Sends changed. */
  applySources: (sources: LayerSource[], sends: SendEntry[]) => void;
  /** Plug-in → store: an audio file slot changed state. */
  applyAudioInfo: (info: AudioSlotInfo) => Promise<void>;
  /** Live captures grew: lengthen the timeline when needed. */
  syncDuration: () => void;
}

export function qualityLevel(s: Pick<SessionState, 'settings' | 'autoLevel' | 'rendering'>): QualityLevel {
  if (s.rendering) return 'ultra';
  return s.settings.quality === 'auto' ? s.autoLevel : s.settings.quality;
}

/** The active scenery vibe (a stable object, safe as a hook dependency). */
export const useVibe = () => vibeById(useSessionStore((s) => s.settings.vibe));

export function hasRealFiles(slots: LayerSlot[]) {
  return slots.some((s) => (s.midi && !s.demo) || s.stem);
}

export const isLive = (s: LayerSlot) => s.source.kind === 'live';
export const isAudioLayer = (s: LayerSlot) => s.source.kind === 'live' || s.source.kind === 'audio';

/** Default name for a sheet from its source. */
export function sourceName(source: LayerSource, sends: SendEntry[], i: number): string {
  if (source.kind === 'live') {
    if (source.input === 'main') return 'Master';
    if (source.input === 'sidechain') return 'Sidechain';
    return sends.find((s) => s.id === source.sendId)?.name ?? 'Track';
  }
  return layerLabel(i);
}

/** Native sources as last reported (the demo shows on top of them without changing them). */
let nativeSources: LayerSource[] = Array.from({ length: MAX_LAYERS }, (_, i) => (i === 0 ? MASTER_SOURCE : EMPTY_SOURCE));
let toastTimer = 0;
const sameSource = (a: LayerSource, b: LayerSource) => a.kind === b.kind && a.input === b.input && a.sendId === b.sendId;

const roundUp = (x: number, step: number) => Math.ceil(x / step) * step;

export const useSessionStore = create<SessionState>()((set, get) => {
  /** The song runs until the last note, the end of an audio file or of what has been captured. */
  const contentDuration = () => {
    const { slots, audio, settings, timeline } = get();
    let d = 1;
    for (const t of timeline.tracks) d = Math.max(d, t?.duration ?? 0);
    if (audio?.status === 'ready') d = Math.max(d, audio.info.duration + audio.offset);
    slots.forEach((slot, i) => {
      if (i >= settings.layerCount) return;
      if (slot.source.kind === 'audio' && slot.stem?.status === 'ready') d = Math.max(d, slot.stem.duration + slot.stem.offset);
      if (slot.source.kind === 'live') {
        const field = getField(sourceKey(slot.source, i));
        // Captures grow while the DAW plays: lengthen in 5 s steps (the view eases between them).
        if (field?.extent) d = Math.max(d, roundUp(field.extent + 1, 5));
      }
    });
    return d;
  };

  /** Re-times every loaded layer for the tempo mode, then hands the result to the clock. */
  const rebuild = () => {
    const { slots, settings, timeline, host } = get();
    // Only layers in use take part: hidden ones keep their files but make no terrain.
    const active = (i: number) => i < settings.layerCount;
    const midiOf = (s: LayerSlot, i: number) => (active(i) && s.source.kind === 'midi' && s.midi ? s.midi : null);
    const infos = slots.map((s, i) => midiOf(s, i)?.info ?? null);
    const dawBpm = host.valid && host.bpm > 0 ? Math.round(host.bpm * 100) / 100 : null;
    const bpm = settings.masterBpm ?? dawBpm ?? summarizeTempo(infos).suggested;
    const tracks = slots.map((s, i) => {
      const m = midiOf(s, i);
      return m ? retime(m, settings.tempoMode, bpm) : null;
    });
    const audioKeys = slots.map((s, i) => (active(i) ? sourceKey(s.source, i) : null));
    set({ timeline: { ...timeline, tracks, audioKeys, version: timeline.version + 1, bpm } });
    const duration = contentDuration();
    set({
      timeline: {
        ...get().timeline,
        duration,
        pitchRanges: rangesFor(tracks, audioKeys, settings.sharedPitch),
        bass: midiBassEnvelope(tracks, duration),
      },
    });
    engine.setDuration(duration);
  };

  /** Audio sheets show the musical part of the spectrum; with a shared axis everything lines up. */
  const rangesFor = (tracks: (NoteTrack | null)[], audioKeys: (string | null)[], shared: boolean): [number, number][] => {
    const midi = pitchRanges(tracks, shared);
    if (!audioKeys.some((k) => k)) return midi;
    if (!shared) return midi.map((r, i) => (audioKeys[i] ? AUDIO_DISPLAY_RANGE : r));
    const loaded = tracks.filter((t): t is NoteTrack => !!t);
    const lo = Math.min(AUDIO_PITCH_LOW, ...loaded.map((t) => t.pitchMin));
    const hi = Math.max(AUDIO_PITCH_HIGH, ...loaded.map((t) => t.pitchMax));
    const union = displayPitchRange(lo, hi);
    return midi.map(() => union);
  };

  /** The genre preset applied last, for stepping through them from the keyboard. */
  let lastGenrePreset: string | null = null;

  /** Nests the sheets in use as Halo rings, innermost first. */
  const nestHalo = () => {
    const n = get().settings.layerCount;
    for (let i = 0; i < n; i++) get().setLayerVisual(i, { shape: 'halo', shapeAmount: haloAmount(i, n) });
  };

  const patchSlot = (i: number, patch: Partial<LayerSlot>) =>
    set((s) => ({ slots: s.slots.map((slot, j) => (j === i ? { ...slot, ...patch } : slot)) }));

  /** Leaving the demo: the first real file clears every demo layer (back to its real source). */
  const leaveDemo = () => {
    if (!get().slots.some((s) => s.demo)) return;
    set((s) => ({
      slots: s.slots.map((slot, i) => (slot.demo ? { ...emptySlot(i, nativeSources[i]), visible: slot.visible, muted: slot.muted, name: slot.customName ? slot.name : sourceName(nativeSources[i], s.sends, i), customName: slot.customName } : slot)),
    }));
  };

  /** Sets a layer's source in the plug-in (the authority), then locally. */
  const commitSource = async (i: number, source: LayerSource) => {
    nativeSources[i] = source;
    try {
      const sources = await native.setSource(i, source);
      if (Array.isArray(sources)) nativeSources = sources.map((s) => ({ ...EMPTY_SOURCE, ...s }));
    } catch {
      /* the browser preview has no plug-in */
    }
  };

  const nameFor = (i: number, source: LayerSource) => {
    const slot = get().slots[i];
    return slot.customName ? slot.name : sourceName(source, get().sends, i);
  };

  return {
    slots: Array.from({ length: MAX_LAYERS }, (_, i) => ({ ...emptySlot(i, nativeSources[i]), name: sourceName(nativeSources[i], [], i) })),
    layers: Array.from({ length: MAX_LAYERS }, (_, i) => defaultLayerPrefs(i)),
    settings: { ...DEFAULT_SETTINGS },
    timeline: {
      tracks: new Array(MAX_LAYERS).fill(null),
      audioKeys: new Array(MAX_LAYERS).fill(null),
      duration: 1,
      pitchRanges: pitchRanges(new Array(MAX_LAYERS).fill(null), false),
      version: 0,
      bpm: 120,
      bass: new Float32Array(0),
    },
    presets: [],
    autoLevel: 'high',

    audio: null,
    audioLoading: false,
    audioError: null,

    playing: false,
    hostDriven: false,
    followHost: true,
    host: { valid: false, playing: false, bpm: 0, sigNum: 4, sigDen: 4 },
    loop: true,
    speed: 1,

    uiVisible: true,
    layersOpen: true,
    settingsOpen: false,
    settingsTab: 'presets',
    exportAspect: '16:9',
    framePreview: true,
    helpOpen: false,
    expandedLayer: null,
    toast: null,
    cameraResetToken: 0,
    screenshotToken: 0,
    recording: null,
    rendering: null,

    link: { connected: false, plugin: false, view: 1, platform: 'browser', version: '', hostName: '', trackName: '', exportFolder: '', cinema: false, cinemaReady: false },
    sends: [],
    masterCaptured: 0,
    soundtrack: 'auto',

    async loadFile(i, file) {
      if (!isMidiFileName(file.name)) {
        if (isAudioFileName(file.name) || file.type.startsWith('audio/')) return get().loadLayerAudio(i, file);
        patchSlot(i, { error: `“${file.name}” is not a .mid or .midi file.` });
        return;
      }
      patchSlot(i, { loading: true, error: null });
      try {
        await get().loadMidiBytes(i, file.name, new Uint8Array(await file.arrayBuffer()));
      } catch {
        patchSlot(i, { loading: false, error: `Could not read “${file.name}”.` });
      }
    },

    async loadMidiBytes(i, name, bytes, remember = true) {
      patchSlot(i, { loading: true, error: null });
      try {
        const midi = parseMidiBuffer(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, name);
        leaveDemo();
        const source: LayerSource = { kind: 'midi', input: '', sendId: '' };
        const slot = get().slots[i];
        patchSlot(i, {
          midi,
          demo: false,
          loading: false,
          error: null,
          source,
          stem: null,
          name: slot.customName ? slot.name : suggestLayerName(midi.info),
        });
        if (remember) {
          await native.setMidi(i, name, bytes).catch(() => false);
          if (!sameSource(nativeSources[i], source)) await commitSource(i, source);
        }
        rebuild();
      } catch (err) {
        const message = err instanceof MidiParseError ? err.message : `Could not read “${name}”.`;
        patchSlot(i, { loading: false, error: message });
      }
    },

    async loadFiles(files) {
      const midiFiles = files.slice(0, MAX_LAYERS);
      if (files.length > MAX_LAYERS) get().showToast(`Up to ${MAX_LAYERS} layers — extra files were ignored.`);
      const { slots, settings } = get();
      const count = settings.layerCount;
      const demo = slots.some((s) => s.demo);
      // MIDI goes to layers without live audio: empty ones first, then new sheets, then MIDI ones (replaced).
      const free = (i: number) => slots[i].source.kind === 'empty' || slots[i].demo;
      const shown = [...Array(count).keys()];
      const targets = [
        ...shown.filter((i) => free(i) || (demo && slots[i].demo)),
        ...Array.from({ length: MAX_LAYERS - count }, (_, k) => count + k).filter((i) => !isAudioLayer(slots[i])),
        ...shown.filter((i) => slots[i].source.kind === 'midi' && !slots[i].demo),
      ].filter((v, k, a) => a.indexOf(v) === k);
      const chosen = targets.slice(0, midiFiles.length);
      if (chosen.length < midiFiles.length) get().showToast('Not enough free layers: switch a live layer to MIDI to use it.', 'error');
      if (!chosen.length) return;
      const needed = Math.max(...chosen) + 1;
      if (needed > count) set((s) => ({ settings: { ...s.settings, layerCount: needed } }));
      await Promise.all(chosen.map((target, k) => get().loadFile(target, midiFiles[k])));
    },

    brand: { artwork: null, logo: null },

    async setBrandImage(slot, bytes, name) {
      try {
        const fitted = await prepareImage(bytes, slot);
        const ok = await native.setImage(slot, name, fitted.mime, fitted.bytes);
        if (!ok) throw new Error('the image is too large');
        const image = await decodeImage(fitted.bytes, name);
        set((st) => {
          const old = slot === ARTWORK ? st.brand.artwork : st.brand.logo;
          if (old) URL.revokeObjectURL(old.url);
          return { brand: slot === ARTWORK ? { ...st.brand, artwork: image } : { ...st.brand, logo: image } };
        });
        get().showToast(slot === ARTWORK ? `Artwork: ${name}` : `Logo: ${name}`);
      } catch (err) {
        get().showToast(`Could not use that image: ${(err as Error).message}.`, 'error');
      }
    },

    async pickBrandImage(slot) {
      let picked: native.PickedFile[];
      try {
        picked = await native.pickFiles('image', false);
      } catch (err) {
        get().showToast((err as Error).message, 'error');
        return;
      }
      const f = picked?.find((p) => p.kind === 'image' && p.b64);
      if (f?.b64) await get().setBrandImage(slot, base64ToBytes(f.b64), f.name);
    },

    async clearBrandImage(slot) {
      await native.clearImage(slot).catch(() => undefined);
      set((st) => {
        const old = slot === ARTWORK ? st.brand.artwork : st.brand.logo;
        if (old) URL.revokeObjectURL(old.url);
        return { brand: slot === ARTWORK ? { ...st.brand, artwork: null } : { ...st.brand, logo: null } };
      });
    },

    coloursFromArtwork() {
      const art = get().brand.artwork;
      if (!art) return;
      const palette = paletteFromImage(art.image, 4);
      if (!palette.length) return get().showToast('The artwork has no strong colours to use.', 'error');
      const count = get().settings.layerCount;
      for (let i = 0; i < count; i++) get().setLayerVisual(i, { color: palette[i % palette.length] });
      get().showToast(`Layers recoloured from the artwork (${palette.length} colours).`);
    },

    async loadAny(files) {
      const image = files.find((f) => f.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp)$/i.test(f.name));
      if (image) await get().setBrandImage(ARTWORK, new Uint8Array(await image.arrayBuffer()), image.name);
      files = files.filter((f) => f !== image);
      if (!files.length) return;
      const midi = files.filter((f) => isMidiFileName(f.name));
      const audio = files.filter((f) => !isMidiFileName(f.name) && (isAudioFileName(f.name) || f.type.startsWith('audio/')));
      if (midi.length + audio.length < files.length) get().showToast('Only MIDI (.mid, .midi), audio and image files can be loaded.', 'error');
      if (audio.length > 1) get().showToast('One audio file at a time — the first one was used.');
      await Promise.all([midi.length ? get().loadFiles(midi) : null, audio.length ? get().loadAudio(audio[0]) : null]);
    },

    async pickFiles(kind, target) {
      let picked: native.PickedFile[];
      try {
        picked = await native.pickFiles(kind, target.layer === undefined && !target.soundtrack);
      } catch (err) {
        get().showToast((err as Error).message, 'error');
        return;
      }
      if (!picked?.length) return;
      if (target.soundtrack) {
        const f = picked.find((p) => p.kind === 'audio');
        if (f) await get().loadAudio({ path: f.path, name: f.name });
        return;
      }
      if (target.layer !== undefined) {
        const f = picked[0];
        if (f.kind === 'midi' && f.b64) await get().loadMidiBytes(target.layer, f.name, base64ToBytes(f.b64));
        else if (f.kind === 'audio') await get().loadLayerAudio(target.layer, { path: f.path, name: f.name });
        return;
      }
      // Several files: MIDI into layers, audio as the soundtrack.
      const midiFiles = picked.filter((p) => p.kind === 'midi' && p.b64).map((p) => new File([base64ToBytes(p.b64!) as BlobPart], p.name, { type: 'audio/midi' }));
      const audioFile = picked.find((p) => p.kind === 'audio');
      await Promise.all([midiFiles.length ? get().loadFiles(midiFiles) : null, audioFile ? get().loadAudio({ path: audioFile.path, name: audioFile.name }) : null]);
    },

    async loadAudio(file) {
      set({ audioLoading: true, audioError: null });
      try {
        const path = file instanceof File ? await native.uploadFile(file) : file.path;
        set({ audio: { info: { fileName: file.name, fileSize: 0, duration: 0, sampleRate: 0, channels: 0, firstSound: 0 }, status: 'loading', path, offset: 0, bass: new Float32Array(0) } });
        const info = await native.loadAudio(SOUNDTRACK_SLOT, path);
        await get().applyAudioInfo(info);
        if (get().audio?.status === 'ready' && get().soundtrack === 'auto') get().showToast(`“${file.name}” is ready as your video soundtrack.`);
      } catch (err) {
        set({ audioLoading: false, audioError: (err as Error).message, audio: null });
      }
    },

    removeAudio() {
      void native.clearAudio(SOUNDTRACK_SLOT).catch(() => undefined);
      set({ audio: null, audioError: null, audioLoading: false });
      if (get().soundtrack === 'file') set({ soundtrack: 'auto' });
      rebuild();
    },

    setAudioOffset(offset) {
      const audio = get().audio;
      if (!audio) return;
      set({ audio: { ...audio, offset } });
      void native.setAudioOffset(SOUNDTRACK_SLOT, offset).catch(() => undefined);
      rebuild();
    },

    alignAudio() {
      const { audio, timeline } = get();
      const firsts = timeline.tracks.filter((t): t is NoteTrack => !!t && t.count > 0).map((t) => t.start[0]);
      if (!audio || !firsts.length) {
        get().showToast('Load MIDI files first, then align.', 'error');
        return;
      }
      get().setAudioOffset(Math.round((Math.min(...firsts) - audio.info.firstSound) * 1000) / 1000);
    },

    async loadLayerAudio(i, file) {
      const source: LayerSource = { kind: 'audio', input: '', sendId: '' };
      leaveDemo();
      patchSlot(i, {
        loading: true,
        error: null,
        source,
        midi: null,
        stem: { status: 'loading', name: file.name, path: '', error: null, duration: 0, sampleRate: 0, channels: 0, fileSize: 0, offset: 0 },
        name: get().slots[i].customName ? get().slots[i].name : file.name.replace(/\.[a-z0-9]+$/i, ''),
      });
      await commitSource(i, source);
      try {
        const path = file instanceof File ? await native.uploadFile(file) : file.path;
        const info = await native.loadAudio(i, path);
        await get().applyAudioInfo(info);
      } catch (err) {
        patchSlot(i, { loading: false, error: (err as Error).message, stem: null });
      }
      rebuild();
    },

    setStemOffset(i, offset) {
      const stem = get().slots[i].stem;
      if (!stem) return;
      patchSlot(i, { stem: { ...stem, offset } });
      void native.setAudioOffset(i, offset).catch(() => undefined);
      rebuild();
    },

    async setLayerSource(i, source) {
      const slot = get().slots[i];
      if (sameSource(slot.source, source) && !slot.demo) return;
      if (slot.demo) leaveDemo();
      patchSlot(i, { source, error: null, name: nameFor(i, source), ...(source.kind !== 'audio' ? { stem: null } : {}) });
      if (source.kind !== 'audio' && slot.stem) void native.clearAudio(i).catch(() => undefined);
      await commitSource(i, source);
      const key = sourceKey(source, i);
      if (source.kind === 'live' && key && !getField(key)) await native.loadField(key).catch(() => null);
      rebuild();
    },

    async loadSamples() {
      try {
        const files = await Promise.all(
          SAMPLE_FILES.map(async ([name, url]) => {
            const res = await fetch(url);
            if (!res.ok) throw new Error(name);
            return new File([await res.blob()], name, { type: 'audio/midi' });
          }),
        );
        leaveDemo();
        await get().loadFiles(files);
      } catch {
        get().showToast('Sample files could not be loaded.', 'error');
      }
    },

    loadDemo() {
      const demo = createDemoSession();
      const { slots } = get();
      // The demo's four parts go to layers that aren't live audio (Layer 01 usually listens to the master).
      const targets = slots.map((s, i) => (isAudioLayer(s) || (s.midi && !s.demo) ? -1 : i)).filter((i) => i >= 0).slice(0, demo.length);
      if (!targets.length) {
        get().showToast('Every layer is in use. Switch one to “Empty” to play the demo.', 'error');
        return;
      }
      set((s) => ({
        slots: s.slots.map((slot, i) => {
          const k = targets.indexOf(i);
          if (k < 0) return slot;
          return { ...emptySlot(i, { kind: 'midi', input: '', sendId: '' }), visible: slot.visible, muted: slot.muted, midi: demo[k], demo: true, name: demo[k].info.title };
        }),
        settings: { ...s.settings, layerCount: Math.max(s.settings.layerCount, Math.max(...targets) + 1) },
      }));
      rebuild();
      engine.seek(0);
      engine.play();
    },

    removeFile(i) {
      const slot = get().slots[i];
      if (slot.source.kind === 'midi' && !slot.demo) void native.clearMidi(i).catch(() => undefined);
      if (slot.source.kind === 'audio') void native.clearAudio(i).catch(() => undefined);
      const source = slot.source.kind === 'live' ? slot.source : EMPTY_SOURCE;
      patchSlot(i, { ...emptySlot(i, source), visible: slot.visible, muted: slot.muted, name: slot.customName ? slot.name : sourceName(source, get().sends, i), customName: slot.customName });
      if (!sameSource(nativeSources[i], source)) void commitSource(i, source);
      rebuild();
    },

    clearAll() {
      get().slots.forEach((slot, i) => {
        if (slot.source.kind === 'midi' || slot.source.kind === 'audio') get().removeFile(i);
      });
      leaveDemo();
      rebuild();
    },

    clearCaptures() {
      void native.clearCapture('all').catch(() => undefined);
      for (const key of new Set(get().timeline.audioKeys)) {
        if (key && !key.startsWith('stem-')) getField(key)?.clear();
      }
      set({ masterCaptured: 0 });
      rebuild();
      get().showToast('Recorded audio cleared. Play your song again to capture it.');
    },

    setLayerVisual(i, patch) {
      set((s) => ({ layers: s.layers.map((l, j) => (j === i ? { ...l, visual: { ...l.visual, ...patch } } : l)) }));
    },
    setSynth(i, kind) {
      set((s) => ({ layers: s.layers.map((l, j) => (j === i ? { ...l, synth: kind } : l)) }));
    },
    toggleVisible(i) {
      patchSlot(i, { visible: !get().slots[i].visible });
    },
    toggleMute(i) {
      patchSlot(i, { muted: !get().slots[i].muted });
    },
    rename(i, name) {
      const trimmed = name.trim();
      const slot = get().slots[i];
      patchSlot(i, trimmed ? { name: trimmed, customName: true } : { name: slot.midi ? suggestLayerName(slot.midi.info) : sourceName(slot.source, get().sends, i), customName: false });
    },

    setSettings(patch) {
      const prev = get().settings;
      set({ settings: { ...prev, ...patch } });
      const s = get().settings;
      if (s.tempoMode !== prev.tempoMode || s.masterBpm !== prev.masterBpm || s.layerCount !== prev.layerCount) rebuild();
      else if (s.sharedPitch !== prev.sharedPitch) {
        set((st) => ({ timeline: { ...st.timeline, pitchRanges: rangesFor(st.timeline.tracks, st.timeline.audioKeys, s.sharedPitch) } }));
      }
    },
    setArrangement(id) {
      const prev = get().settings.arrangement;
      get().setSettings({ arrangement: id });
      if (id === 'halo') nestHalo();
      else if (prev === 'halo') {
        get().layers.forEach((l, i) => l.visual.shape === 'halo' && get().setLayerVisual(i, { shape: 'flat', shapeAmount: 1 }));
      }
    },
    setVibe(id) {
      const vibe = vibeById(id);
      set((s) => ({
        settings: { ...s.settings, vibe: vibe.id },
        layers: s.layers.map((l, i) => ({ ...l, visual: { ...l.visual, color: paletteColor(vibe, i) } })),
      }));
    },
    setLayerCount(n) {
      const layerCount = Math.max(1, Math.min(MAX_LAYERS, Math.round(n)));
      if (layerCount === get().settings.layerCount) return;
      set((s) => ({
        settings: { ...s.settings, layerCount },
        expandedLayer: s.expandedLayer !== null && s.expandedLayer >= layerCount ? null : s.expandedLayer,
      }));
      // Rings re-nest so every sheet in use has its own.
      if (get().settings.arrangement === 'halo') nestHalo();
      rebuild();
    },
    resetPositions() {
      set((s) => ({ layers: s.layers.map((l) => ({ ...l, visual: { ...l.visual, ...NO_MOVE } })) }));
    },
    editObject(key, patch) {
      set((s) => ({ settings: { ...s.settings, objects: { ...s.settings.objects, [key]: { ...s.settings.objects[key], ...patch } } } }));
    },
    resetObjects(vibe) {
      set((s) => ({
        settings: { ...s.settings, objects: Object.fromEntries(Object.entries(s.settings.objects).filter(([k]) => !k.startsWith(`${vibe}/`))) },
      }));
    },
    lowerAutoQuality() {
      const idx = LEVELS.indexOf(get().autoLevel);
      if (idx > 0) set({ autoLevel: LEVELS[idx - 1] });
    },
    setAutoLevel(autoLevel) {
      set({ autoLevel });
    },
    setRendering(rendering) {
      set({ rendering });
    },
    setSoundtrack(soundtrack) {
      set({ soundtrack });
    },

    togglePlay() {
      engine.toggle();
    },
    stop() {
      engine.stop();
    },
    seek(t) {
      engine.seek(t);
    },
    setLoop(loop) {
      set({ loop });
      engine.setLoop(loop);
    },
    setSpeed(speed) {
      set({ speed });
      engine.setRate(speed);
    },
    setFollowHost(followHost) {
      set({ followHost });
      engine.setFollowHost(followHost);
    },

    applyGenrePreset(id) {
      const preset = presetById(id);
      if (!preset) return;
      const { vibe, ...look } = preset.look;
      // The vibe first: it recolours the sheets with its palette.
      get().setVibe(vibe);
      get().setSettings(look);
      for (let i = 0; i < MAX_LAYERS; i++) get().setLayerVisual(i, { ...NO_MOVE, ...preset.sheets[i % preset.sheets.length] });
      if (look.arrangement === 'halo') nestHalo();
      get().resetCamera();
      lastGenrePreset = id;
      get().showToast(`${preset.name} · ${preset.style}`);
    },
    stepGenrePreset(dir) {
      const i = GENRE_PRESETS.findIndex((p) => p.id === lastGenrePreset);
      const n = GENRE_PRESETS.length;
      get().applyGenrePreset(GENRE_PRESETS[i < 0 ? (dir > 0 ? 0 : n - 1) : (i + dir + n) % n].id);
    },
    savePreset(name) {
      const { settings, layers, presets } = get();
      const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
      // A preset is a look: the song's title stays with the song.
      const look = { ...settings, ...keptByLooks(DEFAULT_SETTINGS) };
      set({ presets: [...presets, { id, name: name.trim() || `Preset ${presets.length + 1}`, settings: look, layers: structuredClone(layers) }] });
      get().showToast('Preset saved.');
    },
    loadPreset(id) {
      const preset = get().presets.find((p) => p.id === id);
      if (!preset) return;
      // The number of sheets is about your sources and the title about your song, not the look, so they stay.
      get().setSettings({ ...DEFAULT_SETTINGS, ...preset.settings, ...keptByLooks(get().settings) });
      preset.layers.forEach((l, i) => {
        get().setLayerVisual(i, l.visual);
        get().setSynth(i, l.synth);
      });
      get().showToast(`Loaded “${preset.name}”.`);
    },
    deletePreset(id) {
      set({ presets: get().presets.filter((p) => p.id !== id) });
    },
    resetDefaults() {
      get().setSettings({ ...DEFAULT_SETTINGS, ...keptByLooks(get().settings) });
      for (let i = 0; i < MAX_LAYERS; i++) {
        const d = defaultLayerPrefs(i);
        get().setLayerVisual(i, d.visual);
        get().setSynth(i, d.synth);
      }
      get().resetCamera();
      get().showToast('Visual settings reset to defaults.');
    },

    setUi(patch) {
      set(patch);
    },
    showToast(text, kind = 'info', action) {
      set({ toast: { text, kind, action } });
      window.clearTimeout(toastTimer);
      toastTimer = window.setTimeout(() => set({ toast: null }), action ? 6000 : 3200);
    },
    resetCamera() {
      set({ cameraResetToken: get().cameraResetToken + 1 });
    },
    takeScreenshot() {
      set({ screenshotToken: get().screenshotToken + 1 });
    },

    applySources(sources, sends) {
      nativeSources = Array.from({ length: MAX_LAYERS }, (_, i) => ({ ...EMPTY_SOURCE, ...(sources[i] ?? {}) }));
      set({ sends });
      const { slots, settings } = get();
      let changed = false;
      let needed = settings.layerCount;
      const next = slots.map((slot, i) => {
        const src = nativeSources[i];
        // Names of sheets that follow a Send update with it.
        const name = slot.customName ? slot.name : slot.midi && !slot.demo ? slot.name : sourceName(src, sends, i);
        if (slot.demo && src.kind === 'empty') return slot;
        if (sameSource(slot.source, src) && !slot.demo) {
          if (name !== slot.name && src.kind === 'live') {
            changed = true;
            return { ...slot, name };
          }
          return slot;
        }
        changed = true;
        if (src.kind === 'live' && i >= needed) needed = i + 1;
        return { ...slot, demo: false, midi: src.kind === 'midi' ? (slot.demo ? null : slot.midi) : null, stem: src.kind === 'audio' ? slot.stem : null, source: src, name, error: null };
      });
      if (!changed) return;
      set({ slots: next, settings: { ...settings, layerCount: Math.min(MAX_LAYERS, needed) } });
      rebuild();
    },

    async applyAudioInfo(info) {
      if (info.slot === SOUNDTRACK_SLOT) {
        if (info.status === 'empty') {
          set({ audio: null, audioLoading: false });
          return;
        }
        const bass = info.status === 'ready' ? await native.fetchFloats('api/bass/soundtrack').catch(() => new Float32Array(0)) : new Float32Array(0);
        set({
          audioLoading: info.status === 'loading',
          audioError: info.status === 'error' ? info.error : null,
          audio:
            info.status === 'error'
              ? null
              : {
                  info: { fileName: info.name, fileSize: info.fileSize, duration: info.duration, sampleRate: info.sampleRate, channels: info.channels, firstSound: info.firstSound },
                  status: info.status === 'ready' ? 'ready' : 'loading',
                  path: info.path,
                  offset: info.offset,
                  bass,
                },
        });
        rebuild();
        return;
      }
      const i = info.slot;
      if (i < 0 || i >= MAX_LAYERS) return;
      if (info.status === 'empty') {
        if (get().slots[i].stem) patchSlot(i, { stem: null });
        return;
      }
      const stem: StemState = {
        status: info.status === 'ready' ? 'ready' : info.status === 'error' ? 'error' : 'loading',
        name: info.name,
        path: info.path,
        error: info.status === 'error' ? info.error : null,
        duration: info.duration,
        sampleRate: info.sampleRate,
        channels: info.channels,
        fileSize: info.fileSize,
        offset: info.offset,
      };
      patchSlot(i, { stem, loading: stem.status === 'loading', error: stem.error });
      if (stem.status === 'ready') await native.loadField(`stem-${i}`).catch(() => null);
      rebuild();
    },

    syncDuration() {
      const duration = contentDuration();
      if (Math.abs(duration - get().timeline.duration) < 1e-6) return;
      set((s) => ({ timeline: { ...s.timeline, duration, bass: midiBassEnvelope(s.timeline.tracks, duration) } }));
      engine.setDuration(duration);
    },
  };
});

// ------------------------------------------------------------------------------- persistence

/** What a project remembers (saved with the plug-in's state). */
interface InstanceState {
  v: 1;
  settings: Settings;
  layers: LayerPrefs[];
  slots: { name: string; customName: boolean; visible: boolean; muted: boolean }[];
  loop: boolean;
  speed: number;
  followHost: boolean;
  soundtrack: SoundtrackChoice;
}

/** The looks a new TIDAL starts with: your last-used settings, on this computer. */
interface GlobalPrefs {
  settings: Settings;
  layers: LayerPrefs[];
  loop: boolean;
}

export function snapshotInstance(): InstanceState {
  const s = useSessionStore.getState();
  return {
    v: 1,
    settings: s.settings,
    layers: s.layers,
    slots: s.slots.map((slot) => ({ name: slot.name, customName: slot.customName, visible: slot.visible, muted: slot.muted })),
    loop: s.loop,
    speed: s.speed,
    followHost: s.followHost,
    soundtrack: s.soundtrack,
  };
}

/** Deep-merges saved looks over the defaults, so settings added later still get their defaults. */
function mergeLooks(p: Partial<GlobalPrefs>, current = useSessionStore.getState()) {
  return {
    settings: { ...DEFAULT_SETTINGS, ...current.settings, ...p.settings },
    layers: current.layers.map((l, i) => ({
      synth: p.layers?.[i]?.synth ?? l.synth,
      visual: { ...l.visual, ...p.layers?.[i]?.visual },
    })),
  };
}

function parse<T>(text: string | null | undefined): Partial<T> | null {
  if (!text) return null;
  try {
    const v = JSON.parse(text);
    return v && typeof v === 'object' ? (v as Partial<T>) : null;
  } catch {
    return null;
  }
}

/** Applies a project's saved state (or, for a new instance, the last-used looks). */
export function restoreState(instanceJson: string | null, prefsJson: string | null, presetsJson: string | null) {
  const instance = parse<InstanceState>(instanceJson);
  const prefs = parse<GlobalPrefs>(prefsJson);
  const presets = parse<{ presets: Preset[] }>(presetsJson);
  const s = useSessionStore.getState();
  const source = instance ?? prefs ?? {};
  const looks = mergeLooks(source as Partial<GlobalPrefs>, s);
  useSessionStore.setState({
    ...looks,
    // A new instance: keep the default sheet count (the master plus three).
    settings: instance ? looks.settings : { ...looks.settings, layerCount: DEFAULT_LAYER_COUNT },
    presets: Array.isArray(presets?.presets) ? presets.presets : s.presets,
    loop: typeof source.loop === 'boolean' ? source.loop : s.loop,
    speed: typeof instance?.speed === 'number' ? instance.speed : 1,
    followHost: instance?.followHost ?? true,
    soundtrack: instance?.soundtrack ?? 'auto',
    slots: instance?.slots
      ? s.slots.map((slot, i) => {
          const saved = instance.slots![i];
          return saved ? { ...slot, name: saved.customName ? saved.name : slot.name, customName: !!saved.customName, visible: saved.visible !== false, muted: !!saved.muted } : slot;
        })
      : s.slots,
  });
  const st = useSessionStore.getState();
  engine.configure({ loop: st.loop, rate: st.speed, followHost: st.followHost });
}

/** Re-applies looks written by the other view (the full-screen window or the plug-in window). */
export function applyRemoteInstance(json: string) {
  const instance = parse<InstanceState>(json);
  if (!instance) return;
  const s = useSessionStore.getState();
  const looks = mergeLooks(instance as Partial<GlobalPrefs>, s);
  const countChanged = looks.settings.layerCount !== s.settings.layerCount;
  useSessionStore.setState({
    ...looks,
    loop: instance.loop ?? s.loop,
    speed: instance.speed ?? s.speed,
    followHost: instance.followHost ?? s.followHost,
    soundtrack: instance.soundtrack ?? s.soundtrack,
    slots: s.slots.map((slot, i) => {
      const saved = instance.slots?.[i];
      return saved ? { ...slot, name: saved.name || slot.name, customName: !!saved.customName, visible: saved.visible !== false, muted: !!saved.muted } : slot;
    }),
  });
  const st = useSessionStore.getState();
  engine.setLoop(st.loop);
  engine.setRate(st.speed);
  engine.setFollowHost(st.followHost);
  if (countChanged) st.setLayerCount(st.settings.layerCount);
}

export function globalPrefsJson(): string {
  const s = useSessionStore.getState();
  // The song's title belongs to its project, not to the next one.
  const { titleArtist: _artist, titleTrack: _track, ...settings } = s.settings;
  return JSON.stringify({ settings, layers: s.layers, loop: s.loop });
}

export function presetsJson(): string {
  return JSON.stringify({ presets: useSessionStore.getState().presets });
}

// Mirror the clock's transport state into the store (for the play button and DAW indicators).
engine.subscribe(() => {
  const st = useSessionStore.getState();
  const playing = engine.isPlaying();
  const hostDriven = engine.isHostDriven();
  if (st.playing !== playing || st.hostDriven !== hostDriven) useSessionStore.setState({ playing, hostDriven });
});
