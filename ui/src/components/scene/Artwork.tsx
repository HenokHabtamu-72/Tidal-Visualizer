import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { HALO_CENTER, layoutFit } from '../../lib/visualization/arrangements';
import { VIBE_UI } from '../../lib/theme/skins';
import { frame } from '../../lib/visualization/viewState';
import { useSessionStore, useVibe } from '../../store/sessionStore';

/** The default camera's azimuth (see arrangements): Halo rings and the artwork face it. */
const VIEW = 0.69;
/** 33⅓ rpm, in radians per second. */
const SPIN = (33.333 / 60) * Math.PI * 2;

/**
 * Your artwork in the scene. Card: a floating cover that turns to face the camera and swells with
 * the bass; at the centre of a Halo it is a round cover with a glowing rim. Vinyl: a spinning record
 * with the artwork as its label. A Halo without artwork gets a core of light instead: rings rippling
 * out from a centre that glows with the bass. Everything moves on song time, so renders match playback.
 */
const discVertex = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const discFragment = /* glsl */ `
uniform sampler2D uArt;
uniform vec4 uCrop;
uniform float uVinyl;
uniform float uSpin;
uniform float uLabel;
uniform vec3 uGlow;
uniform float uFlash;
uniform float uCore;
uniform float uTime;
uniform float uBass;
varying vec2 vUv;

vec3 art(vec2 q) {
  vec2 uv = uCrop.xy + (q * 0.5 + 0.5) * uCrop.zw;
  return texture2D(uArt, uv).rgb;
}

void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  if (r > 1.0) discard;
  float c = cos(uSpin), s = sin(uSpin);
  vec2 q = mat2(c, -s, s, c) * p;
  vec3 col;
  if (uCore > 0.5) {
    // No artwork: a speaker cone of light. Rings ripple outward, the centre glows with the bass.
    float ripple = pow(0.5 + 0.5 * sin(r * 30.0 - uTime * 4.0), 10.0) * smoothstep(0.12, 0.85, r);
    float centre = exp(-r * r * 10.0) * (0.3 + 0.9 * uBass) + exp(-r * r * 60.0) * (0.2 + 0.6 * uBass);
    col = uGlow * (0.05 + ripple * (0.15 + 0.6 * uBass) + centre) + vec3(0.6 * uFlash * centre);
    col = mix(col, uGlow * 1.6, smoothstep(0.93, 0.99, r));
  } else if (uVinyl < 0.5) {
    // A round cover with a bright rim.
    col = art(q) * (1.0 + 0.3 * uFlash);
    col = mix(col, uGlow * 1.6, smoothstep(0.93, 0.99, r));
  } else if (r < uLabel) {
    col = art(q / uLabel) * (1.0 + 0.25 * uFlash);
    if (r < 0.03) col = vec3(0.015);
  } else {
    // Grooves, a lead-in ring and two fixed glints of light that the spinning record runs through.
    float a = atan(p.y, p.x);
    float grooves = 0.5 + 0.5 * sin(r * 380.0);
    float lead = smoothstep(0.0, 0.01, abs(r - uLabel - 0.02)) * 0.6 + 0.4;
    float glint = pow(abs(cos(a + 0.8)), 22.0) * 0.4 + pow(abs(cos(a - 1.9)), 34.0) * 0.22;
    col = vec3(0.018) + grooves * 0.016 * lead + glint * (0.55 + 0.45 * grooves) * vec3(0.92, 0.95, 1.0);
    col += uGlow * smoothstep(0.965, 1.0, r) * (0.7 + 0.8 * uFlash);
  }
  gl_FragColor = vec4(col, 1.0);
}
`;

export function Artwork() {
  const art = useSessionStore((s) => s.brand.artwork);
  const show = useSessionStore((s) => s.settings.artworkShow);
  const arrangement = useSessionStore((s) => s.settings.arrangement);
  const vibe = useVibe();
  const group = useRef<THREE.Group>(null);
  const halo = arrangement === 'halo';
  const glow = VIBE_UI[vibe.id]?.accent ?? '#ffffff';

  const texture = useMemo(() => {
    if (!art) return null;
    const t = new THREE.Texture(art.image);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.needsUpdate = true;
    return t;
  }, [art]);
  useEffect(() => () => texture?.dispose(), [texture]);

  // The square middle of the artwork, for round covers and record labels.
  const crop = useMemo(() => {
    if (!art) return new THREE.Vector4(0, 0, 1, 1);
    const r = art.width / art.height;
    return r >= 1 ? new THREE.Vector4((1 - 1 / r) / 2, 0, 1 / r, 1) : new THREE.Vector4(0, (1 - r) / 2, 1, r);
  }, [art]);

  const disc = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: discVertex,
        fragmentShader: discFragment,
        uniforms: {
          uArt: { value: null },
          uCrop: { value: new THREE.Vector4() },
          uVinyl: { value: 0 },
          uSpin: { value: 0 },
          uLabel: { value: 0.36 },
          uGlow: { value: new THREE.Color() },
          uFlash: { value: 0 },
          uCore: { value: 0 },
          uTime: { value: 0 },
          uBass: { value: 0 },
        },
        toneMapped: false,
        side: THREE.DoubleSide,
      }),
    [],
  );
  useEffect(() => () => disc.dispose(), [disc]);
  const card = useMemo(() => new THREE.MeshBasicMaterial({ toneMapped: false, side: THREE.FrontSide }), []);
  const frameGlow = useMemo(() => new THREE.MeshBasicMaterial({ toneMapped: false, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), []);
  const back = useMemo(() => new THREE.MeshBasicMaterial({ color: '#0b0b0d', side: THREE.BackSide }), []);
  useEffect(
    () => () => {
      card.dispose();
      frameGlow.dispose();
      back.dispose();
    },
    [card, frameGlow, back],
  );

  useEffect(() => {
    disc.uniforms.uArt.value = texture;
    disc.uniforms.uCore.value = texture ? 0 : 1;
    disc.uniforms.uCrop.value.copy(crop);
    disc.uniforms.uVinyl.value = show === 'vinyl' ? 1 : 0;
    disc.uniforms.uGlow.value.set(glow);
    card.map = texture;
    card.needsUpdate = true;
    frameGlow.color.set(glow);
  }, [disc, card, frameGlow, texture, crop, show, glow]);

  useFrame(({ camera }) => {
    const g = group.current;
    if (!g) return;
    const s = useSessionStore.getState().settings;
    const size = s.artworkSize;
    const swell = 1 + 0.08 * s.artworkPulse * Math.min(1.2, frame.bass) + 0.03 * frame.hit;
    disc.uniforms.uFlash.value = Math.max(frame.hit * 0.6, frame.drop);
    disc.uniforms.uSpin.value = show === 'vinyl' && texture ? -frame.songTime * SPIN : 0;
    disc.uniforms.uTime.value = frame.songTime;
    disc.uniforms.uBass.value = Math.min(1.2, frame.bass);
    frameGlow.opacity = 0.18 + 0.35 * Math.min(1, frame.bass) + 0.4 * frame.drop;
    if (halo) {
      // Fill the hole inside the innermost ring (Size scales from there).
      const layers = useSessionStore.getState().layers.slice(0, s.layerCount);
      const amounts = layers.filter((l) => l.visual.shape === 'halo').map((l) => l.visual.shapeAmount);
      const inner = amounts.length ? 1.2 + 4 * Math.min(...amounts) : 2.2;
      g.position.set(HALO_CENTER[0], HALO_CENTER[1], HALO_CENTER[2]);
      g.rotation.set(0, VIEW, 0);
      g.scale.setScalar(((inner - 0.12) / 1.05) * size * swell);
    } else {
      // Back and to the left of the sheets (where the default view has room), turned toward the
      // camera, bobbing gently.
      const fit = layoutFit(s.arrangement, s.layerCount, s.layerSpacing);
      const [cx, cy, cz] = fit.center;
      const k = size * swell * 1.7 * Math.max(1, fit.scale * 0.8);
      const left = fit.size[0] * 0.5;
      const away = fit.size[2] * 0.3 + 2;
      g.position.set(
        cx - Math.sin(VIEW) * away - Math.cos(VIEW) * left,
        cy + fit.size[1] * 0.3 + k + 0.15 * Math.sin(frame.songTime * 0.9),
        cz - Math.cos(VIEW) * away + Math.sin(VIEW) * left,
      );
      g.rotation.set(show === 'vinyl' ? -0.3 : 0, Math.atan2(camera.position.x - g.position.x, camera.position.z - g.position.z), 0.04 * Math.sin(frame.songTime * 0.6));
      g.scale.setScalar(k);
    }
  });

  // Without artwork only a Halo shows something: its core.
  if (show === 'off' || (!halo && (!art || !texture))) return null;
  const aspect = art ? art.width / art.height : 1;
  const [w, h] = aspect >= 1 ? [2, 2 / aspect] : [2 * aspect, 2];
  const round = halo || show === 'vinyl';
  return (
    <group ref={group} renderOrder={5}>
      {round ? (
        <mesh material={disc}>
          <circleGeometry args={[1.05, 96]} />
        </mesh>
      ) : (
        <>
          <mesh material={card}>
            <planeGeometry args={[w, h]} />
          </mesh>
          <mesh material={back}>
            <planeGeometry args={[w, h]} />
          </mesh>
          <mesh material={frameGlow} position={[0, 0, -0.02]}>
            <planeGeometry args={[w * 1.08, h * 1.08]} />
          </mesh>
        </>
      )}
    </group>
  );
}
