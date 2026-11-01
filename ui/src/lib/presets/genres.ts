import type { ArrangementId } from '../visualization/arrangements';
import type { CameraMove } from '../visualization/cinematic';
import type { ShapeId } from '../visualization/shapes';
import type { LayerPrefs, LayerVisual, Settings } from '../../store/sessionStore';

/**
 * Ready-made looks, one per genre: a vibe (which also dresses the interface), an arrangement, a
 * camera move, effects tuned to how the genre hits, and a shape per sheet. Applying one changes the
 * look only: sources, files, artwork, titles and the number of sheets stay as they are.
 */

export const GENRES = ['Electronic', 'Bass music', 'Hip-hop & R&B', 'Pop', 'Rock & metal', 'Chill', 'Cinematic', 'World'] as const;
export type Genre = (typeof GENRES)[number];

export type Look = Pick<
  Settings,
  | 'vibe'
  | 'arrangement'
  | 'layerSpacing'
  | 'cameraMove'
  | 'cinematic'
  | 'autoOrbit'
  | 'orbitSpeed'
  | 'drift'
  | 'viewMode'
  | 'windowSeconds'
  | 'terrainScale'
  | 'animation'
  | 'futureLevel'
  | 'darkness'
  | 'fog'
  | 'bloom'
  | 'gridDensity'
  | 'particles'
  | 'sprinkles'
  | 'props'
  | 'propMotion'
  | 'vibration'
  | 'fxFlash'
  | 'fxSplit'
  | 'fxDrop'
  | 'fxGlitch'
  | 'fxKaleido'
  | 'fxMirror'
  | 'fxGrain'
  | 'fxScanlines'
  | 'fxHue'
  | 'fxSparks'
>;

export type SheetLook = Pick<LayerVisual, 'shape' | 'shapeAmount' | 'intensity' | 'displacement' | 'contour' | 'glow' | 'motion'>;

export interface GenrePreset {
  id: string;
  name: string;
  genre: Genre;
  /** The style it is made for, as people search for it ("Berlin techno"). */
  style: string;
  /** One line on how it looks. */
  tagline: string;
  look: Look;
  /** Sheets 01–04; sheets 05–08 repeat them. */
  sheets: SheetLook[];
}

/** Everything a preset does not set goes back to these, so a preset always looks the same. */
export const LOOK_BASE: Look = {
  vibe: 'cavern',
  arrangement: 'stack',
  layerSpacing: 1.5,
  cameraMove: 'tour',
  cinematic: true,
  autoOrbit: false,
  orbitSpeed: 0.35,
  drift: true,
  viewMode: 'window',
  windowSeconds: 16,
  terrainScale: 1,
  animation: 1,
  futureLevel: 0.45,
  darkness: 0.55,
  fog: 0.5,
  bloom: 1,
  gridDensity: 1,
  particles: true,
  sprinkles: true,
  props: true,
  propMotion: 1,
  vibration: 0.3,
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
};

const SHEET: SheetLook = { shape: 'flat', shapeAmount: 1, intensity: 1, displacement: 1, contour: 0.5, glow: 1, motion: 1 };
const sheet = (shape: ShapeId, shapeAmount = 1, more: Partial<SheetLook> = {}): SheetLook => ({ ...SHEET, shape, shapeAmount, ...more });
const all = (s: SheetLook): SheetLook[] => [s, s, s, s];
/** Four Halo rings nesting outward round the artwork. */
const rings = (more: Partial<SheetLook> = {}): SheetLook[] => [0.25, 0.65, 1.05, 1.45].map((a) => sheet('halo', a, more));

type Def = Omit<GenrePreset, 'look'> & { look: Partial<Look> & { vibe: string; arrangement: ArrangementId; cameraMove: CameraMove } };

const DEFS: Def[] = [
  // ------------------------------------------------------------------------------ electronic
  {
    id: 'festival',
    name: 'Main Stage',
    genre: 'Electronic',
    style: 'Big-room EDM',
    tagline: 'A fanned wall of light that flashes and punches on every drop.',
    look: { vibe: 'neon', arrangement: 'fan', cameraMove: 'tour', windowSeconds: 12, bloom: 1.5, fxFlash: 0.75, fxDrop: 1, fxSplit: 0.35, fxSparks: 0.8, vibration: 0.5 },
    sheets: [sheet('curve', 0.7, { glow: 1.4 }), sheet('curve', 0.5), sheet('wave', 0.5), sheet('curve', 0.3)],
  },
  {
    id: 'techno',
    name: 'Warehouse',
    genre: 'Electronic',
    style: 'Berlin techno',
    tagline: 'A tight black stack, hard light, scan lines, nothing wasted.',
    look: { vibe: 'obsidian', arrangement: 'stack', layerSpacing: 1.05, cameraMove: 'orbit', windowSeconds: 8, darkness: 0.85, fxFlash: 0.55, fxDrop: 0.7, fxScanlines: 0.3, fxGrain: 0.25, vibration: 0.45 },
    sheets: all(sheet('flat', 1, { contour: 0.8, motion: 0.6 })),
  },
  {
    id: 'deep-house',
    name: 'Deep End',
    genre: 'Electronic',
    style: 'Deep house',
    tagline: 'Stairs sinking into blue water, the camera gliding with the groove.',
    look: { vibe: 'abyss', arrangement: 'stairs', cameraMove: 'glide', fog: 0.7, fxFlash: 0.25, fxDrop: 0.4, fxSparks: 0.4, vibration: 0.25 },
    sheets: all(sheet('wave', 0.45, { motion: 0.8 })),
  },
  {
    id: 'tech-house',
    name: 'Grid Lock',
    genre: 'Electronic',
    style: 'Tech house',
    tagline: 'A floor of tiles, wireframe-clean, pulling back as the groove builds.',
    look: { vibe: 'datawire', arrangement: 'tiles', cameraMove: 'zoom', gridDensity: 1.4, fxFlash: 0.45, fxDrop: 0.55, fxSplit: 0.2 },
    sheets: all(sheet('crate', 0.35)),
  },
  {
    id: 'trance',
    name: 'Euphoria',
    genre: 'Electronic',
    style: 'Trance',
    tagline: 'A spiral rising under the aurora, colours drifting toward the breakdown.',
    look: { vibe: 'aurora', arrangement: 'spiral', cameraMove: 'tour', bloom: 1.2, fxHue: 0.25, fxSparks: 0.7, fxDrop: 0.85, fxFlash: 0.4 },
    sheets: all(sheet('curve', 0.9, { glow: 1.05, intensity: 0.85 })),
  },
  {
    id: 'psytrance',
    name: 'Mandala',
    genre: 'Electronic',
    style: 'Psytrance',
    tagline: 'Petals folded through a six-way kaleidoscope, hues turning with the bassline.',
    look: { vibe: 'neon', arrangement: 'petals', cameraMove: 'orbit', orbitSpeed: 0.6, fxKaleido: 6, fxHue: 0.6, fxSparks: 0.6, fxFlash: 0.4, fxDrop: 0.7 },
    sheets: all(sheet('ripple', 0.8)),
  },
  {
    id: 'synthwave',
    name: 'Outrun',
    genre: 'Electronic',
    style: 'Synthwave',
    tagline: 'Stairs toward the sunset, low over the grid with VHS lines.',
    look: { vibe: 'synthwave', arrangement: 'stairs', cameraMove: 'glide', fxScanlines: 0.35, fxSplit: 0.25, fxFlash: 0.35, fxDrop: 0.6, fxSparks: 0.3 },
    sheets: all(sheet('flat', 1, { glow: 1.2 })),
  },
  {
    id: 'vaporwave',
    name: 'Plaza',
    genre: 'Electronic',
    style: 'Vaporwave',
    tagline: 'A slow ring of pink screens, mirrored side to side and washed through tape.',
    look: { vibe: 'synthwave', arrangement: 'ring', cameraMove: 'orbit', orbitSpeed: 0.2, animation: 0.7, fxMirror: 'x', fxHue: 0.35, fxScanlines: 0.5, fxGrain: 0.35, fxFlash: 0.2, fxDrop: 0.4 },
    sheets: all(sheet('wave', 0.5, { motion: 0.5 })),
  },
  {
    id: 'hyperpop',
    name: 'Overclock',
    genre: 'Electronic',
    style: 'Hyperpop',
    tagline: 'Mirrored four ways, glitching and splitting at full saturation.',
    look: { vibe: 'synthwave', arrangement: 'petals', cameraMove: 'orbit', orbitSpeed: 0.9, fxMirror: 'xy', fxHue: 0.7, fxGlitch: 0.6, fxSplit: 0.8, fxFlash: 0.6, fxDrop: 1, fxSparks: 0.8 },
    sheets: all(sheet('blob', 0.9)),
  },
  // ------------------------------------------------------------------------------ bass music
  {
    id: 'dubstep',
    name: 'Riddim Furnace',
    genre: 'Bass music',
    style: 'Dubstep',
    tagline: 'Molten peaks that glitch, split and jolt when the bass drops.',
    look: { vibe: 'ember', arrangement: 'stack', cameraMove: 'tour', terrainScale: 1.3, fxDrop: 1, fxGlitch: 0.8, fxSplit: 0.7, fxFlash: 0.8, fxSparks: 0.7, vibration: 0.7 },
    sheets: all(sheet('crate', 0.6, { displacement: 1.3 })),
  },
  {
    id: 'trap-nation',
    name: 'Bass Halo',
    genre: 'Bass music',
    style: 'EDM trap',
    tagline: 'Rings of sound round your artwork, the circular look of the big bass channels.',
    look: { vibe: 'obsidian', arrangement: 'halo', cameraMove: 'zoom', fxDrop: 1, fxSplit: 0.5, fxSparks: 0.7, fxFlash: 0.6, bloom: 1.4 },
    sheets: rings({ glow: 1.3 }),
  },
  {
    id: 'future-bass',
    name: 'Sugar Rush',
    genre: 'Bass music',
    style: 'Future bass',
    tagline: 'Neon rings round the artwork, sparks and colour shifts on every chord swell.',
    look: { vibe: 'synthwave', arrangement: 'halo', cameraMove: 'zoom', fxDrop: 1, fxSparks: 1, fxHue: 0.3, fxSplit: 0.3, fxFlash: 0.5, bloom: 1.4 },
    sheets: rings({ glow: 1.4 }),
  },
  {
    id: 'dnb',
    name: 'Rollers',
    genre: 'Bass music',
    style: 'Drum & bass',
    tagline: 'A fast six-second window cascading back, the camera skimming the breaks.',
    look: { vibe: 'cavern', arrangement: 'cascade', cameraMove: 'glide', windowSeconds: 6, fxSplit: 0.5, fxDrop: 1, fxGlitch: 0.35, fxFlash: 0.55, fxSparks: 0.6 },
    sheets: all(sheet('flat', 1, { motion: 1.4 })),
  },
  {
    id: 'liquid',
    name: 'Undercurrent',
    genre: 'Bass music',
    style: 'Liquid drum & bass',
    tagline: 'Rolling waves spiralling up through deep water, light on their feet.',
    look: { vibe: 'abyss', arrangement: 'spiral', cameraMove: 'orbit', orbitSpeed: 0.3, fog: 0.6, fxSparks: 0.45, fxHue: 0.1, fxFlash: 0.3, fxDrop: 0.6 },
    sheets: all(sheet('wave', 0.65, { glow: 1.2, motion: 1.2 })),
  },
  {
    id: 'hardstyle',
    name: 'Raw Kick',
    genre: 'Bass music',
    style: 'Hardstyle',
    tagline: 'A fan of fire that flashes white on every distorted kick.',
    look: { vibe: 'ember', arrangement: 'fan', cameraMove: 'tour', fxFlash: 0.9, fxDrop: 1, fxGlitch: 0.5, fxSplit: 0.4, vibration: 0.7 },
    sheets: all(sheet('saddle', 0.5)),
  },
  // --------------------------------------------------------------------------- hip-hop & R&B
  {
    id: 'boom-bap',
    name: 'Dusty Crates',
    genre: 'Hip-hop & R&B',
    style: 'Boom bap',
    tagline: 'Stone and grain, two by two, steady on the beat.',
    look: { vibe: 'bedrock', arrangement: 'side', cameraMove: 'current', fxGrain: 0.45, fxFlash: 0.3, fxDrop: 0.3 },
    sheets: all(sheet('flat', 1, { contour: 0.75 })),
  },
  {
    id: 'trap',
    name: 'Rage',
    genre: 'Hip-hop & R&B',
    style: 'Trap and rage',
    tagline: 'Black rings round the cover, 808s splitting the colour.',
    look: { vibe: 'datawire', arrangement: 'halo', cameraMove: 'zoom', fxDrop: 0.9, fxSplit: 0.45, fxGlitch: 0.3, fxFlash: 0.5 },
    sheets: rings(),
  },
  {
    id: 'drill',
    name: 'Concrete',
    genre: 'Hip-hop & R&B',
    style: 'Drill',
    tagline: 'Cold cascading panels in blue-white wire, grainy and sliding.',
    look: { vibe: 'datawire', arrangement: 'cascade', cameraMove: 'tour', fxGrain: 0.35, fxScanlines: 0.2, fxSplit: 0.3, fxFlash: 0.4, fxDrop: 0.6 },
    sheets: all(sheet('twist', 0.35)),
  },
  {
    id: 'phonk',
    name: 'Drift Phonk',
    genre: 'Hip-hop & R&B',
    style: 'Phonk',
    tagline: 'Mirrored embers, low and fast over the road, cowbells glitching.',
    look: { vibe: 'ember', arrangement: 'stairs', cameraMove: 'glide', fxMirror: 'x', fxDrop: 1, fxGlitch: 0.5, fxGrain: 0.4, fxFlash: 0.6, fxSplit: 0.3 },
    sheets: all(sheet('wave', 0.6)),
  },
  {
    id: 'lofi',
    name: 'Lo-fi Desk',
    genre: 'Hip-hop & R&B',
    style: 'Lo-fi',
    tagline: 'A paper stack, slow and grainy, like a study session at 2 a.m.',
    look: { vibe: 'paper', arrangement: 'stack', cameraMove: 'current', animation: 0.6, fxGrain: 0.55, fxFlash: 0.1, fxDrop: 0.15, vibration: 0.1 },
    sheets: all(sheet('wave', 0.3, { motion: 0.5 })),
  },
  {
    id: 'rnb',
    name: 'After Hours',
    genre: 'Hip-hop & R&B',
    style: 'R&B and soul',
    tagline: 'Curved sheets fanned out in deep water, slow and glowing.',
    look: { vibe: 'abyss', arrangement: 'fan', cameraMove: 'tour', bloom: 1.3, fxSparks: 0.35, fxHue: 0.1, fxFlash: 0.25, fxDrop: 0.45 },
    sheets: all(sheet('curve', 0.6)),
  },
  // ------------------------------------------------------------------------------------- pop
  {
    id: 'pop',
    name: 'Chart Topper',
    genre: 'Pop',
    style: 'Pop',
    tagline: 'A bright spiral on ice, every chorus bursting with sparks.',
    look: { vibe: 'glacier', arrangement: 'spiral', cameraMove: 'tour', fxFlash: 0.5, fxDrop: 0.75, fxSparks: 0.5 },
    sheets: all(sheet('dome', 0.5)),
  },
  {
    id: 'kpop',
    name: 'Stage Lights',
    genre: 'Pop',
    style: 'K-pop',
    tagline: 'Tiles of neon in sync, sharp colour splits and quick hue changes.',
    look: { vibe: 'synthwave', arrangement: 'tiles', cameraMove: 'tour', fxSplit: 0.4, fxHue: 0.35, fxSparks: 0.7, fxFlash: 0.55, fxDrop: 0.8 },
    sheets: all(sheet('crate', 0.4, { glow: 1.3 })),
  },
  {
    id: 'indie',
    name: 'Bedroom Pop',
    genre: 'Pop',
    style: 'Indie and bedroom pop',
    tagline: 'Soft green hills side by side, film grain, no hurry.',
    look: { vibe: 'faroe', arrangement: 'side', cameraMove: 'current', fxGrain: 0.35, fxFlash: 0.15, fxDrop: 0.3, animation: 0.8 },
    sheets: all(sheet('wave', 0.5)),
  },
  {
    id: 'dance-pop',
    name: 'Dance Floor',
    genre: 'Pop',
    style: 'Dance-pop',
    tagline: 'A ring of curved screens facing in, flashing on the four-to-the-floor.',
    look: { vibe: 'neon', arrangement: 'ring', cameraMove: 'orbit', fxFlash: 0.65, fxDrop: 0.8, fxSparks: 0.5, fxSplit: 0.25 },
    sheets: all(sheet('curve', 0.5)),
  },
  // ---------------------------------------------------------------------------- rock & metal
  {
    id: 'arena-rock',
    name: 'Arena',
    genre: 'Rock & metal',
    style: 'Arena rock',
    tagline: 'Cascading peaks under the mountain, big flashes on the downbeats.',
    look: { vibe: 'summit', arrangement: 'cascade', cameraMove: 'tour', fxFlash: 0.6, fxDrop: 0.7, fxGrain: 0.2, bloom: 1.3 },
    sheets: all(sheet('saddle', 0.4)),
  },
  {
    id: 'metal',
    name: 'Inferno',
    genre: 'Rock & metal',
    style: 'Metal',
    tagline: 'A ring of fire, jagged relief, glitches and jolts on every breakdown.',
    look: { vibe: 'ember', arrangement: 'ring', cameraMove: 'orbit', orbitSpeed: 0.6, terrainScale: 1.4, fxGlitch: 0.45, fxSplit: 0.5, fxDrop: 1, fxFlash: 0.7, vibration: 0.8 },
    sheets: all(sheet('crate', 1, { displacement: 1.4 })),
  },
  {
    id: 'punk',
    name: 'Xerox',
    genre: 'Rock & metal',
    style: 'Punk and grunge',
    tagline: 'Photocopied tiles, heavy grain and torn scan lines.',
    look: { vibe: 'axon', arrangement: 'tiles', cameraMove: 'tour', fxGrain: 0.7, fxScanlines: 0.4, fxGlitch: 0.3, fxFlash: 0.35, fxDrop: 0.6 },
    sheets: all(sheet('twist', 0.5)),
  },
  {
    id: 'shoegaze',
    name: 'Wall of Sound',
    genre: 'Rock & metal',
    style: 'Shoegaze and post-rock',
    tagline: 'Cascading sheets under the aurora, washed in fog and grain, swelling into every crescendo.',
    look: { vibe: 'aurora', arrangement: 'cascade', cameraMove: 'glide', fog: 0.7, bloom: 1.3, animation: 0.8, fxGrain: 0.3, fxHue: 0.2, fxFlash: 0.2, fxDrop: 0.7, fxSparks: 0.3 },
    sheets: all(sheet('wave', 0.6, { motion: 0.6, glow: 1.15 })),
  },
  // ------------------------------------------------------------------------------------ chill
  {
    id: 'ambient',
    name: 'Drift',
    genre: 'Chill',
    style: 'Ambient',
    tagline: 'Petals of sea and grass, orbiting slowly in the mist.',
    look: { vibe: 'faroe', arrangement: 'petals', cameraMove: 'orbit', orbitSpeed: 0.15, fog: 0.8, animation: 0.5, fxFlash: 0, fxDrop: 0.15, fxSparks: 0.2, vibration: 0 },
    sheets: all(sheet('dome', 0.4, { motion: 0.4 })),
  },
  {
    id: 'chillout',
    name: 'Moss Garden',
    genre: 'Chill',
    style: 'Chillout and downtempo',
    tagline: 'Glowing moss on stairs, gliding past fireflies.',
    look: { vibe: 'moss', arrangement: 'stairs', cameraMove: 'glide', fxSparks: 0.3, fxGrain: 0.2, fxFlash: 0.2, fxDrop: 0.3 },
    sheets: all(sheet('wave', 0.4, { motion: 0.7 })),
  },
  {
    id: 'jazz',
    name: 'Blue Note',
    genre: 'Chill',
    style: 'Jazz',
    tagline: 'A printed relief map, two by two, every solo traced in contour lines.',
    look: { vibe: 'relief', arrangement: 'side', cameraMove: 'zoom', fxGrain: 0.4, fxFlash: 0.15, fxDrop: 0.3 },
    sheets: all(sheet('flat', 1, { contour: 1 })),
  },
  {
    id: 'meditation',
    name: 'Stillwater',
    genre: 'Chill',
    style: 'Meditation and sleep',
    tagline: 'One quiet stack on the watershed, barely moving.',
    look: { vibe: 'watershed', arrangement: 'stack', cameraMove: 'orbit', orbitSpeed: 0.1, animation: 0.4, fxFlash: 0, fxDrop: 0, vibration: 0 },
    sheets: all(sheet('bowl', 0.4, { motion: 0.3 })),
  },
  // -------------------------------------------------------------------------------- cinematic
  {
    id: 'orchestral',
    name: 'Score',
    genre: 'Cinematic',
    style: 'Film score',
    tagline: 'A spiral under the peaks, pulling back to reveal the whole orchestra.',
    look: { vibe: 'summit', arrangement: 'spiral', cameraMove: 'zoom', viewMode: 'full', bloom: 1.3, fog: 0.7, fxFlash: 0.2, fxDrop: 0.6, fxSparks: 0.4 },
    sheets: all(sheet('curve', 0.8)),
  },
  {
    id: 'classical',
    name: 'Sonata',
    genre: 'Cinematic',
    style: 'Classical',
    tagline: 'Marble sheets fanned like pages, the whole piece laid out at once.',
    look: { vibe: 'marble', arrangement: 'fan', cameraMove: 'tour', viewMode: 'full', fxGrain: 0.2, fxFlash: 0.1, fxDrop: 0.2 },
    sheets: all(sheet('curve', 0.8, { contour: 0.8 })),
  },
  {
    id: 'trailer',
    name: 'Trailer',
    genre: 'Cinematic',
    style: 'Dark cinematic',
    tagline: 'A ring of screens in a cave, pulling back as the braams punch the frame.',
    look: { vibe: 'cavern', arrangement: 'ring', cameraMove: 'zoom', fog: 0.8, darkness: 0.8, fxDrop: 1, fxFlash: 0.6, fxSplit: 0.3, fxGrain: 0.25 },
    sheets: all(sheet('curve', 0.6, { glow: 1.2 })),
  },
  {
    id: 'chiptune',
    name: 'Level Up',
    genre: 'Cinematic',
    style: 'Game music and chiptune',
    tagline: 'Blocky neon tiles on an arcade grid, scan lines and a flash on every note.',
    look: { vibe: 'neon', arrangement: 'tiles', cameraMove: 'tour', windowSeconds: 10, gridDensity: 1.5, fxScanlines: 0.45, fxFlash: 0.6, fxSplit: 0.25, fxDrop: 0.7, fxSparks: 0.4 },
    sheets: all(sheet('crate', 0.7, { contour: 0.3 })),
  },
  // -------------------------------------------------------------------------------------- world
  {
    id: 'afrobeats',
    name: 'Lagos Sun',
    genre: 'World',
    style: 'Afrobeats and amapiano',
    tagline: 'Warm petals in the desert, log drums sparking.',
    look: { vibe: 'dune', arrangement: 'petals', cameraMove: 'orbit', orbitSpeed: 0.35, fxSparks: 0.5, fxHue: 0.1, fxFlash: 0.4, fxDrop: 0.6 },
    sheets: all(sheet('dome', 0.6)),
  },
  {
    id: 'reggaeton',
    name: 'Perreo',
    genre: 'World',
    style: 'Reggaeton and Latin',
    tagline: 'A fanned desert stack bouncing on the dembow.',
    look: { vibe: 'dune', arrangement: 'fan', cameraMove: 'tour', fxFlash: 0.55, fxDrop: 0.75, fxSplit: 0.2, vibration: 0.5 },
    sheets: all(sheet('wave', 0.7)),
  },
  {
    id: 'gospel',
    name: 'Choir',
    genre: 'World',
    style: 'Gospel and choir',
    tagline: 'Glowing rings on ice, lifting with every voice.',
    look: { vibe: 'glacier', arrangement: 'halo', cameraMove: 'zoom', fxSparks: 0.6, fxFlash: 0.3, fxDrop: 0.6, bloom: 1.2 },
    sheets: rings(),
  },
];

export const GENRE_PRESETS: GenrePreset[] = DEFS.map((d) => ({ ...d, look: { ...LOOK_BASE, ...d.look } }));

export const presetById = (id: string) => GENRE_PRESETS.find((p) => p.id === id) ?? null;

const LOOK_KEYS = Object.keys(LOOK_BASE) as (keyof Look)[];

/** Whether the scene still looks the way the preset left it (to highlight it until you change something). */
export function presetMatches(p: GenrePreset, settings: Settings, layers: LayerPrefs[]): boolean {
  for (const k of LOOK_KEYS) if (settings[k] !== p.look[k]) return false;
  for (let i = 0; i < Math.min(settings.layerCount, layers.length); i++) {
    const want = p.sheets[i % p.sheets.length];
    const v = layers[i].visual;
    // Halo rings are nested to fit the number of sheets, so only their shape is compared.
    if (v.shape !== want.shape || (want.shape !== 'halo' && v.shapeAmount !== want.shapeAmount)) return false;
  }
  return true;
}
