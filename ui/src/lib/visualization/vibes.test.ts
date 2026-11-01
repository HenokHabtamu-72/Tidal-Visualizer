import { describe, expect, it } from 'vitest';
import { DEFAULT_VIBE, VIBES, inkOn, paletteColor, parseHex, readable, vibeById } from './vibes';

const HEX = /^#[0-9a-f]{6}$/;

describe('vibes', () => {
  it('ships at least 20 distinct vibes with Cavern as the default', () => {
    expect(VIBES.length).toBeGreaterThanOrEqual(20);
    expect(new Set(VIBES.map((v) => v.id)).size).toBe(VIBES.length);
    expect(DEFAULT_VIBE).toBe('cavern');
    expect(vibeById('nope').id).toBe('cavern');
  });

  it('uses valid #rrggbb colours everywhere', () => {
    for (const v of VIBES) {
      const colours = [...v.sky, v.fog, v.rock, v.ink, v.accent, v.text, v.light, ...v.palette, v.ground, v.shafts, v.particles, ...(v.sides ?? [])];
      for (const c of colours) if (c !== null) expect(c, `${v.id}: ${c}`).toMatch(HEX);
      expect(v.palette).toHaveLength(4);
    }
  });

  it('gives eight distinct layer colours in every vibe', () => {
    for (const v of VIBES) {
      const colours = Array.from({ length: 8 }, (_, i) => paletteColor(v, i));
      colours.forEach((c) => expect(c, v.id).toMatch(HEX));
      expect(new Set(colours).size, v.id).toBe(8);
    }
  });

  it('keeps label text readable on every backdrop', () => {
    for (const v of VIBES) expect(readable(v.text, v.sky[1], 'fallback'), v.id).toBe(v.text);
  });
});

describe('colour helpers', () => {
  it('parses hex input leniently', () => {
    expect(parseHex('#FF4300')).toBe('#ff4300');
    expect(parseHex('ff4300')).toBe('#ff4300');
    expect(parseHex(' #abc ')).toBe('#aabbcc');
    expect(parseHex('#ff43')).toBeNull();
    expect(parseHex('orange')).toBeNull();
  });

  it('picks black or white text and falls back on low contrast', () => {
    expect(inkOn('#ffffff')).toBe('#000000');
    expect(inkOn('#1d1d1d')).toBe('#ffffff');
    expect(readable('#1d1d1d', '#171717', '#eeeeee')).toBe('#eeeeee');
    expect(readable('#56e2fb', '#091f32', '#eeeeee')).toBe('#56e2fb');
  });
});
