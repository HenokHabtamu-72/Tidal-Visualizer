import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { readable } from '../../lib/visualization/vibes';
import { labelFonts, skinOf } from '../../lib/theme/skins';
import { useSessionStore, useVibe } from '../../store/sessionStore';

/** Texture font size; drawn large, shown small, so it stays crisp in 1080p renders. */
const PX = 48;
/** Label height as a share of the viewport height, so the preview and a 1080p render frame it alike. */
const SCREEN_HEIGHT = 0.026;

type Fonts = ReturnType<typeof labelFonts>;

function drawLabel(num: string, name: string, numColor: string, textColor: string, fonts: Fonts) {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  const rest = ` - ${fonts.upper ? name.toUpperCase() : name}`;
  ctx.font = fonts.num;
  const numW = ctx.measureText(num).width;
  ctx.font = fonts.name;
  const restW = ctx.measureText(rest).width;
  const lead = PX * 1.1;
  const h = Math.ceil(PX * 1.5);
  canvas.width = Math.ceil(lead + numW + restW + PX * 0.25);
  canvas.height = h;
  // Resizing resets the context, so styles are set after it.
  ctx.fillStyle = textColor;
  ctx.globalAlpha = 0.5;
  ctx.fillRect(PX * 0.2, h / 2 - 1.5, lead - PX * 0.5, 3);
  ctx.globalAlpha = 1;
  ctx.textBaseline = 'middle';
  ctx.font = fonts.num;
  ctx.fillStyle = numColor;
  ctx.fillText(num, lead, h / 2);
  ctx.font = fonts.name;
  ctx.fillStyle = textColor;
  ctx.fillText(rest, lead + numW, h / 2);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return { texture, aspect: canvas.width / h };
}

/** The skin's label fonts, once they can draw (canvas text falls back silently otherwise). */
function useLabelFonts(vibeId: string): Fonts {
  const fonts = useMemo(() => labelFonts(skinOf(vibeId), PX), [vibeId]);
  const [ready, setReady] = useState<Fonts | null>(null);
  useEffect(() => {
    let live = true;
    const load = typeof document !== 'undefined' && document.fonts ? Promise.all([document.fonts.load(fonts.num), document.fonts.load(fonts.name)]) : Promise.resolve();
    void load.catch(() => undefined).then(() => live && setReady(fonts));
    return () => {
      live = false;
    };
  }, [fonts]);
  return ready ?? fonts;
}

/**
 * "01 - Name" beside a sheet, drawn into the WebGL canvas (not the page), so screenshots, renders and
 * live recordings all carry it. Constant on-screen size; follows renames and colour changes.
 */
export function SheetLabel({ index, position }: { index: number; position: [number, number, number] }) {
  const name = useSessionStore((s) => s.slots[index].name);
  const color = useSessionStore((s) => s.layers[index].visual.color);
  const show = useSessionStore((s) => s.settings.labels);
  const vibe = useVibe();
  const fonts = useLabelFonts(vibe.id);
  const sprite = useRef<THREE.Sprite>(null);
  const numColor = readable(color, vibe.sky[1], vibe.text);
  const label = useMemo(
    () => drawLabel(String(index + 1).padStart(2, '0'), name, numColor, vibe.text, fonts),
    [index, name, numColor, vibe.text, fonts],
  );
  useEffect(() => () => label.texture.dispose(), [label]);
  const anchor = useMemo(() => new THREE.Vector3(), []);

  useFrame(({ camera, size }) => {
    const s = sprite.current;
    if (!s) return;
    // sizeAttenuation off: scale is in view units per unit depth, i.e. a share of the frustum height.
    // Tall frames (a 9:16 video) measure against the width instead, or the labels would run off the side.
    const share = SCREEN_HEIGHT * Math.min(1, Math.max(0.7, size.width / size.height));
    const k = 2 * share * Math.tan(THREE.MathUtils.degToRad((camera as THREE.PerspectiveCamera).fov) / 2);
    s.scale.set(k * label.aspect, k, 1);
    // Keep the whole label in frame: near the right edge it slides left, over the sheet's corner.
    s.getWorldPosition(anchor).project(camera);
    const width = (share * label.aspect * size.height) / size.width;
    const over = (anchor.x + 1) / 2 + width - 0.985;
    s.center.set(Math.min(1, Math.max(0, over / width)), 0.5);
  });

  return (
    <sprite ref={sprite} position={position} center={[0, 0.5]} visible={show} renderOrder={20}>
      <spriteMaterial map={label.texture} sizeAttenuation={false} depthTest={false} depthWrite={false} transparent fog={false} />
    </sprite>
  );
}
