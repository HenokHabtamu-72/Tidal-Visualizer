import type { ViewMode } from '../../types';
import { MAX_LAYERS } from '../../types';

/** Where the playhead sits inside the scrolling window view (fraction of the sheet width). */
export const CURSOR_FRACTION = 0.38;
/** With only live audio on screen there is nothing ahead to show: the playhead moves right. */
export const LIVE_CURSOR_FRACTION = 0.8;

/**
 * Per-frame view state shared by every terrain sheet and environment effect.
 * Written once per frame by the scene's FrameDriver (before anything else renders).
 */
export const frame = {
  virtualTime: 0,
  songTime: 0,
  duration: 1,
  playing: false,
  wrapped: false,
  mode: 'full' as ViewMode,
  viewStart: 0,
  viewSpan: 1,
  /** Playhead in the view's time base (song time in full view, unwrapped time in window view). */
  playheadView: 0,
  /** > 0 when the shader should wrap sample time (window view while looping). */
  loopDur: 0,
  /** Smoothed playhead driving the "revealed terrain" mask. */
  reveal: 0,
  ambient: new Array<number>(MAX_LAYERS).fill(0),
  /** Smoothed musical energy (sum of recent onsets), used by lights and particles. */
  energy: 0,
  energyAcc: 0,
  elapsed: 0,
  /** Beats since song time 0 at the timeline tempo (see lib/audio/rhythm). */
  beat: 0,
  /** Bass level now, 0–~1.2 (the master's low end, your audio file's, or the MIDI's low notes). */
  bass: 0,
  /** Playhead position inside the window view (eases between CURSOR_FRACTION and LIVE_CURSOR_FRACTION). */
  cursor: CURSOR_FRACTION,
  /** The latest hit (onset) on any visible layer: jumps to its strength, decays within ~0.2 s. */
  hit: 0,
  /** Gathered by the sheets during a frame; becomes `hit` on the next one. */
  hitAcc: 0,
  /** 1 at a drop, easing out over ~1.5 s (see lib/visualization/musicEvents). */
  drop: 0,
  /** Rises over the 4 s before a drop. */
  build: 0,
};

export interface FrameInput {
  virtualTime: number;
  duration: number;
  loop: boolean;
  playing: boolean;
  rate: number;
  mode: ViewMode;
  windowSeconds: number;
  motion: number[];
  /** Target playhead position in the window view. */
  cursor?: number;
}

let viewCenter = 0;
let revealPos = 0;
let fullSpan = 0;

/** Jumps the view straight to a time (no glide), e.g. before the first frame of a video render. */
export function snapViewTo(T: number): void {
  viewCenter = T;
  revealPos = T;
  fullSpan = 0;
  frame.cursor = cursorTarget;
}

let cursorTarget = CURSOR_FRACTION;

/** Tracks a target exactly during normal playback, but glides smoothly across seeks, stops and loop wraps. */
function follow(current: number, target: number, dt: number, advance: number): number {
  if (Math.abs(target - (current + advance)) < 0.08) return target;
  return target + (current - target) * Math.exp(-dt * 7);
}

export function advanceFrame(dt: number, input: FrameInput): void {
  const D = Math.max(0.5, input.duration);
  const T = input.virtualTime;
  const songTime = input.loop ? ((T % D) + D) % D : Math.min(T, D);
  const advance = input.playing ? dt * input.rate : 0;

  frame.virtualTime = T;
  frame.songTime = songTime;
  frame.duration = D;
  frame.playing = input.playing;
  frame.wrapped = input.loop && T >= D;
  frame.mode = input.mode;
  frame.elapsed += dt;
  cursorTarget = input.cursor ?? CURSOR_FRACTION;
  frame.cursor += (cursorTarget - frame.cursor) * (1 - Math.exp(-dt * 3));

  if (input.mode === 'full') {
    // A growing song (live capture) widens the view smoothly instead of jumping.
    fullSpan = fullSpan <= 0 ? D : fullSpan + (D - fullSpan) * (1 - Math.exp(-dt * 4));
    if (Math.abs(fullSpan - D) < 1e-3) fullSpan = D;
    frame.viewStart = 0;
    frame.viewSpan = fullSpan;
    frame.playheadView = songTime;
    frame.loopDur = 0;
    revealPos = follow(revealPos, songTime, dt, advance);
    viewCenter = T;
  } else {
    const span = Math.min(input.windowSeconds, Math.max(D, 4));
    viewCenter = follow(viewCenter, T, dt, advance);
    frame.viewSpan = span;
    frame.viewStart = viewCenter - span * frame.cursor;
    frame.playheadView = T;
    frame.loopDur = input.loop ? D : 0;
    revealPos = follow(revealPos, T, dt, advance);
  }
  frame.reveal = revealPos;

  for (let i = 0; i < MAX_LAYERS; i++) frame.ambient[i] += dt * input.motion[i];
  frame.energy += (Math.min(1.5, frame.energyAcc) - frame.energy) * (1 - Math.exp(-dt * 6));
  frame.energyAcc = 0;
}
