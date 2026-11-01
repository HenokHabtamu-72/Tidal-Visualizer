/**
 * The objects round the sheets, chosen per vibe. Earth-like vibes get a fitting set of the baked
 * BlendSwap terrain models; every vibe gets signature pieces of its own, built in code (see
 * components/scene/objectGeometry). Positions are designed round the reference stack (and pushed out
 * for bigger layouts); hide / move edits are kept per vibe and object.
 */
import type { Vec3 } from './arrangements';

/** float: bobs and turns on the beat · ground: stands, heaves with the bass · sky: far off, drifting. */
export type ObjectKind = 'float' | 'ground' | 'sky';

export type Build =
  | 'jellyfish'
  | 'planet'
  | 'monolith'
  | 'shards'
  | 'crane'
  | 'range'
  | 'tower'
  | 'cloud'
  | 'compass'
  | 'mushrooms'
  | 'lighthouse'
  | 'manta'
  | 'pyramids'
  | 'polyhedron'
  | 'pin'
  | 'iceberg'
  | 'stones'
  | 'columns'
  | 'globe'
  | 'lava'
  | 'aurora'
  | 'sun';

export interface SceneObject {
  id: string;
  name: string;
  /** A baked BlendSwap model (src/assets/models), or a build. */
  model?: string;
  build?: Build;
  /** Which form of the build (which polyhedron, how many floors…). */
  variant?: number;
  pos: Vec3;
  /** Footprint width in world units. */
  size: number;
  /** Heading, radians. */
  rot: number;
  kind: ObjectKind;
  /** Beat-turn direction (0: none) and beats per step. */
  spin: number;
  beats: number;
  seed: number;
  /** Body colour of a build (its accents keep their own), e.g. black glass for Obsidian. */
  color?: string;
  /** Glow strength in glowing vibes (default: by kind; backdrops glow less). */
  level?: number;
}

/** Your changes to one object: hidden, moved (world units), turned (degrees), resized (×). */
export interface ObjectEdit {
  hidden?: boolean;
  x?: number;
  y?: number;
  z?: number;
  turn?: number;
  size?: number;
}

export const editKey = (vibe: string, object: string) => `${vibe}/${object}`;

type Spot = Pick<SceneObject, 'pos' | 'size' | 'rot' | 'kind' | 'spin' | 'beats' | 'seed'>;
const float = (pos: Vec3, size: number, spin = 0, beats = 2, rot = 0.4, seed = pos[0] + pos[2]): Spot => ({ pos, size, rot, kind: 'float', spin, beats, seed });
const ground = (pos: Vec3, size: number, rot = 0): Spot => ({ pos, size, rot, kind: 'ground', spin: 0, beats: 1, seed: pos[0] });
const sky = (pos: Vec3, size: number, rot = 0): Spot => ({ pos, size, rot, kind: 'sky', spin: 0, beats: 1, seed: pos[2] });

// Spots round the stack, chosen with the default view's projection so whole objects sit in the free
// parts of the frame, and kept clear of every camera move (see sceneObjects.test): high left, high
// right above the far edge of the top sheet, low left, and low right past the layer labels.
const A: Vec3 = [-24.5, 4.3, -10];
const B: Vec3 = [-3.5, 4.4, -26.5];
const C: Vec3 = [-18.5, 3.2, -1];
const D: Vec3 = [4, 3.4, -19];
const up = ([x, y, z]: Vec3, dy: number): Vec3 => [x, y + dy, z];
/** Facing the default camera. */
const FACING = 0.69;

const MODELS = {
  'tree-island': { name: 'Tree island', model: 'floating-tree-island', ...float(A, 4, 1, 1, 0.3, 1) },
  'flying-island': { name: 'Flying island', model: 'flying-island', ...float(B, 3.8, -1, 1, 1.2, 2) },
  gorge: { name: 'Gorge valley', model: 'gorge-valley', ...float(C, 4.6, 1, 2, 0.7, 3) },
  crater: { name: 'Meteor crater', model: 'meteor-crater', ...float(D, 4.4, -1, 2, 2.2, 4) },
  canyon: { name: 'Desert canyon', model: 'desert-canyon', ...float(C, 4.6, 1, 2, 0.4, 5) },
  butte: { name: 'Butte', model: 'left-mitten', ...ground([-36, 0, -8], 17, 0.6) },
  'butte-far': { name: 'Far butte', model: 'left-mitten', ...ground([3, 0, -36], 12, 2.4) },
  'gorge-backdrop': { name: 'Gorge backdrop', model: 'gorge-valley', ...ground([-26, -0.5, -50], 46) },
  'canyon-floor': { name: 'Canyon floor', model: 'desert-canyon', ...ground([-22, 0, 12], 22, 1.4) },
  'crater-floor': { name: 'Crater floor', model: 'meteor-crater', ...ground([17, -0.2, -20], 24, 0.8) },
  'tiny-planet': { ...sky([-46, 8, -19], 9), name: 'Tiny planet', model: 'tiny-planet', spin: 1, beats: 4 },
} satisfies Record<string, Omit<SceneObject, 'id'>>;

type ModelId = keyof typeof MODELS;

/** Which BlendSwap models each earth-like vibe shows. */
const EARTH: Record<string, ModelId[]> = {
  meadow: ['tree-island', 'flying-island', 'gorge'],
  survey: ['gorge', 'crater', 'butte', 'butte-far'],
  moss: ['tree-island', 'flying-island', 'gorge-backdrop'],
  faroe: ['tree-island', 'flying-island', 'gorge'],
  dune: ['canyon', 'crater', 'butte', 'canyon-floor', 'crater-floor'],
  relief: ['gorge', 'crater', 'crater-floor', 'gorge-backdrop'],
  bedrock: ['gorge', 'crater', 'butte', 'butte-far', 'crater-floor'],
  marble: ['gorge', 'crater', 'flying-island'],
  watershed: ['tree-island', 'flying-island', 'tiny-planet'],
};

const make = (id: string, name: string, build: Build, spot: Spot, variant?: number, color?: string): SceneObject => ({ id, name, build, variant, color, ...spot });

/** Each vibe's own pieces. */
const SIGNATURE: Record<string, SceneObject[]> = {
  cavern: [
    make('jelly', 'Jellyfish', 'jellyfish', float(A, 3)),
    make('jelly-2', 'Big jellyfish', 'jellyfish', float(B, 3.4, 0, 2, 0.4, 7)),
    make('jelly-3', 'Small jellyfish', 'jellyfish', float(D, 2.2, 0, 2, 0.4, 13)),
  ],
  classic: [make('planet', 'Ringed planet', 'planet', { ...sky([-45, 5, -22], 10, 0.4), spin: 1, beats: 4 })],
  obsidian: [
    make('monolith', 'Monolith', 'monolith', float(up(C, -1.2), 2.2, 0, 2, 0.9), undefined, '#161616'),
    make('shards', 'Obsidian shards', 'shards', float(D, 3.6, 1), undefined, '#161616'),
    make('shards-2', 'Small shards', 'shards', float(B, 3, -1, 2, 0.4, 9), undefined, '#161616'),
  ],
  paper: [
    make('crane', 'Paper crane', 'crane', float(up(A, 1), 4.6, 1, 2, 0.6)),
    make('crane-2', 'Far crane', 'crane', float(up(B, 1), 4, -1, 2, 2.1)),
    make('crane-3', 'Small crane', 'crane', float(up(D, 1.5), 3.2, 1, 2, -0.8)),
  ],
  summit: [{ ...make('range', 'Mountain range', 'range', ground([-34, -7, -52], 110, FACING)), level: 0.6 }],
  axon: [
    make('tower', 'Exploded tower', 'tower', float(A, 3.2, 1), 3),
    make('tower-2', 'Exploded block', 'tower', float(D, 2.6, -1), 2),
  ],
  meadow: [
    make('cloud', 'Cloud', 'cloud', float(up(D, 1.5), 3.6, 0, 2, 0.2)),
    make('cloud-2', 'Far cloud', 'cloud', float([-38.6, 6, -11.8], 6, 0, 2, 1.1)),
  ],
  survey: [make('compass', 'Compass rose', 'compass', float(up(A, 0.5), 4, 1, 4, 0.5))],
  moss: [make('mushrooms', 'Glowing mushrooms', 'mushrooms', ground([-16, 0, 2], 5.5, 0.3))],
  faroe: [make('lighthouse', 'Lighthouse', 'lighthouse', float(up(D, -1.5), 4, 0, 2, 0.6))],
  abyss: [
    // Side-on to the default camera, banked so their backs face it.
    make('manta', 'Manta ray', 'manta', float(up(A, 1), 5, 0, 2, -0.6)),
    make('manta-2', 'Small manta', 'manta', float(up(D, 1.5), 3.4, 0, 2, -1.3, 11)),
  ],
  neon: [make('pyramids', 'Neon pyramids', 'pyramids', ground([-30, 0, -52], 26, FACING))],
  datawire: [
    make('icosa', 'Icosahedron', 'polyhedron', float(A, 3.4, 1, 1), 0),
    make('octa', 'Octahedron', 'polyhedron', float(B, 3, -1, 1), 1),
    make('dodeca', 'Dodecahedron', 'polyhedron', float(up(C, 0.5), 2.8, 1, 2), 2),
    make('tetra', 'Tetrahedron', 'polyhedron', float(up(D, 0.5), 2.8, -1, 2), 3),
  ],
  dune: [make('pyramids', 'Floating pyramids', 'pyramids', float(B, 5, 1, 4, FACING))],
  relief: [
    make('pin', 'Map pin', 'pin', float(up(C, 2.6), 0.9)),
    make('pin-2', 'Map pin 2', 'pin', float(up(D, 2.4), 0.8, 0, 2, 0, 5)),
  ],
  glacier: [
    make('iceberg', 'Iceberg', 'iceberg', float(A, 4, 1)),
    make('iceberg-2', 'Big iceberg', 'iceberg', float(up(C, -0.5), 4.4, -1, 2, 1.7)),
    make('iceberg-3', 'Small iceberg', 'iceberg', float(D, 3.2, 1, 2, 2.6)),
  ],
  bedrock: [make('stones', 'Standing stones', 'stones', float(A, 6, 0, 2, 0.4))],
  marble: [make('columns', 'Marble ruin', 'columns', float(A, 4.8, 1, 4, 0.7))],
  watershed: [make('globe', 'Globe', 'globe', float(C, 3.4, 0, 2, -0.5))],
  ember: [
    make('lava', 'Molten rocks', 'lava', float(A, 3.6, 1)),
    make('lava-2', 'Far molten rocks', 'lava', float(B, 3.2, -1, 2, 0.4, 3)),
    make('lava-3', 'Molten boulder', 'lava', float(D, 3.4, 1, 2, 0.4, 6)),
  ],
  aurora: [make('aurora', 'Aurora', 'aurora', sky([-6, 4, -72], 150))],
  synthwave: [make('sun', 'Retro sun', 'sun', sky([-82, 6, -122], 60))],
};

/** Everything that stands round the sheets in a vibe: its BlendSwap models, then its own pieces. */
export function objectsFor(vibe: string): SceneObject[] {
  return [...(EARTH[vibe] ?? []).map((id): SceneObject => ({ id, ...MODELS[id] })), ...(SIGNATURE[vibe] ?? [])];
}
