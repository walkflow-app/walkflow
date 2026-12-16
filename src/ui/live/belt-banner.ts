// The banner over the live figures: green while the belt gets ready to start (and fading out), red while it stops (and
// getting stronger), a grey "not connected" overlay without a connection. Display only: nothing here sends anything or
// holds anything back, it follows the belt phase of the treadmill (ftms-treadmill: state.belt), the measured speed and, for a stop at
// the treadmill itself, the treadmill's Post-Workout hint (Training Status 0f). No DOM.

import { MOVING_KMH, STANDING_KMH, START_MS, STOP_MAX_MS } from 'ftms-treadmill';

export { START_MS } from 'ftms-treadmill';

/** The start banner stays at least this long, also when the belt already reports a speed (about the countdown) */
export const START_MIN_MS = 3000;
/** How long the red stays after the belt stands */
export const STOP_HOLD_MS = 3000;
/** A stop that a hint started counts as a hint without a stop while the red is below this: the belt has not slowed down */
const HINT_FALL = 0.05;

type BannerKind = 'none' | 'start' | 'stopping' | 'stopped' | 'offline';
export interface BannerState {
  kind: BannerKind;
  /** 0 (not to be seen) to 1 (full colour) */
  opacity: number;
}

const NONE: BannerState = { kind: 'none', opacity: 0 };
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

export class BeltBanner {
  private isConnected = false;
  private speedNow: number | undefined;
  private startAt: number | null = null;
  /** The belt reported a speed during the start's minimum time */
  private moving = false;
  private stop: { at: number; from: number; strongest: number; standingAt: number | null; byHint: boolean } | null = null;

  setConnected(connected: boolean): void {
    this.isConnected = connected;
    if (!connected) { this.startAt = null; this.stop = null; this.speedNow = undefined; }
  }

  /** A start was sent: the treadmill counts down now */
  startRequested(nowMs: number): void {
    this.stop = null;
    this.startAt = nowMs;
    this.moving = false;
  }

  /** A stop or pause was sent, or the treadmill says it stopped. Nothing to show if the belt does not move. */
  stopRequested(nowMs: number): void {
    // A stop that is under way keeps its banner; one that only a hint started and that the belt did not follow (it went on, or
    // faster) starts anew from the speed the belt has now, so a later real stop gets all its time and its colour
    if (this.stop && !this.hintWithoutFall(this.stop)) return;
    this.startAt = null;
    this.stop = null;
    const v = this.speedNow;
    if (v === undefined || v < STANDING_KMH) return;
    this.stop = { at: nowMs, from: v, strongest: 0, standingAt: null, byHint: false };
  }

  private hintWithoutFall(s: { strongest: number; standingAt: number | null; byHint: boolean }): boolean {
    return s.byHint && s.strongest < HINT_FALL && s.standingAt === null;
  }

  /**
   * The treadmill hints at a stop (Training Status "Post-Workout"). At the treadmill's own Stop it comes with the first
   * slowing, 4 to 8 s before the report that the belt stopped, and no phase changes by it (ftms-treadmill). The banner starts
   * without colour and gets red with the speed falling, so a hint with a belt that goes on shows nothing (and a stop that comes
   * later starts it anew, see stopRequested). A start under way is left alone as long as the belt has not reported a speed: if a
   * hint comes during the countdown, the belt does not move yet. Once it moves (the start banner only stays for its minimum
   * time), the hint counts.
   */
  stopHinted(nowMs: number): void {
    if (this.startAt !== null && !this.moving) return;
    const had = this.stop !== null;
    this.stopRequested(nowMs);
    if (!had && this.stop) this.stop.byHint = true;
  }

  /** The measured speed of the belt in km/h */
  speed(kmh: number, nowMs: number): void {
    this.speedNow = kmh;
    // A treadmill can report the start speed before its countdown is over: the banner stays for START_MIN_MS at least
    if (this.startAt !== null && kmh >= MOVING_KMH) {
      if (nowMs - this.startAt >= START_MIN_MS) this.startAt = null;
      else this.moving = true;
    }
    const s = this.stop;
    if (s) {
      s.strongest = Math.max(s.strongest, clamp01(1 - kmh / s.from));
      if (kmh < STANDING_KMH && s.standingAt === null) s.standingAt = nowMs;
    }
  }

  state(nowMs: number): BannerState {
    if (!this.isConnected) return { kind: 'offline', opacity: 1 };
    if (this.startAt !== null) {
      // The belt moved earlier, while the minimum time was still running: end the banner when it is over
      if (this.moving && nowMs - this.startAt >= START_MIN_MS) { this.startAt = null; return NONE; }
      const left = 1 - (nowMs - this.startAt) / START_MS;
      if (left <= 0) { this.startAt = null; return NONE; }
      return { kind: 'start', opacity: clamp01(left) };
    }
    const s = this.stop;
    if (s) {
      if (s.standingAt !== null) {
        if (nowMs - s.standingAt >= STOP_HOLD_MS) { this.stop = null; return NONE; }
        return { kind: 'stopped', opacity: 1 };
      }
      if (nowMs - s.at >= STOP_MAX_MS) { this.stop = null; return NONE; }
      return { kind: 'stopping', opacity: s.strongest };
    }
    return NONE;
  }
}
