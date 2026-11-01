import { Move3d, RotateCcw } from 'lucide-react';
import { SHAPES } from '../../lib/visualization/shapes';
import { NO_MOVE, defaultLayerPrefs, useSessionStore } from '../../store/sessionStore';
import { ColorField, Slider } from './controls';
import { ShapeIcon } from './thumbnails';

const pct = (v: number) => `${Math.round(v * 100)}%`;
const signed = (v: number) => `${v > 0 ? '+' : ''}${v.toFixed(1)}`;
const degrees = (v: number) => `${Math.round(v)}°`;

export function LayerControls({ index }: { index: number }) {
  const prefs = useSessionStore((s) => s.layers[index]);
  const vibe = useSessionStore((s) => s.settings.vibe);
  const setVisual = useSessionStore((s) => s.setLayerVisual);
  const v = prefs.visual;
  const set = (patch: Partial<typeof v>) => setVisual(index, patch);
  const moved = (Object.keys(NO_MOVE) as (keyof typeof NO_MOVE)[]).some((k) => v[k] !== 0);

  return (
    <div className="layer-controls">
      <ColorField label="Colour" value={v.color} onChange={(color) => set({ color })} hint="Any colour for this sheet" />

      <div className="field is-stacked">
        <span className="field-label">Shape</span>
        <div className="shape-grid" role="radiogroup" aria-label="Sheet shape">
          {SHAPES.map((s, i) => (
            <button
              key={s.id}
              type="button"
              role="radio"
              aria-checked={v.shape === s.id}
              className={`shape-tile ${v.shape === s.id ? 'is-active' : ''}`}
              title={`${s.name} · ${s.hint}`}
              onClick={() => set({ shape: s.id })}
            >
              <ShapeIcon shape={i} />
              <span>{s.name}</span>
            </button>
          ))}
        </div>
      </div>
      {v.shape !== 'flat' && (
        <Slider label="Amount" value={v.shapeAmount} min={0} max={1.5} onChange={(x) => set({ shapeAmount: x })} format={pct} hint="How strongly the sheet takes the shape" />
      )}

      <Slider label="Intensity" value={v.intensity} min={0} max={2} onChange={(x) => set({ intensity: x })} format={pct} hint="Brightness and opacity of this sheet" />
      <Slider label="Relief" value={v.displacement} min={0} max={2.5} onChange={(x) => set({ displacement: x })} format={pct} hint="Height of the note-driven relief" />
      <Slider label="Contours" value={v.contour} min={0} max={1} onChange={(x) => set({ contour: x })} format={pct} hint="Topographic contour density (0 turns them off)" />
      <Slider label="Glow" value={v.glow} min={0} max={2.5} onChange={(x) => set({ glow: x })} format={pct} hint="Playhead, sounding notes, ripples and edge light" />
      <Slider label="Motion" value={v.motion} min={0} max={3} onChange={(x) => set({ motion: x })} format={(x) => `${x.toFixed(2)}×`} hint="Speed of the ambient surface motion" />

      <details className="move" open={moved}>
        <summary>
          <Move3d size={13} /> Move <span className="muted">{moved ? 'moved' : 'on the arrangement'}</span>
        </summary>
        <div className="move-body">
          <Slider label="Left · right" value={v.x} min={-20} max={20} step={0.1} onChange={(x) => set({ x })} format={signed} hint="Slides the sheet sideways" />
          <Slider label="Height" value={v.offset} min={-10} max={10} step={0.1} onChange={(x) => set({ offset: x })} format={signed} hint="Raises or lowers the sheet" />
          <Slider label="Near · far" value={v.z} min={-20} max={20} step={0.1} onChange={(x) => set({ z: x })} format={signed} hint="Moves the sheet toward or away from the front" />
          <Slider label="Turn" value={v.turn} min={-180} max={180} step={1} onChange={(x) => set({ turn: x })} format={degrees} hint="Spins the sheet round the vertical" />
          <Slider label="Tilt" value={v.tilt} min={-90} max={90} step={1} onChange={(x) => set({ tilt: x })} format={degrees} hint="Tips the far edge up or down" />
          <Slider label="Roll" value={v.roll} min={-90} max={90} step={1} onChange={(x) => set({ roll: x })} format={degrees} hint="Tips the sheet sideways" />
          <button type="button" className="text-btn" onClick={() => set({ ...NO_MOVE })} disabled={!moved}>
            <RotateCcw size={12} /> Back to the arrangement
          </button>
        </div>
      </details>

      <button type="button" className="text-btn" onClick={() => setVisual(index, defaultLayerPrefs(index, vibe).visual)}>
        <RotateCcw size={12} /> Reset this layer
      </button>
    </div>
  );
}
