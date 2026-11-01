import type { Skin } from '../theme/skins';

/**
 * The title card and logo drawn over the scene. One function draws them for the preview, renders,
 * live recordings and PNGs, so every output matches. Type comes from the vibe's interface skin.
 */

export type TitleShow = 'off' | 'intro' | 'always';
export type TitlePlace = 'bottom' | 'center' | 'top';
export type LogoCorner = 'off' | 'tl' | 'tr' | 'bl' | 'br';

export interface OverlayInput {
  title: { show: TitleShow; artist: string; track: string; place: TitlePlace };
  logo: { corner: LogoCorner; size: number; opacity: number; pulse: number; image: HTMLImageElement | null };
  skin: Skin;
  /** Light scenes get dark ink. */
  daylight: boolean;
  accent: string;
  /** Seconds since the video (or the song) started: the intro animates on it. */
  t: number;
  /** Bass level now (0–~1.2), for the logo pulse. */
  bass: number;
}

export const overlayActive = (o: Pick<OverlayInput, 'title' | 'logo'>) =>
  (o.title.show !== 'off' && (o.title.artist.trim() !== '' || o.title.track.trim() !== '')) || (o.logo.corner !== 'off' && !!o.logo.image);

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** How visible the title is at time t, and how far it has slid into place (0 = in place). */
export function titleAt(show: TitleShow, t: number): { alpha: number; slide: number } {
  if (show === 'off') return { alpha: 0, slide: 0 };
  const inA = smooth(0.4, 1.3, t);
  const out = show === 'intro' ? 1 - smooth(5.2, 6.4, t) : 1;
  return { alpha: inA * out, slide: 1 - inA };
}

/** The fonts the overlay draws with, so callers can load them before the first frame. */
export function overlayFonts(skin: Skin, short: number): string[] {
  const d = skin.display;
  return [`${d.style === 'italic' ? 'italic ' : ''}${d.weight} ${Math.round(short * 0.06)}px ${d.family}`, `600 ${Math.round(short * 0.022)}px ${skin.text.family}`];
}

export function drawOverlay(ctx: CanvasRenderingContext2D, w: number, h: number, o: OverlayInput) {
  const short = Math.min(w, h);
  const tall = h > w * 1.3;
  ctx.save();
  drawTitle(ctx, w, h, short, tall, o);
  drawLogo(ctx, w, h, short, tall, o);
  ctx.restore();
}

function drawTitle(ctx: CanvasRenderingContext2D, w: number, h: number, short: number, tall: boolean, o: OverlayInput) {
  const { show, place } = o.title;
  const artist = o.title.artist.trim();
  const track = o.title.track.trim();
  if (show === 'off' || (!artist && !track)) return;
  const { alpha, slide } = titleAt(show, o.t);
  if (alpha <= 0.002) return;

  const d = o.skin.display;
  const centre = place === 'center';
  const titlePx = Math.round(short * (centre ? 0.075 : 0.058) * Math.min(1.15, Math.max(0.85, d.scale)));
  const artistPx = Math.round(short * (centre ? 0.026 : 0.022));
  const margin = short * 0.065;
  const ink = o.daylight ? '#14161a' : '#ffffff';
  const shade = o.daylight ? 'rgba(255, 255, 255, 0.55)' : 'rgba(0, 0, 0, 0.5)';

  // A soft scrim behind the text keeps it readable on any scene.
  if (!centre) {
    const top = place === 'top';
    const band = h * (tall ? 0.42 : 0.38);
    const g = top ? ctx.createLinearGradient(0, 0, 0, band) : ctx.createLinearGradient(0, h, 0, h - band);
    g.addColorStop(0, o.daylight ? `rgba(255, 255, 255, ${0.5 * alpha})` : `rgba(0, 0, 0, ${0.42 * alpha})`);
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, top ? 0 : h - band, w, band);
  }

  const titleFont = `${d.style === 'italic' ? 'italic ' : ''}${d.weight >= 500 ? d.weight : Math.max(400, d.weight)} ${titlePx}px ${d.family}`;
  const artistFont = `600 ${artistPx}px ${o.skin.text.family}`;
  const trackText = d.upper ? track.toUpperCase() : track;
  const artistText = artist.toUpperCase();
  const lift = slide * short * 0.03;
  ctx.globalAlpha = alpha;
  ctx.textBaseline = 'alphabetic';
  ctx.shadowColor = shade;
  ctx.shadowBlur = short * 0.02;

  // Bottom titles sit above the Reels / TikTok captions on a tall frame.
  const bottom = h - (tall ? h * 0.24 : margin);
  let x = margin;
  let yTrack: number;
  let yArtist: number;
  if (centre) {
    ctx.textAlign = 'center';
    x = w / 2;
    yTrack = h / 2 + titlePx * 0.35 + lift;
    yArtist = yTrack - titlePx * 1.15;
  } else if (place === 'top') {
    ctx.textAlign = 'left';
    yArtist = margin + artistPx + (tall ? h * 0.1 : 0) + lift;
    yTrack = yArtist + titlePx * 1.15;
  } else {
    ctx.textAlign = 'left';
    yTrack = bottom + lift;
    yArtist = yTrack - titlePx * 1.12;
  }

  const spaced = ctx as CanvasRenderingContext2D & { letterSpacing?: string };
  if (artist) {
    ctx.font = artistFont;
    if ('letterSpacing' in spaced) spaced.letterSpacing = `${(artistPx * 0.22).toFixed(1)}px`;
    ctx.fillStyle = ink;
    ctx.globalAlpha = alpha * 0.82;
    ctx.fillText(artistText, x, track ? yArtist : yTrack, w - margin * 2);
  }
  if (track) {
    ctx.font = titleFont;
    if ('letterSpacing' in spaced) spaced.letterSpacing = d.upper ? `${(titlePx * 0.04).toFixed(1)}px` : '0px';
    ctx.fillStyle = ink;
    ctx.globalAlpha = alpha;
    ctx.fillText(trackText, x, yTrack, w - margin * 2);
    // A short accent rule under the title, the length of a word.
    ctx.shadowBlur = 0;
    ctx.fillStyle = o.accent;
    const ruleW = short * 0.06;
    const ruleX = centre ? w / 2 - ruleW / 2 : x;
    ctx.fillRect(ruleX, yTrack + titlePx * 0.28, ruleW * smooth(0, 1, 1 - slide), Math.max(2, short * 0.004));
  }
  if ('letterSpacing' in spaced) spaced.letterSpacing = '0px';
  ctx.globalAlpha = 1;
  ctx.shadowBlur = 0;
}

function drawLogo(ctx: CanvasRenderingContext2D, w: number, h: number, short: number, tall: boolean, o: OverlayInput) {
  const { corner, image, size, opacity, pulse } = o.logo;
  if (corner === 'off' || !image || !image.naturalWidth) return;
  const k = 1 + 0.16 * pulse * Math.min(1.2, o.bass);
  const box = short * size * k;
  const ratio = image.naturalWidth / image.naturalHeight;
  const lw = ratio >= 1 ? box : box * ratio;
  const lh = ratio >= 1 ? box / ratio : box;
  const margin = short * 0.05;
  const topY = margin + (tall ? h * 0.1 : 0);
  const bottomY = h - margin - lh - (tall ? h * 0.22 : 0);
  const left = corner === 'tl' || corner === 'bl';
  const top = corner === 'tl' || corner === 'tr';
  // Pulse about the logo's own centre.
  const cx = (left ? margin + (short * size) / 2 : w - margin - (short * size) / 2) - lw / 2;
  const cy = (top ? topY + (short * size) / 2 / Math.max(1, ratio) : bottomY + lh / 2) - lh / 2;
  ctx.globalAlpha = Math.min(1, Math.max(0, opacity));
  ctx.drawImage(image, cx, cy, lw, lh);
  ctx.globalAlpha = 1;
}
