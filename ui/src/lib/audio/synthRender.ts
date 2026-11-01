import type { NoteTrack, SynthKind } from '../../types';

/**
 * The four synth voices of TIDAL 4 (FM piano, wide pad, pluck, filtered bass) plus their reverb
 * and limiter, rendered offline for a video soundtrack. Built on OfflineAudioContext only: the
 * plug-in never opens an audio device or makes sound of its own.
 */

const RATE = 48000;
const midiToFreq = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
const dbToGain = (db: number) => Math.pow(10, db / 20);

interface Env {
  a: number;
  d: number;
  s: number;
  r: number;
}

/** Linear attack, exponential decay to sustain, exponential release after the note ends. */
function envelope(param: AudioParam, t0: number, dur: number, peak: number, e: Env, base = 0) {
  const end = t0 + Math.max(dur, e.a);
  param.setValueAtTime(base, t0);
  param.linearRampToValueAtTime(peak, t0 + e.a);
  param.setTargetAtTime(base + (peak - base) * e.s, t0 + e.a, Math.max(0.001, e.d / 4));
  param.setTargetAtTime(base, end, Math.max(0.001, e.r / 4));
  return end + e.r * 1.5;
}

function voice(ctx: OfflineAudioContext, out: AudioNode, kind: SynthKind, pitch: number, t0: number, dur: number, velocity: number) {
  const f = midiToFreq(pitch);
  const vel = 0.25 + 0.75 * velocity;
  const amp = ctx.createGain();
  amp.gain.value = 0;
  amp.connect(out);
  const oscillators: OscillatorNode[] = [];
  let stopAt = t0 + dur;

  switch (kind) {
    case 'piano': {
      // FM: harmonicity 3, modulation index 6.
      const carrier = ctx.createOscillator();
      carrier.frequency.value = f;
      const mod = ctx.createOscillator();
      mod.frequency.value = f * 3;
      const depth = ctx.createGain();
      depth.gain.value = 0;
      mod.connect(depth).connect(carrier.frequency);
      envelope(depth.gain, t0, dur, f * 6, { a: 0.002, d: 0.6, s: 0.05, r: 0.8 });
      carrier.connect(amp);
      stopAt = envelope(amp.gain, t0, dur, dbToGain(-11) * vel, { a: 0.004, d: 1.4, s: 0.12, r: 1.1 });
      oscillators.push(carrier, mod);
      break;
    }
    case 'pad': {
      for (const cents of [-11, 0, 11]) {
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.value = f;
        osc.detune.value = cents;
        const g = ctx.createGain();
        g.gain.value = 1 / 3;
        osc.connect(g).connect(amp);
        oscillators.push(osc);
      }
      stopAt = envelope(amp.gain, t0, dur, dbToGain(-17) * vel, { a: 0.45, d: 0.6, s: 0.75, r: 2.4 });
      break;
    }
    case 'pluck': {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = f;
      osc.connect(amp);
      oscillators.push(osc);
      stopAt = envelope(amp.gain, t0, dur, dbToGain(-11) * vel, { a: 0.002, d: 0.32, s: 0, r: 0.35 });
      break;
    }
    case 'bass': {
      // Saw through a 24 dB/oct low-pass whose cutoff sweeps from 110 Hz up 2.8 octaves.
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = f;
      const lp1 = ctx.createBiquadFilter();
      const lp2 = ctx.createBiquadFilter();
      lp1.type = lp2.type = 'lowpass';
      lp1.Q.value = 1.5;
      lp2.Q.value = 0.7;
      envelope(lp1.frequency, t0, dur, 110 * Math.pow(2, 2.8), { a: 0.004, d: 0.25, s: 0.35, r: 0.6 }, 110);
      envelope(lp2.frequency, t0, dur, 110 * Math.pow(2, 2.8), { a: 0.004, d: 0.25, s: 0.35, r: 0.6 }, 110);
      osc.connect(lp1).connect(lp2).connect(amp);
      oscillators.push(osc);
      stopAt = envelope(amp.gain, t0, dur, dbToGain(-13) * vel, { a: 0.008, d: 0.35, s: 0.55, r: 0.5 });
      break;
    }
  }

  for (const osc of oscillators) {
    osc.start(t0);
    osc.stop(stopAt);
  }
}

/** A decaying stereo noise burst: the reverb's impulse response (4.5 s decay, 20 ms pre-delay). */
function impulse(ctx: OfflineAudioContext, decay = 4.5, preDelay = 0.02): AudioBuffer {
  const length = Math.ceil((decay + preDelay) * ctx.sampleRate);
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  const start = Math.floor(preDelay * ctx.sampleRate);
  let seed = 1234567;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let c = 0; c < 2; c++) {
    const data = buffer.getChannelData(c);
    for (let i = start; i < length; i++) {
      const t = (i - start) / ctx.sampleRate;
      data[i] = (random() * 2 - 1) * Math.exp((-6.9 * t) / decay);
    }
  }
  return buffer;
}

/** Renders every (unmuted) layer's notes with its synth voice; normalised to −1 dBFS peak. */
export async function renderSynthsOffline(tracks: (NoteTrack | null)[], kinds: SynthKind[], muted: boolean[], duration: number): Promise<AudioBuffer> {
  const ctx = new OfflineAudioContext(2, Math.max(1, Math.ceil(duration * RATE)), RATE);
  const input = ctx.createGain();
  const dry = ctx.createGain();
  const wet = ctx.createGain();
  const reverb = ctx.createConvolver();
  const limiter = ctx.createDynamicsCompressor();
  dry.gain.value = 0.8;
  wet.gain.value = 0.3;
  reverb.buffer = impulse(ctx);
  limiter.threshold.value = -1;
  limiter.knee.value = 0;
  limiter.ratio.value = 20;
  limiter.attack.value = 0.003;
  limiter.release.value = 0.25;
  input.connect(dry).connect(limiter);
  input.connect(reverb).connect(wet).connect(limiter);
  limiter.connect(ctx.destination);

  tracks.forEach((track, i) => {
    if (!track || muted[i]) return;
    for (let n = 0; n < track.count; n++) {
      if (track.start[n] >= duration) break;
      voice(ctx, input, kinds[i] ?? 'piano', track.pitch[n], track.start[n], Math.max(0.04, track.end[n] - track.start[n]), track.velocity[n]);
    }
  });

  const buffer = await ctx.startRendering();
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c));
  let peak = 0;
  for (const ch of channels) for (let i = 0; i < ch.length; i++) peak = Math.max(peak, Math.abs(ch[i]));
  if (peak > 1e-4) {
    const gain = 0.89 / peak;
    for (const ch of channels) for (let i = 0; i < ch.length; i++) ch[i] *= gain;
  }
  return buffer;
}
