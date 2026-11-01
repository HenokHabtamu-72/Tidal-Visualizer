import type { CSSProperties } from 'react';
import type { Vibe } from '../visualization/vibes';

/**
 * Interface skins. Every vibe dresses the interface for its own world: a type pairing (display,
 * text and figures faces), neutrals tinted toward the vibe's sky, an accent picked from its scene,
 * and a surface material (glass, paper, marble, map sheet, neon tube, CRT…). applySkin() writes
 * all of it as CSS variables on <html>, plus data-skin / data-tone for the few ornaments CSS draws.
 */

export type SkinId = 'studio' | 'forge' | 'atelier' | 'classical' | 'cartographer' | 'grove' | 'mirage' | 'arctic' | 'arcade' | 'terminal';

interface Face {
  family: string;
  weight: number;
  style?: 'normal' | 'italic';
  /** CSS font-stretch. */
  stretch?: string;
  /** CSS font-variation-settings. */
  settings?: string;
}

export interface Skin {
  id: SkinId;
  name: string;
  /** Titles: panel names, section heads, the wordmark, vibe names. */
  display: Face & { upper?: boolean; track: string; scale: number };
  /** Running interface text. */
  text: Face & { size: number };
  /** Figures: the time readout, values, BPM, layer numbers. */
  mono: Face & { scale: number };
  /** Field labels ("Terrain scale"): small caps for the technical skins. */
  label: { upper: boolean; track: string; size: number };
  radius: { panel: number; card: number; chip: number; btn: number; pill: number };
  /** Panel opacity on light and dark vibes, and the backdrop filter behind it. */
  material: { alpha: [light: number, dark: number]; blur: string; shadow: string };
}

const SANS = 'system-ui, -apple-system, "Segoe UI", sans-serif';
const SERIF = 'Georgia, "Times New Roman", serif';
const MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace';
const f = (name: string, fallback: string) => `"${name}", ${fallback}`;

export const SKINS: Record<SkinId, Skin> = {
  // Night studio: wide geometric titles, crisp text, a wide mono for the counters; dark glass.
  studio: {
    id: 'studio',
    name: 'Studio',
    display: { family: f('Unbounded', SANS), weight: 600, track: '-0.02em', scale: 0.9 },
    text: { family: f('Instrument Sans', SANS), weight: 500, size: 13 },
    mono: { family: f('Martian Mono', MONO), weight: 500, stretch: '87.5%', scale: 0.84 },
    label: { upper: false, track: '0', size: 13 },
    radius: { panel: 20, card: 14, chip: 10, btn: 12, pill: 99 },
    material: { alpha: [0.8, 0.74], blur: 'blur(20px) saturate(150%)', shadow: '0 24px 60px -28px rgba(0, 0, 0, 0.7)' },
  },
  // Foundry: condensed industrial capitals, hard edges, opaque plates.
  forge: {
    id: 'forge',
    name: 'Forge',
    display: { family: f('Big Shoulders Display', SANS), weight: 800, upper: true, track: '0.03em', scale: 1.28 },
    text: { family: f('Archivo', SANS), weight: 500, size: 13 },
    mono: { family: f('Martian Mono', MONO), weight: 600, stretch: '75%', scale: 0.9 },
    label: { upper: true, track: '0.07em', size: 10.5 },
    radius: { panel: 3, card: 2, chip: 2, btn: 2, pill: 3 },
    material: { alpha: [0.97, 0.95], blur: 'none', shadow: '0 18px 40px -24px rgba(0, 0, 0, 0.8)' },
  },
  // Model maker's studio: a quirky grotesque on drafting paper, dimension figures in Plex Mono.
  atelier: {
    id: 'atelier',
    name: 'Atelier',
    display: { family: f('Bricolage Grotesque', SANS), weight: 720, track: '-0.03em', scale: 1.1 },
    text: { family: f('Instrument Sans', SANS), weight: 500, size: 13 },
    mono: { family: f('IBM Plex Mono', MONO), weight: 500, scale: 0.95 },
    label: { upper: false, track: '0', size: 13 },
    radius: { panel: 6, card: 4, chip: 3, btn: 4, pill: 99 },
    material: { alpha: [0.97, 0.94], blur: 'none', shadow: '0 1px 0 rgba(0, 0, 0, 0.06), 0 14px 34px -20px rgba(0, 0, 0, 0.45)' },
  },
  // Inscription: Roman capitals over a geometric sans; marble panels with a double rule.
  classical: {
    id: 'classical',
    name: 'Classical',
    display: { family: f('Cinzel', SERIF), weight: 640, track: '0.06em', scale: 1.02 },
    text: { family: f('Jost', SANS), weight: 450, size: 13.5 },
    mono: { family: f('IBM Plex Mono', MONO), weight: 400, scale: 0.9 },
    label: { upper: false, track: '0.01em', size: 13.5 },
    radius: { panel: 2, card: 2, chip: 2, btn: 2, pill: 2 },
    material: { alpha: [0.95, 0.92], blur: 'blur(6px)', shadow: '0 16px 40px -26px rgba(0, 0, 0, 0.5)' },
  },
  // Survey office: italic hydrography titles, condensed map lettering, coordinates in mono.
  cartographer: {
    id: 'cartographer',
    name: 'Cartographer',
    display: { family: f('Newsreader', SERIF), weight: 600, style: 'italic', track: '-0.01em', scale: 1.18 },
    text: { family: f('Archivo', SANS), weight: 500, size: 13, stretch: '87%' },
    mono: { family: f('IBM Plex Mono', MONO), weight: 400, scale: 0.92 },
    label: { upper: true, track: '0.09em', size: 10.5 },
    radius: { panel: 2, card: 2, chip: 2, btn: 2, pill: 99 },
    material: { alpha: [0.96, 0.92], blur: 'none', shadow: '0 12px 32px -24px rgba(0, 0, 0, 0.45)' },
  },
  // Greenhouse: soft serif titles, a friendly geometric text face, rounded frosted leaves.
  grove: {
    id: 'grove',
    name: 'Grove',
    display: { family: f('Fraunces', SERIF), weight: 640, settings: '"SOFT" 100', track: '-0.015em', scale: 1.12 },
    text: { family: f('Jost', SANS), weight: 460, size: 13.5 },
    mono: { family: f('Jost', SANS), weight: 520, scale: 1 },
    label: { upper: false, track: '0', size: 13.5 },
    radius: { panel: 26, card: 18, chip: 14, btn: 16, pill: 99 },
    material: { alpha: [0.8, 0.72], blur: 'blur(22px) saturate(140%)', shadow: '0 20px 50px -30px rgba(0, 0, 0, 0.45)' },
  },
  // Desert: a wide, sun-bleached display face over a clean sans; warm haze panels.
  mirage: {
    id: 'mirage',
    name: 'Mirage',
    display: { family: f('Syne', SANS), weight: 760, track: '0.01em', scale: 1.04 },
    text: { family: f('Instrument Sans', SANS), weight: 500, size: 13 },
    mono: { family: f('Martian Mono', MONO), weight: 400, stretch: '112.5%', scale: 0.8 },
    label: { upper: false, track: '0', size: 13 },
    radius: { panel: 14, card: 10, chip: 8, btn: 10, pill: 99 },
    material: { alpha: [0.82, 0.76], blur: 'blur(16px) saturate(130%)', shadow: '0 22px 50px -30px rgba(80, 50, 20, 0.45)' },
  },
  // Ice: hairline wide capitals with air between them, frosted glass.
  arctic: {
    id: 'arctic',
    name: 'Arctic',
    display: { family: f('Unbounded', SANS), weight: 300, upper: true, track: '0.14em', scale: 0.8 },
    text: { family: f('Jost', SANS), weight: 420, size: 13.5 },
    mono: { family: f('Martian Mono', MONO), weight: 300, scale: 0.84 },
    label: { upper: true, track: '0.1em', size: 10.5 },
    radius: { panel: 18, card: 12, chip: 10, btn: 12, pill: 99 },
    material: { alpha: [0.6, 0.52], blur: 'blur(28px) saturate(120%) brightness(1.04)', shadow: '0 24px 60px -30px rgba(10, 40, 60, 0.35)' },
  },
  // Arcade: neon-tube titles, an extended grotesque, glowing outlines and scanlines.
  arcade: {
    id: 'arcade',
    name: 'Arcade',
    display: { family: f('Tilt Neon', SANS), weight: 400, track: '0.02em', scale: 1.16 },
    text: { family: f('Archivo', SANS), weight: 520, size: 12.5, stretch: '112%' },
    mono: { family: f('Martian Mono', MONO), weight: 500, stretch: '112.5%', scale: 0.8 },
    label: { upper: true, track: '0.05em', size: 10.5 },
    radius: { panel: 16, card: 10, chip: 8, btn: 99, pill: 99 },
    material: { alpha: [0.82, 0.78], blur: 'blur(14px)', shadow: '0 0 40px -12px var(--accent-glow)' },
  },
  // Terminal: pixel capitals and a monospaced everything, square corners, CRT lines.
  terminal: {
    id: 'terminal',
    name: 'Terminal',
    display: { family: f('Silkscreen', MONO), weight: 400, upper: true, track: '0.02em', scale: 0.92 },
    text: { family: f('IBM Plex Mono', MONO), weight: 400, size: 12 },
    mono: { family: f('IBM Plex Mono', MONO), weight: 500, scale: 1 },
    label: { upper: true, track: '0.04em', size: 11 },
    radius: { panel: 0, card: 0, chip: 0, btn: 0, pill: 0 },
    material: { alpha: [0.95, 0.93], blur: 'none', shadow: 'none' },
  },
};

/** Each vibe's skin and interface accent (picked from the scene, readable on its panels). */
export const VIBE_UI: Record<string, { skin: SkinId; accent: string; accent2?: string }> = {
  cavern: { skin: 'studio', accent: '#4fd0ff' },
  classic: { skin: 'studio', accent: '#ff4300' },
  abyss: { skin: 'studio', accent: '#3fe0c5' },
  aurora: { skin: 'studio', accent: '#4ff0a8' },
  obsidian: { skin: 'forge', accent: '#f55d1e' },
  ember: { skin: 'forge', accent: '#ff5a1f' },
  paper: { skin: 'atelier', accent: '#d9381e' },
  axon: { skin: 'atelier', accent: '#e8452c' },
  marble: { skin: 'classical', accent: '#23807f' },
  bedrock: { skin: 'classical', accent: '#c4511f' },
  survey: { skin: 'cartographer', accent: '#a8361c' },
  relief: { skin: 'cartographer', accent: '#2f78b8' },
  watershed: { skin: 'cartographer', accent: '#1f74c8' },
  meadow: { skin: 'grove', accent: '#4a7f1d' },
  faroe: { skin: 'grove', accent: '#b84a33' },
  moss: { skin: 'grove', accent: '#b6e86a' },
  dune: { skin: 'mirage', accent: '#2a6a88' },
  glacier: { skin: 'arctic', accent: '#0b8fb3' },
  summit: { skin: 'arctic', accent: '#e9eef2' },
  synthwave: { skin: 'arcade', accent: '#f43ec6', accent2: '#ff8a3d' },
  neon: { skin: 'arcade', accent: '#ffd23a', accent2: '#ff5a3c' },
  datawire: { skin: 'terminal', accent: '#e6edff' },
};

export const skinOf = (vibeId: string): Skin => SKINS[VIBE_UI[vibeId]?.skin ?? 'studio'];

// ------------------------------------------------------------------------------------- colour

type Hsl = [h: number, s: number, l: number];

export function hexToHsl(hex: string): Hsl {
  const n = parseInt(hex.replace('#', '').padEnd(6, '0').slice(0, 6), 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}

const pct = (x: number) => `${(Math.min(1, Math.max(0, x)) * 100).toFixed(1)}%`;
const hsl = (h: number, s: number, l: number, a = 1) =>
  a >= 1 ? `hsl(${h.toFixed(0)}, ${pct(s)}, ${pct(l)})` : `hsla(${h.toFixed(0)}, ${pct(s)}, ${pct(l)}, ${+a.toFixed(3)})`;

/** Relative luminance (sRGB), 0 – 1. */
export function luminanceOf(hex: string): number {
  const n = parseInt(hex.replace('#', '').slice(0, 6), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const x = v / 255;
    return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}

export interface SkinTokens {
  skin: Skin;
  light: boolean;
  vars: Record<string, string>;
}

/** Every CSS variable the interface reads, for one vibe. */
export function skinTokens(vibe: Vibe): SkinTokens {
  const ui = VIBE_UI[vibe.id] ?? VIBE_UI.cavern;
  const skin = SKINS[ui.skin];
  const light = vibe.daylight;
  // Neutrals lean toward the vibe's own air: its horizon on dark vibes, its fog on light ones.
  const [h, s0] = hexToHsl(light ? vibe.fog : vibe.sky[1]);
  const s = Math.min(0.3, s0 * (light ? 0.45 : 0.4));
  const alpha = skin.material.alpha[light ? 0 : 1];
  const [ah, as, al] = hexToHsl(ui.accent);
  const accent2 = light ? hsl(ah, as, Math.max(0.12, al - 0.1)) : hsl(ah, Math.min(1, as), Math.min(0.86, al + 0.12));
  // White on the accent where it reads (3:1 or better), else the accent's own dark ink.
  const onAccent = 1.05 / (luminanceOf(ui.accent) + 0.05) >= 3 ? '#ffffff' : hsl(ah, Math.min(0.5, as), 0.07);

  const colours: Record<string, string> = light
    ? {
        '--ground': hsl(h, s, 0.9),
        '--panel': hsl(h, s, 0.975, alpha),
        '--card': hsl(h, s, 0.945),
        '--card-2': hsl(h, s, 0.91),
        '--line': hsl(h, s * 0.6, 0.84),
        '--line-2': hsl(h, s * 0.6, 0.78),
        '--chip': hsl(h, s * 0.8, 0.885),
        '--chip-2': hsl(h, s * 0.8, 0.84),
        '--chip-hover': hsl(h, s * 0.8, 0.8),
        '--wash': hsl(h, s, 0.2, 0.06),
        '--track': hsl(h, s, 0.15, 0.17),
        '--hover': hsl(h, s, 0.15, 0.05),
        '--hairline': hsl(h, s, 0.15, 0.14),
        '--fill': hsl(h, s, 0.15, 0.55),
        '--text': hsl(h, Math.min(0.35, s0), 0.1),
        '--text-2': hsl(h, s * 0.6, 0.13, 0.86),
        '--muted': hsl(h, s * 0.5, 0.36),
        '--muted-2': hsl(h, s * 0.5, 0.4),
        '--dim': hsl(h, s * 0.4, 0.5),
        '--invert': hsl(h, s * 0.6, 0.12),
        '--on-invert': hsl(h, s * 0.3, 0.98),
        '--pill': hsl(h, s * 0.6, 0.14),
        '--on-pill': hsl(h, s * 0.3, 0.98),
        '--tip': hsl(h, s * 0.6, 0.12),
        '--on-tip': hsl(h, s * 0.3, 0.97),
        '--scrim': hsl(h, s, 0.92, 0.72),
      }
    : {
        '--ground': hsl(h, s * 0.8, 0.03),
        '--panel': hsl(h, s, 0.045, alpha),
        '--card': hsl(h, s, 0.075),
        '--card-2': hsl(h, s, 0.105),
        '--line': hsl(h, s * 0.6, 0.165),
        '--line-2': hsl(h, s * 0.6, 0.215),
        '--chip': hsl(h, s * 0.7, 0.165),
        '--chip-2': hsl(h, s * 0.7, 0.225),
        '--chip-hover': hsl(h, s * 0.7, 0.27),
        '--wash': hsl(h, s, 0.93, 0.08),
        '--track': hsl(h, s, 0.97, 0.16),
        '--hover': hsl(h, s, 0.97, 0.06),
        '--hairline': hsl(h, s, 0.97, 0.14),
        '--fill': hsl(h, s * 0.4, 0.97, 0.6),
        '--text': hsl(h, Math.min(0.3, s0), 0.97),
        '--text-2': hsl(h, s * 0.5, 0.94, 0.82),
        '--muted': hsl(h, s * 0.35, 0.64),
        '--muted-2': hsl(h, s * 0.35, 0.58),
        '--dim': hsl(h, s * 0.3, 0.45),
        '--invert': hsl(h, s * 0.4, 0.96),
        '--on-invert': hsl(h, s, 0.06),
        '--pill': hsl(h, s * 0.3, 0.92),
        '--on-pill': hsl(h, s, 0.06),
        '--tip': hsl(h, s, 0.03),
        '--on-tip': hsl(h, s * 0.4, 0.96),
        '--scrim': hsl(h, s, 0.02, 0.72),
      };

  const d = skin.display;
  const vars: Record<string, string> = {
    ...colours,
    '--accent': ui.accent,
    '--accent-2': accent2,
    '--accent-3': ui.accent2 ?? accent2,
    '--on-accent': onAccent,
    '--accent-glow': hsl(ah, as, al, 0.45),
    '--font-display': d.family,
    '--display-weight': String(d.weight),
    '--display-style': d.style ?? 'normal',
    '--display-case': d.upper ? 'uppercase' : 'none',
    '--display-track': d.track,
    '--display-stretch': d.stretch ?? '100%',
    '--display-settings': d.settings ?? 'normal',
    '--display-scale': String(d.scale),
    '--font-text': skin.text.family,
    '--text-weight': String(skin.text.weight),
    '--text-size': `${skin.text.size}px`,
    '--text-stretch': skin.text.stretch ?? '100%',
    '--font-mono': skin.mono.family,
    '--mono-weight': String(skin.mono.weight),
    '--mono-stretch': skin.mono.stretch ?? '100%',
    '--mono-scale': String(skin.mono.scale),
    '--label-case': skin.label.upper ? 'uppercase' : 'none',
    '--label-track': skin.label.track,
    '--label-size': `${skin.label.size}px`,
    '--r-panel': `${skin.radius.panel}px`,
    '--r-card': `${skin.radius.card}px`,
    '--r-chip': `${skin.radius.chip}px`,
    '--r-btn': `${skin.radius.btn}px`,
    '--r-pill': `${skin.radius.pill}px`,
    '--panel-blur': skin.material.blur,
    '--panel-shadow': skin.material.shadow,
  };
  return { skin, light, vars };
}

let applied = '';

/** Dresses the interface for a vibe. Cheap to call again with the same vibe. */
export function applySkin(vibe: Vibe): SkinTokens {
  const tokens = skinTokens(vibe);
  if (typeof document === 'undefined' || applied === vibe.id) return tokens;
  applied = vibe.id;
  const root = document.documentElement;
  root.dataset.skin = tokens.skin.id;
  root.dataset.tone = tokens.light ? 'light' : 'dark';
  for (const [k, v] of Object.entries(tokens.vars)) root.style.setProperty(k, v);
  return tokens;
}

/** The skin's title style, for previews (a vibe tile names itself in its own skin). */
export function displayStyle(skin: Skin, sizePx: number): CSSProperties {
  const d = skin.display;
  return {
    fontFamily: d.family,
    fontWeight: d.weight,
    fontStyle: d.style ?? 'normal',
    fontStretch: d.stretch,
    fontVariationSettings: d.settings,
    textTransform: d.upper ? 'uppercase' : 'none',
    letterSpacing: d.track,
    fontSize: `${(sizePx * d.scale).toFixed(1)}px`,
  };
}

/** Canvas fonts for the "01 - Name" labels drawn into the scene. */
export function labelFonts(skin: Skin, px: number) {
  const d = skin.display;
  const t = skin.text;
  const size = Math.round(px * Math.min(1.15, Math.max(0.85, d.scale)));
  return {
    num: `${d.style === 'italic' ? 'italic ' : ''}${Math.max(500, d.weight)} ${size}px ${d.family}`,
    name: `${Math.max(500, t.weight + 100)} ${px}px ${t.family}`,
    upper: !!d.upper,
  };
}
