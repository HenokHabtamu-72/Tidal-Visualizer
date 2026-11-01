/**
 * Scenery vibes. Each one restyles the whole world: sky, fog, set pieces, floor, lighting, how the
 * sheets are drawn and the four layer colours. Cavern is the default; the others are drawn from the
 * reference boards (dark, mountain, ocean, retro, sand, snow, stone, world) plus a few extras.
 */

/** Set pieces around the stack. `grid` draws floor lines in the rock colour. */
export type VibeSet = 'cave' | 'spires' | 'ridge' | 'grid' | 'none';

/** glow: additive light lines · solid: opaque relief with drawn lines · ink: lines on translucent paper */
export type SheetStyle = 'glow' | 'solid' | 'ink';

/** Specks in the air: a star dome, or something drifting round the sheets (see Atmosphere). */
export type Sprinkle = 'stars' | 'plankton' | 'embers' | 'fireflies' | 'bubbles' | 'snow' | 'sand';

export interface Vibe {
  id: string;
  name: string;
  /** The reference image it is drawn from. */
  ref: string;
  /** Paper / daylight look: neutral tone mapping, brighter lights, no additive dust or glow pools. */
  daylight: boolean;
  /** Zenith, horizon and sun glow. */
  sky: [string, string, string];
  fog: string;
  /** Fog density multiplier. */
  haze: number;
  set: VibeSet;
  /** Rock, cave walls, or the floor grid lines. */
  rock: string;
  /** Floor colour; null floats the stack over the backdrop. */
  ground: string | null;
  /** Wet, reflective floor (on High quality). */
  mirror: boolean;
  shafts: string | null;
  particles: string | null;
  sprinkles: Sprinkle[];
  style: SheetStyle;
  /** Default colours of layers 01–04 (05–08 are derived, see paletteColor). */
  palette: [string, string, string, string];
  /** solid: line colour · ink: paper (fill) colour. */
  ink: string;
  /** solid / ink: playhead, note traces and ripples. */
  accent: string;
  /** Sheet fill opacity (a multiplier for glow sheets). */
  fill: number;
  /** Grid and contour line weights. */
  lines: [number, number];
  /** Side walls under solid sheets: colour and strata lines. */
  sides: [string, string] | null;
  /** Corner marks on every sheet. */
  brackets: boolean;
  bloom: number;
  vignette: number;
  /** Label text colour. */
  text: string;
  /** Key light colour. */
  light: string;
}

type Look = Omit<Vibe, 'id' | 'name' | 'ref' | 'palette'>;

const NIGHT: Look = {
  daylight: false,
  sky: ['#02060c', '#0b2233', '#1d5f86'],
  fog: '#06141f',
  haze: 1,
  set: 'none',
  rock: '#0e1c27',
  ground: null,
  mirror: false,
  shafts: null,
  particles: null,
  sprinkles: ['stars'],
  style: 'glow',
  ink: '#ffffff',
  accent: '#ffffff',
  fill: 1,
  lines: [1, 1],
  sides: null,
  brackets: false,
  bloom: 1,
  vignette: 0.78,
  text: '#d4e9f5',
  light: '#6fb8e8',
};

const PAPER: Look = {
  daylight: true,
  sky: ['#f4f3ef', '#ecebe6', '#ffffff'],
  fog: '#ecebe6',
  haze: 0.6,
  set: 'none',
  rock: '#b9b4aa',
  ground: null,
  mirror: false,
  shafts: null,
  particles: null,
  sprinkles: [],
  style: 'solid',
  ink: '#ffffff',
  accent: '#ff4300',
  fill: 0.94,
  lines: [0, 1],
  sides: null,
  brackets: false,
  bloom: 0,
  vignette: 0.28,
  text: '#1f1f1f',
  light: '#ffffff',
};

export const VIBES: Vibe[] = [
  {
    ...NIGHT,
    id: 'cavern',
    name: 'Cavern',
    ref: 'ocean 2',
    sprinkles: ['plankton'],
    sky: ['#02060c', '#0a1f2e', '#1a5a80'],
    fog: '#0a2232',
    set: 'cave',
    rock: '#2c4152',
    ground: '#0a1420',
    mirror: true,
    particles: '#9fd8ff',
    palette: ['#d6f3ff', '#8fdcff', '#5fc2f5', '#3a95e0'],
    brackets: true,
    bloom: 1.1,
    light: '#79c2ee',
  },
  {
    ...NIGHT,
    id: 'classic',
    name: 'Classic',
    ref: 'TIDAL 1.0',
    sky: ['#01020a', '#091f32', '#196681'],
    fog: '#030a14',
    set: 'spires',
    rock: '#08111c',
    ground: '#0a1420',
    mirror: true,
    shafts: '#3fb7d6',
    particles: '#9fe9ff',
    palette: ['#56e2fb', '#56c9fb', '#56eefb', '#56b1fb'],
    light: '#5fd2f0',
  },
  {
    ...NIGHT,
    id: 'obsidian',
    name: 'Obsidian',
    ref: 'dark 1',
    sky: ['#121212', '#171717', '#2a2a2a'],
    fog: '#161616',
    haze: 0.5,
    style: 'solid',
    palette: ['#1d1d1d', '#181818', '#212121', '#151515'],
    ink: '#f0f0f0',
    accent: '#ff6a2b',
    fill: 0.97,
    lines: [0, 1.6],
    sides: ['#0e0e0e', '#d8d8d8'],
    bloom: 0.35,
    vignette: 0.6,
    text: '#eeeeee',
    light: '#ffffff',
  },
  {
    ...PAPER,
    id: 'paper',
    name: 'Paper Model',
    ref: 'dark 2',
    sky: ['#e9e8e4', '#dcdad5', '#f7f6f2'],
    fog: '#dddbd6',
    ground: '#cfcbc3',
    palette: ['#f2f1ed', '#ebe9e4', '#f6f5f1', '#e4e2dc'],
    ink: '#202020',
    accent: '#d9381e',
    lines: [0, 1.8],
    sides: ['#e7e5df', '#9b9890'],
    vignette: 0.4,
    text: '#1c1c1c',
  },
  {
    ...NIGHT,
    id: 'summit',
    name: 'Summit',
    ref: 'dark 3',
    sky: ['#000000', '#030303', '#141414'],
    fog: '#000000',
    haze: 0.7,
    palette: ['#ffffff', '#ececec', '#d6d6d6', '#f6f6f6'],
    fill: 0.6,
    lines: [0.55, 1.8],
    bloom: 0.55,
    vignette: 0.6,
    text: '#f2f2f2',
    light: '#ffffff',
  },
  {
    ...PAPER,
    id: 'axon',
    name: 'Exploded Axon',
    ref: 'dark 4',
    sky: ['#ffffff', '#f7f7f7', '#ffffff'],
    fog: '#ffffff',
    style: 'ink',
    palette: ['#1a1a1a', '#2b2b2b', '#3d3d3d', '#111111'],
    ink: '#ffffff',
    accent: '#e8452c',
    fill: 0.55,
    lines: [1.1, 0.6],
    brackets: true,
    vignette: 0.15,
    text: '#111111',
  },
  {
    ...PAPER,
    id: 'meadow',
    name: 'Meadow',
    ref: 'mountain 1',
    sky: ['#f0efeb', '#e7e6e1', '#ffffff'],
    fog: '#ebeae5',
    palette: ['#6b8a2f', '#5e7d29', '#78963a', '#55722a'],
    ink: '#f7f7f0',
    accent: '#ffd23f',
    lines: [0, 1.7],
    sides: ['#5c3f27', '#3e2a1a'],
    brackets: true,
    text: '#2a2a2a',
    light: '#fffbef',
  },
  {
    ...PAPER,
    id: 'survey',
    name: 'Survey Plate',
    ref: 'mountain 2',
    sky: ['#ece4ca', '#e5dcc0', '#f4eed8'],
    fog: '#e8dfc4',
    style: 'ink',
    palette: ['#3b3428', '#4a4134', '#2e281f', '#594e3d'],
    ink: '#ebe3c8',
    accent: '#a8361c',
    fill: 0.6,
    lines: [0.35, 1.1],
    brackets: true,
    vignette: 0.35,
    text: '#3b3428',
  },
  {
    ...NIGHT,
    id: 'moss',
    name: 'Moss',
    ref: 'mountain 3',
    sprinkles: ['stars', 'fireflies'],
    sky: ['#040803', '#13230b', '#4d7f22'],
    fog: '#0c1707',
    set: 'ridge',
    rock: '#0e1c09',
    ground: '#0a1306',
    shafts: '#c4ec8c',
    particles: '#e2ffb0',
    palette: ['#c9f27a', '#9bd84f', '#b4e563', '#7fbf3c'],
    fill: 1.6,
    lines: [1.3, 0.6],
    bloom: 0.85,
    text: '#e8f6d2',
    light: '#dcf5a8',
  },
  {
    ...PAPER,
    id: 'faroe',
    name: 'Faroe',
    ref: 'mountain 4',
    palette: ['#7f8c59', '#8b9176', '#6c7a4b', '#5b7386'],
    ink: '#efeee8',
    accent: '#c8553d',
    lines: [0, 0.55],
    sides: ['#45413b', '#2c2a26'],
    text: '#2b2b2b',
  },
  {
    ...NIGHT,
    id: 'abyss',
    name: 'Abyss',
    ref: 'ocean 1',
    sprinkles: ['bubbles'],
    sky: ['#0a2038', '#0e2946', '#1f4c78'],
    fog: '#0d2742',
    haze: 0.8,
    palette: ['#eef5ff', '#cfe1f5', '#b3cdea', '#deebf8'],
    fill: 0.8,
    lines: [0.45, 1.7],
    bloom: 0.45,
    vignette: 0.55,
    text: '#e6f0fb',
    light: '#a9c8ea',
  },
  {
    ...NIGHT,
    id: 'neon',
    name: 'Neon Contour',
    ref: 'retro 1',
    sky: ['#120a0c', '#1f1216', '#4a1714'],
    fog: '#1a0f12',
    set: 'grid',
    rock: '#21d19f',
    ground: '#170d10',
    palette: ['#ffd23a', '#ff9a1f', '#ff5a1a', '#ff2d2d'],
    lines: [0.5, 1.6],
    brackets: true,
    bloom: 1.25,
    text: '#ffdcbc',
    light: '#ff7a3a',
  },
  {
    ...NIGHT,
    id: 'datawire',
    name: 'Data Wire',
    ref: 'retro 2',
    sky: ['#000000', '#000000', '#0b0b14'],
    fog: '#000000',
    set: 'grid',
    rock: '#e8c22a',
    ground: '#000000',
    particles: '#ffd23a',
    palette: ['#ffffff', '#5b8cff', '#ff5fa2', '#ffd23a'],
    lines: [1.25, 0.4],
    brackets: true,
    bloom: 0.9,
    text: '#ffffff',
    light: '#ffffff',
  },
  {
    ...PAPER,
    id: 'dune',
    name: 'Dune',
    ref: 'sand 1',
    sprinkles: ['sand'],
    sky: ['#f3e9d8', '#eadbbf', '#fff6e4'],
    fog: '#ecdfc6',
    set: 'ridge',
    rock: '#d1ab7b',
    ground: '#dcc29a',
    palette: ['#ead9bb', '#ddb984', '#cfa36a', '#e4c9a0'],
    ink: '#7a5634',
    accent: '#2f6f8f',
    lines: [0, 1.7],
    sides: ['#c19560', '#9c7444'],
    text: '#5a4026',
    light: '#fff0d4',
  },
  {
    ...PAPER,
    id: 'relief',
    name: 'Relief Map',
    ref: 'sand 2',
    sky: ['#ebe3d2', '#dccfb6', '#fff4df'],
    fog: '#ddd2bd',
    set: 'ridge',
    rock: '#9a7550',
    ground: '#b9cfdc',
    palette: ['#b98b5a', '#a37a4e', '#8e7d52', '#c7a57a'],
    ink: '#efd9b0',
    accent: '#3f8fd0',
    lines: [0, 0.45],
    sides: ['#6b4f33', '#4e3823'],
    text: '#3a2a1a',
    light: '#fff2da',
  },
  {
    ...PAPER,
    id: 'glacier',
    name: 'Glacier',
    ref: 'snow 1',
    sprinkles: ['snow'],
    sky: ['#ffffff', '#f2f5f6', '#ffffff'],
    fog: '#f1f4f5',
    palette: ['#e9eff3', '#c8d5dd', '#aebfca', '#f5f8fa'],
    ink: '#26343d',
    accent: '#16a7c9',
    lines: [0.25, 0.85],
    sides: ['#8494a0', '#5d6d79'],
    brackets: true,
    text: '#22303a',
  },
  {
    ...PAPER,
    id: 'bedrock',
    name: 'Bedrock',
    ref: 'stone 1',
    sky: ['#7d8c99', '#a6b0b8', '#e2cfb2'],
    fog: '#97a3ad',
    haze: 1,
    set: 'spires',
    rock: '#66737e',
    ground: '#56636e',
    palette: ['#8d9aa6', '#73879a', '#a99e8f', '#61768a'],
    ink: '#e0d6c8',
    accent: '#ff7a3d',
    lines: [0, 1.1],
    sides: ['#4a5560', '#353e47'],
    vignette: 0.4,
    text: '#1b252e',
    light: '#ffe6c8',
  },
  {
    ...PAPER,
    id: 'marble',
    name: 'Marble Topo',
    ref: 'stone 2',
    sky: ['#f3efe7', '#ebe6dc', '#ffffff'],
    fog: '#efebe3',
    palette: ['#e8e0cf', '#9dc4c5', '#b6a592', '#d9d1c0'],
    ink: '#4a4842',
    accent: '#2a8f8f',
    lines: [0, 1.9],
    sides: ['#a89c8a', '#7f7464'],
    text: '#3a3833',
  },
  {
    ...PAPER,
    id: 'watershed',
    name: 'Watershed',
    ref: 'world 1',
    sky: ['#ffffff', '#f6f7f8', '#ffffff'],
    fog: '#ffffff',
    palette: ['#1f7fd8', '#a9afb3', '#3f7d3c', '#b8d7f2'],
    ink: '#ffffff',
    accent: '#e8452c',
    fill: 0.86,
    lines: [0.2, 0.7],
    brackets: true,
    vignette: 0.12,
    text: '#1c1c1c',
  },
  {
    ...NIGHT,
    id: 'ember',
    name: 'Ember',
    ref: 'ThreeTools orange',
    sprinkles: ['embers'],
    sky: ['#000000', '#120703', '#3d1504'],
    fog: '#0b0402',
    set: 'cave',
    rock: '#1c0f08',
    ground: '#0d0705',
    mirror: true,
    particles: '#ffb070',
    palette: ['#ff7a2e', '#ff4300', '#ff9a4d', '#ff2a00'],
    brackets: true,
    bloom: 1.2,
    text: '#ffdcc8',
    light: '#ff8a4a',
  },
  {
    ...NIGHT,
    id: 'aurora',
    name: 'Aurora',
    ref: 'night sky',
    sky: ['#02040a', '#08162a', '#38c48f'],
    fog: '#050c16',
    set: 'ridge',
    rock: '#060a10',
    ground: '#05090f',
    mirror: true,
    shafts: '#4fe0b0',
    particles: '#e0fff4',
    palette: ['#8affc0', '#4fe3cf', '#9d82ff', '#d084ff'],
    bloom: 1.1,
    text: '#dbfff1',
    light: '#7ae6c0',
  },
  {
    ...NIGHT,
    id: 'synthwave',
    name: 'Synthwave',
    ref: 'retro sunset',
    sky: ['#0c0220', '#35093f', '#ff6a3d'],
    fog: '#1a0630',
    set: 'grid',
    rock: '#ff3fb4',
    ground: '#12051f',
    mirror: true,
    palette: ['#ff62d4', '#c45cff', '#5fd8ff', '#ffa25f'],
    brackets: true,
    bloom: 1.25,
    text: '#ffe2f7',
    light: '#ff7ad9',
  },
];

export const DEFAULT_VIBE = VIBES[0].id;

export const vibeById = (id: string): Vibe => VIBES.find((v) => v.id === id) ?? VIBES[0];

const hex2 = (n: number) => Math.round(Math.min(255, Math.max(0, n))).toString(16).padStart(2, '0');

const companions = new Map<string, string[]>();

/**
 * Colour for layer i (0–7). Layers 01–04 take the vibe's palette; 05–08 take a companion blended
 * from two neighbouring palette colours and pushed lighter or darker — nudged further if it would
 * repeat an earlier colour, so all eight always differ.
 */
export function paletteColor(vibe: Vibe, i: number): string {
  if (i < 4) return vibe.palette[i];
  let list = companions.get(vibe.id);
  if (!list) {
    const taken = new Set<string>(vibe.palette);
    list = [];
    for (let j = 0; j < 4; j++) {
      const a = parseInt(vibe.palette[j].slice(1), 16);
      const b = parseInt(vibe.palette[(j + 1) % 4].slice(1), 16);
      const mid = [16, 8, 0].map((sh) => (((a >> sh) & 255) + ((b >> sh) & 255)) / 2);
      const light = (0.2126 * mid[0] + 0.7152 * mid[1] + 0.0722 * mid[2]) / 255 > 0.55;
      let hex = '';
      for (let step = 0; step < 40 && (!hex || taken.has(hex)); step++) {
        const k = light ? 0.8 - 0.05 * step : 1.25 + 0.05 * step;
        hex = `#${mid.map((c) => hex2(k > 1 ? c + (255 - c) * (k - 1) : c * k)).join('')}`;
      }
      taken.add(hex);
      list.push(hex);
    }
    companions.set(vibe.id, list);
  }
  return list[i - 4];
}

/** WCAG relative luminance of a #rrggbb colour (0 black … 1 white). */
export function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(((n >> 16) & 255) / 255) + 0.7152 * lin(((n >> 8) & 255) / 255) + 0.0722 * lin((n & 255) / 255);
}

/** Black or white, whichever reads better on `hex`. */
export const inkOn = (hex: string) => (luminance(hex) > 0.4 ? '#000000' : '#ffffff');

/** `preferred` unless it nearly vanishes against `background`, then `fallback`. */
export function readable(preferred: string, background: string, fallback: string) {
  const [a, b] = [luminance(preferred), luminance(background)].sort((x, y) => x - y);
  return (b + 0.05) / (a + 0.05) < 2.2 ? fallback : preferred;
}

/** Normalises user input (`#abc`, `abc`, `#aabbcc`) to lowercase #rrggbb, or null if invalid. */
export function parseHex(input: string): string | null {
  const s = input.trim().replace(/^#/, '').toLowerCase();
  if (/^[0-9a-f]{6}$/.test(s)) return `#${s}`;
  if (/^[0-9a-f]{3}$/.test(s)) return `#${[...s].map((c) => c + c).join('')}`;
  return null;
}
