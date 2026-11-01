/**
 * Your artwork (cover art, shown in the scene) and logo (over videos). The plug-in keeps the bytes
 * in the project; here they are decoded once into images that the scene and the overlay draw.
 */

export type ImageSlot = 0 | 1;
export const ARTWORK: ImageSlot = 0;
export const LOGO: ImageSlot = 1;

export interface BrandImage {
  name: string;
  url: string;
  image: HTMLImageElement;
  width: number;
  height: number;
}

/** Largest side kept: cover art stays sharp at 4K, a logo is small. */
const MAX_SIDE: Record<ImageSlot, number> = { 0: 1600, 1: 800 };

/** The image type from its first bytes (the plug-in serves raw bytes). */
export function sniffMime(bytes: Uint8Array): string {
  if (bytes[0] === 0x89 && bytes[1] === 0x50) return 'image/png';
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return 'image/jpeg';
  if (bytes[0] === 0x47 && bytes[1] === 0x49) return 'image/gif';
  if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[8] === 0x57 && bytes[9] === 0x45) return 'image/webp';
  if (bytes[0] === 0x42 && bytes[1] === 0x4d) return 'image/bmp';
  return 'application/octet-stream';
}

export async function decodeImage(bytes: Uint8Array, name: string): Promise<BrandImage> {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: sniffMime(bytes) }));
  const image = new Image();
  image.decoding = 'async';
  image.src = url;
  try {
    await image.decode();
  } catch {
    URL.revokeObjectURL(url);
    throw new Error('that file is not an image this system can read');
  }
  return { name, url, image, width: image.naturalWidth, height: image.naturalHeight };
}

/**
 * Fits a picked image for storage: at most MAX_SIDE pixels, PNG where it has transparency (logos),
 * otherwise JPEG. Keeps projects small and decodes fast.
 */
export async function prepareImage(bytes: Uint8Array, slot: ImageSlot): Promise<{ bytes: Uint8Array; mime: string }> {
  const source = await decodeImage(bytes, '');
  try {
    const scale = Math.min(1, MAX_SIDE[slot] / Math.max(source.width, source.height));
    const w = Math.max(1, Math.round(source.width * scale));
    const h = Math.max(1, Math.round(source.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(source.image, 0, 0, w, h);
    const alpha = slot === LOGO || hasTransparency(ctx, w, h);
    const mime = alpha ? 'image/png' : 'image/jpeg';
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, mime, 0.9));
    if (!blob) throw new Error('could not encode the image');
    return { bytes: new Uint8Array(await blob.arrayBuffer()), mime };
  } finally {
    URL.revokeObjectURL(source.url);
  }
}

function hasTransparency(ctx: CanvasRenderingContext2D, w: number, h: number): boolean {
  const data = ctx.getImageData(0, 0, w, h).data;
  const step = Math.max(4, Math.floor((w * h) / 20000) * 4);
  for (let i = 3; i < data.length; i += step) if (data[i] < 250) return true;
  return false;
}

/**
 * The artwork's colours, most striking first: k-means over a small copy of the image, keeping
 * clusters that are neither grey nor near black or white, ordered by size × vividness.
 */
export function paletteFromImage(image: HTMLImageElement | HTMLCanvasElement, count = 4): string[] {
  const S = 48;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(image, 0, 0, S, S);
  const px = ctx.getImageData(0, 0, S, S).data;
  const points: [number, number, number][] = [];
  for (let i = 0; i < px.length; i += 4) if (px[i + 3] > 200) points.push([px[i], px[i + 1], px[i + 2]]);
  if (!points.length) return [];
  return kmeansPalette(points, count);
}

/** Pure part of paletteFromImage (testable without a canvas). */
export function kmeansPalette(points: [number, number, number][], count: number): string[] {
  const K = 8;
  const centers = Array.from({ length: K }, (_, k) => [...points[Math.floor(((k + 0.5) / K) * points.length)]] as [number, number, number]);
  const assign = new Int32Array(points.length);
  for (let iter = 0; iter < 10; iter++) {
    for (let i = 0; i < points.length; i++) {
      let best = 0;
      let bestD = Infinity;
      for (let k = 0; k < K; k++) {
        const d = (points[i][0] - centers[k][0]) ** 2 + (points[i][1] - centers[k][1]) ** 2 + (points[i][2] - centers[k][2]) ** 2;
        if (d < bestD) [bestD, best] = [d, k];
      }
      assign[i] = best;
    }
    const sum = Array.from({ length: K }, () => [0, 0, 0, 0]);
    for (let i = 0; i < points.length; i++) {
      const s = sum[assign[i]];
      s[0] += points[i][0];
      s[1] += points[i][1];
      s[2] += points[i][2];
      s[3]++;
    }
    for (let k = 0; k < K; k++) if (sum[k][3]) centers[k] = [sum[k][0] / sum[k][3], sum[k][1] / sum[k][3], sum[k][2] / sum[k][3]];
  }
  const sizes = new Array(K).fill(0);
  for (let i = 0; i < points.length; i++) sizes[assign[i]]++;
  const scored = centers
    .map((c, k) => {
      const max = Math.max(...c) / 255;
      const min = Math.min(...c) / 255;
      const sat = max === 0 ? 0 : (max - min) / max;
      return { c, score: (sizes[k] / points.length) ** 0.5 * (0.15 + sat) * (max > 0.18 ? 1 : 0.2), sat, max };
    })
    .filter((x) => x.max > 0.12)
    .sort((a, b) => b.score - a.score);
  const out: string[] = [];
  for (const { c } of scored) {
    // Skip near-duplicates of a colour already taken.
    if (out.some((h) => colourDistance(h, c) < 48)) continue;
    // Lift dark colours so a sheet in them still glows.
    const [r, g, b] = liftTo(c, 0.42);
    out.push(`#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`);
    if (out.length === count) break;
  }
  return out;
}

function colourDistance(hex: string, c: [number, number, number]) {
  const n = parseInt(hex.slice(1), 16);
  return Math.hypot(((n >> 16) & 255) - c[0], ((n >> 8) & 255) - c[1], (n & 255) - c[2]);
}

function liftTo(c: [number, number, number], minMax: number): [number, number, number] {
  const max = Math.max(...c) / 255;
  if (max >= minMax || max === 0) return c;
  const k = minMax / max;
  return [Math.min(255, c[0] * k), Math.min(255, c[1] * k), Math.min(255, c[2] * k)];
}
