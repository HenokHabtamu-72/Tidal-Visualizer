import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Uniform, Vector2 } from 'three';
import { Bloom, BrightnessContrast, ChromaticAberration, EffectComposer, Glitch, HueSaturation, Noise, Scanline, ToneMapping, Vignette } from '@react-three/postprocessing';
import { BlendFunction, Effect, GlitchMode, ToneMappingMode } from 'postprocessing';
import type { BloomEffect, BrightnessContrastEffect, ChromaticAberrationEffect, GlitchEffect, HueSaturationEffect, NoiseEffect, ScanlineEffect } from 'postprocessing';
import { frame } from '../../lib/visualization/viewState';
import { QUALITY, qualityLevel, useSessionStore, useVibe } from '../../store/sessionStore';
import type { MirrorMode } from '../../store/sessionStore';

/**
 * Post effects. The look (bloom, vignette, tone) comes from the vibe; the music drives the rest:
 * every hit can flash and split the colours, every drop punches, glitches and shifts the hue. All of
 * it reads song-time signals (frame.hit, frame.drop, frame.build), so a render matches playback.
 */

const MIRRORS: Record<MirrorMode, number> = { off: 0, x: 1, y: 2, xy: 3 };

/** Kaleidoscope and mirror: folds the frame's coordinates before anything samples it. */
class KaleidoEffect extends Effect {
  constructor() {
    super(
      'KaleidoEffect',
      /* glsl */ `
      uniform float segments;
      uniform float mirror;
      uniform float spin;
      void mainUv(inout vec2 uv) {
        vec2 p = uv - 0.5;
        if (mirror > 0.5 && (mirror < 1.5 || mirror > 2.5)) p.x = -abs(p.x);
        if (mirror > 1.5) p.y = abs(p.y);
        if (segments > 1.5) {
          p.x *= aspect;
          float r = length(p);
          float seg = 6.28318530718 / segments;
          float a = mod(atan(p.y, p.x) + spin, seg);
          a = abs(a - 0.5 * seg);
          p = vec2(cos(a), sin(a)) * r;
          p.x /= aspect;
        }
        uv = p + 0.5;
      }
      void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
        outputColor = inputColor;
      }`,
      {
        uniforms: new Map<string, Uniform>([
          ['segments', new Uniform(0)],
          ['mirror', new Uniform(0)],
          ['spin', new Uniform(0)],
        ]),
      },
    );
  }
}

export function PostFx() {
  const bloomLevel = useSessionStore((s) => s.settings.bloom);
  const level = useSessionStore(qualityLevel);
  const vibe = useVibe();
  const st = useSessionStore((s) => s.settings);
  const kaleidoOn = st.fxKaleido > 1 || st.fxMirror !== 'off';
  const kaleido = useMemo(() => new KaleidoEffect(), []);

  const bloom = useRef<BloomEffect>(null);
  const grade = useRef<BrightnessContrastEffect>(null);
  const hue = useRef<HueSaturationEffect>(null);
  const split = useRef<ChromaticAberrationEffect>(null);
  const glitch = useRef<GlitchEffect>(null);
  const grain = useRef<NoiseEffect>(null);
  const lines = useRef<ScanlineEffect>(null);
  const splitOffset = useMemo(() => new Vector2(0, 0), []);
  const glitchStrength = useMemo(() => new Vector2(0.15, 0.45), []);
  const glitchDelay = useMemo(() => new Vector2(0.4, 1.2), []);
  const glitchDuration = useMemo(() => new Vector2(0.08, 0.25), []);
  const baseBloom = bloomLevel * 0.9 * vibe.bloom;

  // Before the composer renders (priority 1).
  useFrame(() => {
    const s = useSessionStore.getState().settings;
    const hit = frame.hit;
    const drop = frame.drop;
    const daylight = vibe.daylight;
    if (bloom.current) bloom.current.intensity = baseBloom * (1 + 1.4 * s.fxFlash * hit + 2.2 * s.fxDrop * drop);
    if (grade.current) {
      // Daylight scenes flash less: they start bright.
      const k = daylight ? 0.45 : 1;
      grade.current.brightness = k * (0.07 * s.fxFlash * hit + 0.16 * s.fxDrop * drop * drop);
      grade.current.contrast = 0.08 * s.fxDrop * drop;
    }
    if (hue.current) {
      // Drift slowly round the wheel; drops kick it a sixth of a turn.
      const turn = s.fxHue * (frame.songTime * 0.035 + 0.35 * drop);
      hue.current.hue = ((((turn % 1) + 1) % 1) * 2 - 1) * Math.PI * Math.min(1, s.fxHue * 4);
      hue.current.saturation = s.fxHue * 0.12 + 0.15 * s.fxDrop * drop;
    }
    if (split.current) {
      const amount = s.fxSplit * (0.0009 + 0.0065 * hit + 0.008 * drop);
      splitOffset.set(amount, amount * 0.55);
      split.current.offset = splitOffset;
    }
    if (glitch.current) glitch.current.mode = s.fxGlitch > 0 && (drop > 0.35 || hit > 0.97) ? GlitchMode.CONSTANT_MILD : GlitchMode.DISABLED;
    if (grain.current) grain.current.blendMode.opacity.value = 0.55 * s.fxGrain;
    if (lines.current) lines.current.blendMode.opacity.value = 0.42 * s.fxScanlines;
    if (kaleidoOn) {
      const u = kaleido.uniforms;
      u.get('segments')!.value = s.fxKaleido;
      u.get('mirror')!.value = MIRRORS[s.fxMirror];
      u.get('spin')!.value = frame.songTime * 0.06 + 0.25 * drop;
    }
  }, 0);

  return (
    <EffectComposer multisampling={QUALITY[level].msaa} enableNormalPass={false}>
      {kaleidoOn ? <primitive object={kaleido} /> : <></>}
      <Bloom ref={bloom} mipmapBlur intensity={baseBloom} luminanceThreshold={0.26} luminanceSmoothing={0.4} radius={0.75} levels={QUALITY[level].bloomLevels} />
      <BrightnessContrast ref={grade} brightness={0} contrast={0} />
      {st.fxHue > 0 ? <HueSaturation ref={hue} hue={0} saturation={0} /> : <></>}
      <Vignette offset={0.22} darkness={vibe.vignette} />
      {/* Filmic for night scenes; neutral keeps paper and daylight colours true. */}
      <ToneMapping mode={vibe.daylight ? ToneMappingMode.NEUTRAL : ToneMappingMode.ACES_FILMIC} />
      {st.fxSplit > 0 ? <ChromaticAberration ref={split} offset={splitOffset} radialModulation modulationOffset={0.2} /> : <></>}
      {st.fxGlitch > 0 ? (
        <Glitch ref={glitch} delay={glitchDelay} duration={glitchDuration} strength={glitchStrength} ratio={0.75} mode={GlitchMode.DISABLED} />
      ) : (
        <></>
      )}
      {st.fxGrain > 0 ? <Noise ref={grain} premultiply blendFunction={BlendFunction.OVERLAY} opacity={0} /> : <></>}
      {st.fxScanlines > 0 ? <Scanline ref={lines} density={1.6} opacity={0} /> : <></>}
    </EffectComposer>
  );
}
