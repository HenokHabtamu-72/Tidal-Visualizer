import { useEffect, useRef } from 'react';
import { drawOverlay, overlayActive } from '../../lib/brand/overlay';
import { overlayInput } from '../../lib/brand/overlayState';
import { frame } from '../../lib/visualization/viewState';
import { addFrameTap } from '../scene/Scene';

/** The title card and logo over the live view (the same drawing videos and PNGs get). */
export function OverlayLayer() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let drawn = false;
    return addFrameTap(() => {
      const c = ref.current;
      if (!c) return;
      const input = overlayInput(frame.songTime, frame.bass);
      const ctx = c.getContext('2d');
      if (!ctx) return;
      if (!overlayActive(input)) {
        if (drawn) ctx.clearRect(0, 0, c.width, c.height);
        drawn = false;
        return;
      }
      const dpr = window.devicePixelRatio || 1;
      const w = Math.max(1, Math.round(c.clientWidth * dpr));
      const h = Math.max(1, Math.round(c.clientHeight * dpr));
      if (c.width !== w || c.height !== h) {
        c.width = w;
        c.height = h;
      }
      ctx.clearRect(0, 0, w, h);
      drawOverlay(ctx, w, h, input);
      drawn = true;
    });
  }, []);
  return <canvas ref={ref} className="overlay-canvas" aria-hidden />;
}
