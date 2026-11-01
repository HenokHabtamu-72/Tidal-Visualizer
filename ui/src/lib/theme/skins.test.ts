import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { VIBES } from '../visualization/vibes';
import { SKINS, VIBE_UI, hexToHsl, labelFonts, skinTokens } from './skins';

const fontsCss = readFileSync(new URL('../../fonts.css', import.meta.url), 'utf8');
const declared = new Set([...fontsCss.matchAll(/font-family:\s*'([^']+)'/g)].map((m) => m[1]));
const firstFamily = (stack: string) => stack.split(',')[0].trim().replace(/^"|"$/g, '');

/** "hsl(h, s%, l%)" / "hsla(h, s%, l%, a)" / "#rrggbb" → [r, g, b] in 0–1 (alpha ignored). */
function rgb(css: string): [number, number, number] {
  if (css.startsWith('#')) {
    const n = parseInt(css.slice(1, 7), 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  }
  const [h, s, l] = css.match(/[\d.]+/g)!.map(Number);
  const S = s / 100;
  const L = l / 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = S * Math.min(L, 1 - L);
  const f = (n: number) => L - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return [f(0), f(8), f(4)];
}
const lum = (c: [number, number, number]) => {
  const [r, g, b] = c.map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [x, y] = [lum(rgb(a)), lum(rgb(b))].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

describe('interface skins', () => {
  it('dresses every vibe', () => {
    for (const v of VIBES) expect(VIBE_UI[v.id], v.id).toBeDefined();
    expect(Object.keys(VIBE_UI).sort()).toEqual(VIBES.map((v) => v.id).sort());
  });

  it('embeds every face a skin names', () => {
    for (const skin of Object.values(SKINS)) {
      for (const face of [skin.display, skin.text, skin.mono]) expect(declared, `${skin.id}: ${face.family}`).toContain(firstFamily(face.family));
    }
  });

  it('keeps text and the accent readable on every vibe', () => {
    for (const v of VIBES) {
      const { vars, light } = skinTokens(v);
      // Panels are translucent over the scene; judge them on their own opaque colour.
      expect(contrast(vars['--text'], vars['--panel']), `${v.id} text`).toBeGreaterThan(light ? 10 : 12);
      expect(contrast(vars['--muted'], vars['--panel']), `${v.id} muted`).toBeGreaterThan(3.5);
      expect(contrast(vars['--accent'], vars['--on-accent']), `${v.id} on accent`).toBeGreaterThan(3);
      expect(contrast(vars['--invert'], vars['--on-invert']), `${v.id} invert`).toBeGreaterThan(10);
      expect(contrast(vars['--tip'], vars['--on-tip']), `${v.id} tooltip`).toBeGreaterThan(10);
    }
  });

  it('matches the tone of the vibe', () => {
    for (const v of VIBES) {
      const { vars, light } = skinTokens(v);
      expect(light).toBe(v.daylight);
      const panelL = lum(rgb(vars['--panel']));
      expect(light ? panelL > 0.6 : panelL < 0.05, v.id).toBe(true);
    }
  });

  it('draws scene labels in the skin faces', () => {
    const f = labelFonts(SKINS.cartographer, 48);
    expect(f.num).toMatch(/^italic \d+ \d+px "Newsreader"/);
    expect(labelFonts(SKINS.forge, 48).upper).toBe(true);
  });

  it('reads colours', () => {
    expect(hexToHsl('#ff0000')[0]).toBe(0);
    expect(hexToHsl('#808080')[1]).toBe(0);
  });
});
