import type { HostInfo } from '../bridge/protocol';

/**
 * The single clock behind every visual. TIDAL makes no sound, so this is pure time-keeping:
 *
 * - While the DAW plays (and "Follow DAW" is on), song time is the host's position, as reported
 *   with each audio block and extrapolated between packets. It is corrected to what is audible
 *   (one block of output latency), and small jitter is smoothed while real jumps (seek, loop)
 *   snap at once.
 * - Otherwise the internal transport runs, as in TIDAL 4: play, pause, seek, loop and speed — handy
 *   for previewing while the DAW is stopped.
 * - Offline video renders set the time frame by frame (manual time).
 *
 * Song position in the internal transport is `anchorT + (now − anchorPerf) × rate`, in "virtual"
 * time that grows across loop passes (song time = virtual mod duration).
 */
export class PlaybackEngine {
  private duration = 1;
  private playing = false;
  private loop = true;
  private rate = 1;
  private anchorT = 0;
  private anchorPerf = 0;
  private manualTime: number | null = null;

  private followHost = true;
  private host: HostInfo | null = null;
  private hostReceived = 0;
  private hostRunning = false;
  private hostAnchorT = 0;
  private hostAnchorPerf = 0;
  /** The host's position while stopped, last time it was followed. */
  private hostStoppedAt: number | null = null;
  private listeners = new Set<() => void>();

  private now() {
    return performance.now();
  }

  // ---------------------------------------------------------------------------------- host time

  /** A transport report from the plug-in (every UI poll). */
  onHost(info: HostInfo, receivedAt = this.now()) {
    this.host = info;
    this.hostReceived = receivedAt;
    const running = this.followHost && info.valid && info.playing && info.age >= 0 && info.age < 1000;

    if (running) {
      const measured = this.measuredHostTime(receivedAt);
      const predicted = this.hostAnchorT + (receivedAt - this.hostAnchorPerf) / 1000;
      if (!this.hostRunning || Math.abs(measured - predicted) > 0.15) {
        this.hostAnchorT = measured; // a jump: follow it at once
      } else {
        this.hostAnchorT = predicted + (measured - predicted) * 0.15; // jitter: ease toward it
      }
      this.hostAnchorPerf = receivedAt;
    }

    if (running !== this.hostRunning) {
      this.hostRunning = running;
      if (running) {
        this.playing = false; // the DAW drives
      } else {
        // The DAW stopped: stay where it stopped, ready for the internal transport.
        this.anchorT = this.clampSong(this.lastHostTime());
        this.playing = false;
        this.hostStoppedAt = info.time;
      }
      this.emit();
      return;
    }

    // Stopped DAW: moving its playhead moves TIDAL's (unless TIDAL's own transport is playing).
    if (!running && this.followHost && info.valid && !this.playing && this.manualTime === null) {
      if (this.hostStoppedAt === null || Math.abs(info.time - this.hostStoppedAt) > 1e-3) {
        this.hostStoppedAt = info.time;
        this.anchorT = this.clampSong(info.time);
        this.anchorPerf = receivedAt;
        this.emit();
      }
    }
  }

  private measuredHostTime(at: number) {
    const h = this.host!;
    const latency = h.sampleRate > 0 ? Math.min(0.1, Math.max(0, h.blockSize / h.sampleRate)) : 0;
    return h.time + (h.age + (at - this.hostReceived)) / 1000 - latency;
  }

  private lastHostTime() {
    if (!this.host) return this.anchorT;
    return this.hostRunning ? this.hostAnchorT + (this.now() - this.hostAnchorPerf) / 1000 : this.host.time;
  }

  /** True while the DAW's transport drives the visuals. */
  isHostDriven() {
    if (!this.hostRunning || this.manualTime !== null) return false;
    // No report for a long while (the plug-in is gone): fall back to the internal clock.
    return this.now() - this.hostReceived < 5000;
  }

  getHost(): HostInfo | null {
    return this.host;
  }

  setFollowHost(follow: boolean) {
    if (follow === this.followHost) return;
    const t = this.getVirtualTime();
    this.followHost = follow;
    if (!follow && this.hostRunning) {
      this.hostRunning = false;
      this.anchorT = this.clampSong(t);
      this.playing = false;
    }
    if (this.host) this.onHost(this.host, this.hostReceived);
    this.emit();
  }

  isFollowingHost() {
    return this.followHost;
  }

  // ------------------------------------------------------------------------------- song time

  /** Offline video render: the song position is set frame by frame (null returns to the clocks). */
  setManualTime(t: number | null) {
    this.manualTime = t;
  }

  isManual() {
    return this.manualTime !== null;
  }

  /** Unwrapped song position (grows across internal loop passes). */
  getVirtualTime(): number {
    if (this.manualTime !== null) return this.manualTime;
    if (this.isHostDriven()) return Math.max(0, this.hostAnchorT + (this.now() - this.hostAnchorPerf) / 1000);
    if (!this.playing) return this.anchorT;
    return Math.max(this.anchorT, this.anchorT + ((this.now() - this.anchorPerf) / 1000) * this.rate);
  }

  /** Song position in [0, duration]. */
  getTime(): number {
    const T = this.getVirtualTime();
    if (this.isLooping()) return T % this.duration;
    return Math.min(T, this.duration);
  }

  getDuration() {
    return this.duration;
  }
  isPlaying() {
    return this.manualTime !== null || this.isHostDriven() || this.playing;
  }
  /** The internal transport is running (not the DAW). */
  isInternalPlaying() {
    return this.playing && !this.isHostDriven();
  }
  getRate() {
    return this.manualTime !== null || this.isHostDriven() ? 1 : this.rate;
  }
  /** Internal looping applies only to the internal transport; the DAW loops by itself. */
  isLooping() {
    return this.loop && this.manualTime === null && !this.isHostDriven();
  }
  getLoopSetting() {
    return this.loop;
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  private emit() {
    for (const fn of this.listeners) fn();
  }

  private clampSong(t: number) {
    return Math.min(Math.max(0, t), this.duration);
  }

  // ------------------------------------------------------------------------ internal transport

  play() {
    if (this.isHostDriven() || this.playing) return;
    if (!this.loop && this.anchorT >= this.duration - 0.01) this.anchorT = 0;
    this.playing = true;
    this.anchorPerf = this.now();
    this.emit();
  }

  pause() {
    if (!this.playing) return;
    this.anchorT = this.getVirtualTime();
    this.playing = false;
    this.emit();
  }

  toggle() {
    if (this.playing) this.pause();
    else this.play();
  }

  stop() {
    this.playing = false;
    this.anchorT = 0;
    this.emit();
  }

  seek(songTime: number) {
    if (this.isHostDriven()) return; // the DAW owns the position while it plays
    this.anchorT = this.clampSong(songTime);
    this.anchorPerf = this.now();
    this.emit();
  }

  setRate(rate: number) {
    if (rate === this.rate) return;
    const t = this.getVirtualTime();
    this.rate = rate;
    this.anchorT = t;
    this.anchorPerf = this.now();
  }

  setLoop(loop: boolean) {
    if (loop === this.loop) return;
    // Keep the visible position: drop whole passes from the unwrapped clock.
    const T = this.getVirtualTime();
    if (!loop && T >= this.duration) {
      this.anchorT = T % this.duration;
      this.anchorPerf = this.now();
    }
    this.loop = loop;
    this.emit();
  }

  /** The song's length changed; keeps the internal position (clamped). */
  setDuration(duration: number) {
    const t = this.getTime();
    this.duration = Math.max(0.5, duration);
    if (!this.isHostDriven()) {
      this.anchorT = Math.min(t, this.duration);
      this.anchorPerf = this.now();
    }
    this.emit();
  }

  /** Called every animation frame to stop at the end of a non-looping internal pass. */
  update() {
    if (this.manualTime !== null || !this.playing) return;
    if (!this.loop && this.getVirtualTime() >= this.duration) {
      this.anchorT = this.duration;
      this.playing = false;
      this.emit();
    }
  }

  configure(opts: { loop: boolean; rate: number; followHost: boolean }) {
    this.loop = opts.loop;
    this.rate = opts.rate;
    this.followHost = opts.followHost;
  }
}

export const engine = new PlaybackEngine();
