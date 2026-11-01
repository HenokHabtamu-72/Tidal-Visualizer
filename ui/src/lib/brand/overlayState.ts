import { useSessionStore } from '../../store/sessionStore';
import { VIBE_UI, skinOf } from '../theme/skins';
import { vibeById } from '../visualization/vibes';
import { drawOverlay, overlayActive, overlayFonts } from './overlay';
import type { OverlayInput } from './overlay';

/** The overlay as the settings describe it now, at time t (seconds into the video or song). */
export function overlayInput(t: number, bass: number): OverlayInput {
  const s = useSessionStore.getState();
  const st = s.settings;
  const vibe = vibeById(st.vibe);
  return {
    title: { show: st.titleShow, artist: st.titleArtist, track: st.titleTrack, place: st.titlePlace },
    logo: { corner: st.logoCorner, size: st.logoSize, opacity: st.logoOpacity, pulse: st.logoPulse, image: s.brand.logo?.image ?? null },
    skin: skinOf(vibe.id),
    daylight: vibe.daylight,
    accent: VIBE_UI[vibe.id]?.accent ?? '#ffffff',
    t,
    bass,
  };
}

export const overlayOn = () => overlayActive(overlayInput(0, 0));

/** Makes sure the overlay's typefaces can draw before the first frame (canvas text never waits). */
export async function loadOverlayFonts(width: number, height: number) {
  if (typeof document === 'undefined' || !document.fonts) return;
  const input = overlayInput(0, 0);
  await Promise.all(overlayFonts(input.skin, Math.min(width, height)).map((f) => document.fonts.load(f).catch(() => undefined)));
}

/**
 * A 2D canvas that receives each finished 3D frame plus the title and logo, for encoders and
 * screenshots. Draw the scene into it right after the WebGL frame renders (its buffer is valid then).
 */
export class OverlayCompositor {
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;

  constructor(width: number, height: number) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = width;
    this.canvas.height = height;
    this.ctx = this.canvas.getContext('2d')!;
  }

  draw(scene: HTMLCanvasElement, t: number, bass: number) {
    const { width, height } = this.canvas;
    this.ctx.drawImage(scene, 0, 0, width, height);
    drawOverlay(this.ctx, width, height, overlayInput(t, bass));
  }
}
