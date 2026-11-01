import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { buildTerrainField, writePulses } from '../../lib/visualization/terrainMapping';
import { MAX_PULSES, createFieldTexture, createTerrainMaterial } from '../../lib/visualization/terrainShaders';
import { SHEET_DEPTH, SHEET_WIDTH, arrange, fogDensityFor, layoutFit } from '../../lib/visualization/arrangements';
import { carrier, carrierNormal, isClosedShape, shapeIndex } from '../../lib/visualization/shapes';
import { frame } from '../../lib/visualization/viewState';
import { getField, subscribeFields } from '../../lib/visualization/audioField';
import { PITCH_MIN, PITCH_SPAN } from '../../lib/bridge/protocol';
import { engine } from '../../lib/audio/playbackEngine';
import type { Vibe } from '../../lib/visualization/vibes';
import { QUALITY, qualityLevel, useSessionStore, useVibe } from '../../store/sessionStore';
import { SheetLabel } from './SheetLabel';
import { Sparks } from './Sparks';

/** Thickness of the side walls under solid sheets. */
const SIDE_DEPTH = 0.34;
const DEG = Math.PI / 180;
const W = SHEET_WIDTH;
const D = SHEET_DEPTH;

const hsl = { h: 0, s: 0, l: 0 };

/** The layer colour takes the vibe's most visible role: glowing lines, or the sheet's surface. */
function applyColors(u: Record<string, THREE.IUniform>, vibe: Vibe, color: string) {
  const line = u.uColor.value as THREE.Color;
  const hi = u.uColorHi.value as THREE.Color;
  const fill = u.uFillColor.value as THREE.Color;
  if (vibe.style === 'glow') {
    hi.set(color).getHSL(hsl, THREE.SRGBColorSpace);
    line.setHSL(hsl.h + 0.01, hsl.s * 0.9, hsl.l * 0.64, THREE.SRGBColorSpace);
    fill.setHSL(hsl.h + 0.05, hsl.s * 0.95, Math.min(hsl.l * 0.3, 0.22), THREE.SRGBColorSpace);
    hi.multiplyScalar(1.45);
  } else if (vibe.style === 'solid') {
    fill.set(color);
    line.set(vibe.ink);
    hi.set(vibe.accent);
  } else {
    line.set(color);
    hi.set(vibe.accent);
    fill.set(vibe.ink);
  }
}

// ------------------------------------------------------------------------------------- side walls

const sideVertex = /* glsl */ `
attribute float aDepth;
varying float vDepth;
varying vec3 vN;
varying vec3 vWorld;
void main() {
  vDepth = aDepth;
  vN = normalize(mat3(modelMatrix) * normal);
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const sideFragment = /* glsl */ `
uniform vec3 uColor;
uniform vec3 uLine;
uniform vec3 uFogColor;
uniform float uFogDensity;
varying float vDepth;
varying vec3 vN;
varying vec3 vWorld;
void main() {
  // Strata: a few anti-aliased bands across the wall, like a cut-away soil or rock section.
  float y = vDepth * 4.0;
  float d = abs(fract(y + 0.5) - 0.5);
  float band = (1.0 - smoothstep(0.0, fwidth(y) * 1.2, d)) * step(0.3, y);
  float shade = 0.5 + 0.5 * abs(dot(normalize(vN), normalize(vec3(-0.5, 0.4, 0.75))));
  vec3 col = mix(uColor * shade, uLine, band * 0.7);
  float dist = length(cameraPosition - vWorld);
  float fog = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
  gl_FragColor = vec4(mix(col, uFogColor, fog), 1.0);
}`;

/** A skirt hanging below the sheet's edge, following whatever shape the sheet has. */
function skirtGeometry(shape: number, amount: number): THREE.BufferGeometry {
  const steps = 48;
  const corners: [number, number][] = [
    [-W / 2, -D / 2],
    [W / 2, -D / 2],
    [W / 2, D / 2],
    [-W / 2, D / 2],
    [-W / 2, -D / 2],
  ];
  const pos: number[] = [];
  const depth: number[] = [];
  const index: number[] = [];
  for (let e = 0; e < 4; e++) {
    const [x0, y0] = corners[e];
    const [x1, y1] = corners[e + 1];
    const first = pos.length / 3;
    for (let s = 0; s <= steps; s++) {
      const x = x0 + ((x1 - x0) * s) / steps;
      const y = y0 + ((y1 - y0) * s) / steps;
      const top = carrier(shape, amount, x, y, W, D);
      const n = carrierNormal(shape, amount, x, y, W, D);
      pos.push(...top, top[0] - n[0] * SIDE_DEPTH, top[1] - n[1] * SIDE_DEPTH, top[2] - n[2] * SIDE_DEPTH);
      depth.push(0, 1);
      if (s < steps) {
        const a = first + s * 2;
        index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aDepth', new THREE.Float32BufferAttribute(depth, 1));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

function SideWalls({ vibe, fogDensity, shape, amount }: { vibe: Vibe; fogDensity: number; shape: number; amount: number }) {
  const geometry = useMemo(() => skirtGeometry(shape, amount), [shape, amount]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: sideVertex,
        fragmentShader: sideFragment,
        side: THREE.DoubleSide,
        uniforms: {
          uColor: { value: new THREE.Color() },
          uLine: { value: new THREE.Color() },
          uFogColor: { value: new THREE.Color() },
          uFogDensity: { value: 0 },
        },
      }),
    [],
  );
  useEffect(() => () => material.dispose(), [material]);
  useEffect(() => {
    const u = material.uniforms;
    (u.uColor.value as THREE.Color).set(vibe.sides![0]);
    (u.uLine.value as THREE.Color).set(vibe.sides![1]);
    (u.uFogColor.value as THREE.Color).set(vibe.fog);
    u.uFogDensity.value = fogDensity;
  }, [material, vibe, fogDensity]);
  return <mesh geometry={geometry} material={material} />;
}

// ---------------------------------------------------------------------------------------- brackets

/** Corner marks on the sheet's real corners: a short run along each edge plus a tick along the normal. */
function bracketGeometry(shape: number, amount: number) {
  const L = 0.7;
  const T = 0.28;
  const pts: number[] = [];
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      const x = (sx * W) / 2;
      const y = (sy * D) / 2;
      const p = carrier(shape, amount, x, y, W, D);
      const n = carrierNormal(shape, amount, x, y, W, D);
      pts.push(...p, ...carrier(shape, amount, x - sx * L, y, W, D));
      pts.push(...p, ...carrier(shape, amount, x, y - sy * L, W, D));
      pts.push(p[0] - n[0] * T, p[1] - n[1] * T, p[2] - n[2] * T, p[0] + n[0] * T, p[1] + n[1] * T, p[2] + n[2] * T);
    }
  }
  return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
}

function Brackets({ color, shape, amount }: { color: string; shape: number; amount: number }) {
  const geometry = useMemo(() => bracketGeometry(shape, amount), [shape, amount]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <lineSegments geometry={geometry}>
      <lineBasicMaterial color={color} transparent opacity={0.85} />
    </lineSegments>
  );
}

// ------------------------------------------------------------------------------------------- sheet

/** The analysis field behind an audio layer; re-renders when it appears or replaces its texture. */
function useAudioField(key: string | null) {
  const version = useSyncExternalStore(subscribeFields, () => {
    const f = getField(key);
    return f ? `${f.key}:${f.version}` : '';
  });
  return useMemo(() => getField(key), [key, version]); // eslint-disable-line react-hooks/exhaustive-deps
}

export function TerrainLayer({ index }: { index: number }) {
  const track = useSessionStore((s) => s.timeline.tracks[index]);
  const audioKey = useSessionStore((s) => s.timeline.audioKeys[index]);
  const level = useSessionStore(qualityLevel);
  const visible = useSessionStore((s) => s.slots[index].visible);
  const color = useSessionStore((s) => s.layers[index].visual.color);
  const shapeId = useSessionStore((s) => s.layers[index].visual.shape);
  const amount = useSessionStore((s) => s.layers[index].visual.shapeAmount);
  const count = useSessionStore((s) => s.settings.layerCount);
  const fog = useSessionStore((s) => s.settings.fog);
  const arrangement = useSessionStore((s) => s.settings.arrangement);
  const spacing = useSessionStore((s) => s.settings.layerSpacing);
  const vibe = useVibe();
  const sparks = useSessionStore((st) => st.settings.fxSparks > 0);
  const group = useRef<THREE.Group>(null);
  const shape = shapeIndex(shapeId);
  const closed = isClosedShape(shapeId);
  const isAudio = audioKey !== null;
  const audioField = useAudioField(audioKey);

  // Past four sheets, thin the mesh so the whole stack keeps the same vertex budget.
  const detail = count > 4 ? Math.sqrt(4 / count) : 1;
  const segX = Math.round(QUALITY[level].segments[0] * detail);
  const segZ = Math.round(QUALITY[level].segments[1] * detail);
  const geometry = useMemo(() => new THREE.PlaneGeometry(1, 1, segX, segZ), [segX, segZ]);
  useEffect(() => () => geometry.dispose(), [geometry]);

  // Audio layers read a transposed spectrogram (one texture row per 1/30 s).
  const material = useMemo(() => createTerrainMaterial(isAudio), [isAudio]);
  useEffect(() => () => material.dispose(), [material]);

  const field = useMemo(() => (track && !isAudio ? buildTerrainField(track) : null), [track, isAudio]);
  const texture = useMemo(() => (field ? createFieldTexture(field) : null), [field]);
  useEffect(() => () => texture?.dispose(), [texture]);

  useEffect(() => {
    if (isAudio) return;
    const u = material.uniforms;
    u.uField.value = texture;
    u.uHasField.value = texture ? 1 : 0;
    u.uIdle.value = texture ? 0 : 1;
    u.uTexOffset.value = 0;
    u.uTexHalf.value = 0;
    if (field) {
      u.uTexDuration.value = field.duration;
      u.uTexPitch.value.set(field.pitchMin, field.pitchSpan);
    }
  }, [material, texture, field, isAudio]);

  useEffect(() => {
    const u = material.uniforms;
    applyColors(u, vibe, color);
    u.uInk.value = vibe.style === 'glow' ? 0 : 1;
    u.uSolid.value = vibe.style === 'solid' ? 1 : 0;
    u.uGridW.value = vibe.lines[0];
    u.uContourW.value = vibe.lines[1];
    u.uFill.value = vibe.style === 'glow' ? (index === 0 ? 0.16 : 0.07) * vibe.fill : vibe.fill;
    // Solid sheets occlude their own far slopes; glow and ink sheets stay see-through.
    material.depthWrite = vibe.style === 'solid';
  }, [material, vibe, color, index]);

  useEffect(() => {
    material.uniforms.uShape.value = shape;
    material.uniforms.uShapeAmt.value = amount;
  }, [material, shape, amount]);

  // The label sits on the sheet's back-right corner, wherever the shape puts it.
  const labelAt = useMemo(() => carrier(shape, amount, W / 2, D / 2, W, D), [shape, amount]);
  const fogDensity = fogDensityFor(fog, vibe.haze, layoutFit(arrangement, count, spacing));
  const pulses = material.uniforms.uPulses.value as Float32Array;
  /** Eased automatic relief gain of an audio layer (a growing capture changes it gradually). */
  const gainRef = useRef(1);

  useFrame((_, dt) => {
    const s = useSessionStore.getState();
    const v = s.layers[index].visual;
    const st = s.settings;
    const u = material.uniforms;
    const [pitchMin, pitchSpan] = s.timeline.pitchRanges[index];

    // Arrangement pose, then this layer's own Move offsets on top.
    const g = group.current;
    if (g) {
      const pose = arrange(st.arrangement, index, st.layerCount, st.layerSpacing);
      g.position.set(pose.position[0] + v.x, pose.position[1] + v.offset, pose.position[2] + v.z);
      g.rotation.set(pose.rotation[0] + v.tilt * DEG, pose.rotation[1] + v.turn * DEG, pose.rotation[2] + v.roll * DEG, 'YXZ');
    }

    // Audio layers: the newest spectrogram (its texture may have grown since the last frame).
    let pulseTrack = track;
    let swellAt = frame.playheadView;
    let hasContent = !!track;
    if (isAudio) {
      const f = audioField;
      hasContent = !!f && f.hasData;
      u.uField.value = f?.texture ?? null;
      u.uHasField.value = hasContent ? 1 : 0;
      u.uIdle.value = hasContent ? 0 : 1;
      u.uTexDuration.value = f ? Math.max(1e-3, f.textureDuration) : 1;
      u.uTexHalf.value = f ? f.textureHalfTexel : 0;
      u.uTexPitch.value.set(PITCH_MIN, PITCH_SPAN);
      const slot = s.slots[index];
      u.uTexOffset.value = slot.source.kind === 'audio' ? (slot.stem?.offset ?? 0) : 0;
      pulseTrack = hasContent && f ? f.pulseTrack() : null;
      // Live capture: analysis trails the audio a little, so the swell reads the newest slice.
      if (f && slot.source.kind === 'live' && performance.now() - f.liveHeadAt < 500) {
        const lag = frame.songTime - f.liveHead;
        if (lag > 0 && lag < 0.4) swellAt = frame.playheadView - lag;
      }
    }

    u.uViewStart.value = frame.viewStart;
    u.uViewSpan.value = frame.viewSpan;
    u.uLoopDur.value = frame.loopDur;
    u.uPlayhead.value = frame.playheadView;
    u.uSwellAt.value = swellAt;
    // Empty sheets: no playhead, no played/unplayed step — just a dim procedural surface.
    u.uReveal.value = hasContent ? frame.reveal : -1e6;
    u.uCursor.value = hasContent ? 1 : 0;
    u.uFuture.value = st.futureLevel;
    u.uViewPitch.value.set(pitchMin, pitchSpan);
    u.uSize.value.set(W, D);
    u.uStep.value = 1 / segX;
    u.uBlur.value = Math.max(0.05, (frame.viewSpan * 1.4) / segX);
    u.uAmbientTime.value = frame.ambient[index];

    let relief = st.terrainScale * v.displacement;
    if (isAudio && audioField) {
      const target = audioField.reliefGain;
      gainRef.current = s.rendering ? target : gainRef.current + (target - gainRef.current) * (1 - Math.exp(-Math.min(dt, 0.1) * 2));
      relief *= gainRef.current;
    }
    u.uRelief.value = 0.8 * relief;
    u.uSwell.value = 0.32 * relief * st.animation;
    u.uRipple.value = 0.2 * st.terrainScale * st.animation;
    u.uAmbient.value = 0.06 * st.animation;
    u.uGridX.value = Math.round(96 * st.gridDensity);
    u.uGridZ.value = Math.round(64 * st.gridDensity);
    u.uContour.value = v.contour * 14;
    u.uIntensity.value = v.intensity;
    u.uGlow.value = v.glow;
    u.uFogDensity.value = fogDensity;

    let n = 0;
    if (pulseTrack) {
      const offset = isAudio ? (u.uTexOffset.value as number) : 0;
      n = writePulses(
        pulseTrack,
        {
          mode: frame.mode,
          viewStart: frame.viewStart - offset,
          viewSpan: frame.viewSpan,
          songTime: frame.songTime - offset,
          virtualTime: frame.virtualTime - offset,
          loopDuration: engine.isLooping() ? frame.duration : 0,
          wrapped: frame.wrapped,
          pitchMin,
          pitchSpan,
        },
        pulses,
        MAX_PULSES,
      );
      if (visible) {
        let e = 0;
        let hit = 0;
        for (let k = 0; k < n; k++) {
          const [age, amp] = [pulses[k * 4 + 2], pulses[k * 4 + 3]];
          e += amp * Math.exp(-age * 3);
          if (age >= 0) hit = Math.max(hit, amp * Math.exp(-age * 14));
        }
        frame.energyAcc += e * 0.12 * v.intensity;
        frame.hitAcc = Math.max(frame.hitAcc, hit * Math.min(1, v.intensity));
      }
    }
    u.uPulseCount.value = n;
  });

  return (
    <group ref={group} visible={visible}>
      {/* One render order for every sheet: three then sorts them by distance, whatever the arrangement. */}
      <mesh geometry={geometry} material={material} frustumCulled={false} renderOrder={1} />
      {vibe.style === 'solid' && vibe.sides && !closed && <SideWalls vibe={vibe} fogDensity={fogDensity} shape={shape} amount={amount} />}
      {vibe.brackets && !closed && <Brackets color={vibe.style === 'glow' ? color : vibe.text} shape={shape} amount={amount} />}
      <SheetLabel index={index} position={labelAt} />
      {sparks && <Sparks terrain={material} color={color} />}
    </group>
  );
}

export function TerrainStack() {
  const count = useSessionStore((s) => s.settings.layerCount);
  return (
    <group>
      {Array.from({ length: count }, (_, i) => (
        <TerrainLayer key={i} index={i} />
      ))}
    </group>
  );
}
