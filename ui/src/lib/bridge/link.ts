import { getBackend } from './backend';
import type { Backend } from './backend';
import { COLS_PER_SEC, ENV_RATE, SOUNDTRACK_SLOT, parsePacket, sourceKey } from './protocol';
import type { AudioSlotInfo, InitData, LivePacket } from './protocol';
import * as native from './native';
import { engine } from '../audio/playbackEngine';
import { ensureField, getField } from '../visualization/audioField';
import { ARTWORK, LOGO, decodeImage } from '../brand/images';
import { applyRemoteInstance, globalPrefsJson, presetsJson, restoreState, snapshotInstance, useSessionStore } from '../../store/sessionStore';

/**
 * The live connection between the UI and the plug-in: startup, then a steady poll for the DAW's
 * transport, levels and newly analysed audio, and saving the UI state into the project.
 */

/** Levels of this track and the sidechain (RMS L/R, peak L/R), read by meters every frame. */
export const meters = { main: [0, 0, 0, 0], sidechain: [0, 0, 0, 0], sidechainActive: false };

/** The master's (this track's) bass envelope by song time — drives the scenery in renders. */
export const masterBass = {
  data: new Float32Array(0),
  length: 0,
  /** Latest live value, for real-time playback. */
  live: 0,
};

let backend: Backend | null = null;
let seq = 0;
let versions = { sources: 0, audio: 0, registry: 0, ui: 0, images: 0 };
let audioGenerations: number[] = [];
let applyingRemote = false;
let started = false;

function growBass(length: number) {
  if (length <= masterBass.data.length) return;
  const next = new Float32Array(Math.max(length, masterBass.data.length * 2, 4096));
  next.set(masterBass.data);
  masterBass.data = next;
}

/** Fields the visible layers need. */
function keysInUse(): string[] {
  const { slots } = useSessionStore.getState();
  const keys = new Set<string>(['main']);
  slots.forEach((slot, i) => {
    const key = sourceKey(slot.source, i);
    if (key && slot.source.kind === 'live') keys.add(key);
  });
  return [...keys];
}

/** Fetches every live field in full (after a reset, and before a render so nothing is missing). */
export async function reloadLiveFields() {
  await Promise.all(keysInUse().map((key) => native.loadField(key).catch(() => null)));
  const bass = await native.fetchFloats('api/bass/main').catch(() => new Float32Array(0));
  masterBass.data = new Float32Array(bass);
  masterBass.length = bass.length;
  useSessionStore.setState({ masterCaptured: getField('main')?.extent ?? 0 });
  useSessionStore.getState().syncDuration();
}

async function refreshSources() {
  const r = await native.getSources();
  versions.sources = r.sourcesVersion;
  versions.registry = r.registryVersion;
  useSessionStore.getState().applySources(r.sources, r.sends);
  // Newly chosen live sources: fetch what they have recorded so far.
  await Promise.all(keysInUse().filter((k) => !getField(k)).map((k) => native.loadField(k).catch(() => null)));
  useSessionStore.getState().syncDuration();
}

async function refreshAudio() {
  for (let slot = 0; slot <= SOUNDTRACK_SLOT; slot++) {
    const info = await native.audioInfo(slot).catch(() => null);
    if (!info || audioGenerations[slot] === info.generation * 10 + statusCode(info)) continue;
    audioGenerations[slot] = info.generation * 10 + statusCode(info);
    await useSessionStore.getState().applyAudioInfo(info);
  }
}

const statusCode = (info: AudioSlotInfo) => ['empty', 'loading', 'ready', 'error'].indexOf(info.status);

function handlePacket(p: LivePacket, blob: Uint8Array, receivedAt: number) {
  engine.onHost(p.host, receivedAt);
  meters.main = p.meters.main;
  meters.sidechain = p.meters.sidechain;
  meters.sidechainActive = p.meters.sidechainActive;
  masterBass.live = p.liveBass;

  const store = useSessionStore.getState();
  const hostDriven = engine.isHostDriven();
  const h = p.host;
  if (
    store.host.valid !== h.valid ||
    store.host.playing !== h.playing ||
    Math.abs(store.host.bpm - h.bpm) > 0.004 ||
    store.host.sigNum !== h.sigNum ||
    store.host.sigDen !== h.sigDen ||
    store.hostDriven !== hostDriven
  ) {
    const bpmChanged = Math.abs(store.host.bpm - h.bpm) > 0.004;
    useSessionStore.setState({ host: { valid: h.valid, playing: h.playing, bpm: h.bpm, sigNum: h.sigNum, sigDen: h.sigDen }, hostDriven });
    // The DAW's tempo is the default master tempo: re-time when it changes.
    if (bpmChanged && store.settings.masterBpm === null) store.setSettings({});
    if (bpmChanged) useSessionStore.getState().syncDuration();
  }
  const cinemaReady = !!p.cinemaReady;
  if (store.link.cinema !== p.cinema || store.link.cinemaReady !== cinemaReady) useSessionStore.setState({ link: { ...store.link, cinema: p.cinema, cinemaReady } });

  if (p.reset) {
    void reloadLiveFields();
  } else {
    let grew = false;
    for (const u of p.updates) {
      const field = ensureField(u.key);
      const before = field.extent;
      field.writeColumns(u.cols, blob, u.offset);
      const last = Math.max(...u.cols);
      field.mergeOnsets(Math.min(...u.cols) / COLS_PER_SEC, (last + 1) / COLS_PER_SEC, u.onsets);
      field.liveHead = last / COLS_PER_SEC;
      field.liveHeadAt = receivedAt;
      if (u.key === 'main') {
        if (u.bass && u.bassStart !== undefined) {
          growBass(u.bassStart + u.bass.length);
          masterBass.data.set(u.bass, u.bassStart);
          masterBass.length = Math.max(masterBass.length, u.bassStart + u.bass.length);
        }
        if (Math.abs(field.extent - store.masterCaptured) > 0.5) useSessionStore.setState({ masterCaptured: field.extent });
      }
      if (field.extent > before) grew = true;
    }
    if (grew && Math.max(...p.updates.map((u) => getField(u.key)?.extent ?? 0)) > useSessionStore.getState().timeline.duration - 3) {
      useSessionStore.getState().syncDuration();
    }
  }

  if (p.sourcesVersion !== versions.sources || p.registryVersion !== versions.registry) {
    versions.sources = p.sourcesVersion;
    versions.registry = p.registryVersion;
    void refreshSources();
  }
  if (p.imagesVersion !== undefined && p.imagesVersion !== versions.images) {
    versions.images = p.imagesVersion;
    void reloadBrandImages();
  }
  if (p.audioVersion !== versions.audio) {
    versions.audio = p.audioVersion;
    void refreshAudio();
  }
  if (p.uiVersion !== versions.ui) {
    versions.ui = p.uiVersion;
    const self = backend?.view ?? 1;
    if (p.uiWriter !== self) void pullUiState();
  }
  seq = p.seq;
}

async function pullUiState() {
  const r = await native.call<{ ui: string; version: number }>('tidal_getUiState').catch(() => null);
  if (!r?.ui) return;
  versions.ui = r.version;
  applyingRemote = true;
  try {
    applyRemoteInstance(r.ui);
  } finally {
    applyingRemote = false;
  }
}

function startPolling() {
  let failures = 0;
  const tick = async () => {
    const started = performance.now();
    try {
      const buffer = await backend!.fetchBinary(`api/live/${seq}`);
      const { json, blob } = parsePacket<LivePacket>(buffer);
      handlePacket(json, blob, performance.now());
      failures = 0;
    } catch (err) {
      if (++failures === 20) native.log(`live poll failing: ${(err as Error).message}`);
    }
    const spent = performance.now() - started;
    window.setTimeout(tick, Math.max(4, 22 - spent));
  };
  void tick();
}

/** Saves looks and layer settings into the project (and as the defaults for new instances). */
function startPersistence() {
  let timer = 0;
  let lastInstance = JSON.stringify(snapshotInstance());
  let lastPresets = presetsJson();
  useSessionStore.subscribe(() => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      const instance = JSON.stringify(snapshotInstance());
      if (instance !== lastInstance) {
        lastInstance = instance;
        if (!applyingRemote) {
          void native.call('tidal_setUiState', instance).catch(() => undefined);
          void native.call('tidal_savePrefs', globalPrefsJson()).catch(() => undefined);
        }
      }
      const presets = presetsJson();
      if (presets !== lastPresets) {
        lastPresets = presets;
        void native.call('tidal_savePresets', presets).catch(() => undefined);
      }
    }, 350);
  });
}

/** Connects to the plug-in (or the browser preview), restores the session and starts polling. */
export async function startLink(): Promise<InitData | null> {
  if (started) return null;
  started = true;
  backend = await getBackend();
  const init = await backend.call<InitData>('tidal_init');

  useSessionStore.setState({
    link: {
      connected: true,
      // (&asplugin: the browser preview presents itself as the plug-in, for documentation pictures.)
      plugin: backend.kind === 'juce' || new URLSearchParams(location.search).has('asplugin'),
      view: init.view,
      platform: init.platform,
      version: init.version,
      hostName: init.host,
      trackName: init.trackName,
      exportFolder: init.exportFolder,
      cinema: false,
      cinemaReady: false,
    },
    // The full-screen window starts clean: only the scene.
    ...(init.view === 2 ? { uiVisible: false } : {}),
  });

  restoreState(init.ui || null, init.prefs || null, init.presets || null);
  versions = { sources: init.sourcesVersion, audio: init.audioVersion, registry: init.registryVersion, ui: init.uiVersion, images: init.imagesVersion ?? 0 };
  if (init.images?.length) void reloadBrandImages();
  seq = init.liveSeq;

  const store = useSessionStore.getState();
  store.applySources(init.sources, init.sends);

  await Promise.all(
    init.midi.map(async (m) => {
      const bytes = new Uint8Array(await native.fetchBinary(`api/midi/${m.layer}`));
      if (bytes.length) await useSessionStore.getState().loadMidiBytes(m.layer, m.name, bytes, false);
    }),
  );

  audioGenerations = init.audio.map((a) => a.generation * 10 + statusCode(a));
  for (const info of init.audio) if (info.status !== 'empty') await useSessionStore.getState().applyAudioInfo(info);

  await reloadLiveFields();
  startPersistence();
  startPolling();

  if (backend.selfTest) void import('./selfTest').then((m) => m.runSelfTest(init));
  return init;
}

/** Bass level for the scenery at a song time: the master's own low end where it was captured. */
export function capturedBassAt(t: number): number | null {
  const x = t * ENV_RATE;
  if (!(x >= 0) || x >= masterBass.length - 1) return null;
  const i = Math.floor(x);
  return masterBass.data[i] + (masterBass.data[i + 1] - masterBass.data[i]) * (x - i);
}

/** Your artwork and logo, from the project (after a load, or when the other window changed them). */
let imageLoad = 0;
export async function reloadBrandImages() {
  const b = backend;
  if (!b) return;
  const load = ++imageLoad;
  const images = await Promise.all(
    [ARTWORK, LOGO].map(async (slot) => {
      try {
        const bytes = new Uint8Array(await b.fetchBinary(`api/image/${slot}`));
        return bytes.length ? await decodeImage(bytes, slot === ARTWORK ? 'Artwork' : 'Logo') : null;
      } catch {
        return null;
      }
    }),
  );
  if (load !== imageLoad) return images.forEach((img) => img && URL.revokeObjectURL(img.url));
  const old = useSessionStore.getState().brand;
  for (const img of [old.artwork, old.logo]) if (img) URL.revokeObjectURL(img.url);
  useSessionStore.setState({ brand: { artwork: images[0], logo: images[1] } });
}
