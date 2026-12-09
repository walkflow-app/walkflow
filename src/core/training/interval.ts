// What the training view shows while a workout with steps runs: a strip of the steps (width = duration, height = speed)
// and the next ones. Pure data here so it can be tested; src/ui/workouts/interval-ui.ts draws it. Display only.

import type { ProgramProgress, ProgramStep } from './program';
import { doneIn, type ResumeFrom } from './resume';

export interface StepBar {
  /** Share of the whole workout, the widths add up to 1 */
  width: number;
  /** Speed relative to the fastest step, at least MIN_HEIGHT */
  height: number;
}

const MIN_HEIGHT = 0.15;
/** A step of 0 s or a few metres still gets a visible sliver */
const MIN_SECONDS = 1;

/** Seconds a step takes; a distance step at its own speed (the belt is capped, so this is an estimate) */
function stepSeconds(s: ProgramStep): number {
  const sec = s.sec !== undefined ? s.sec : s.speed > 0 ? s.meters / (s.speed / 3.6) : 0;
  return Math.max(MIN_SECONDS, sec);
}

export function stepBars(steps: readonly ProgramStep[]): StepBar[] {
  if (!steps.length) return [];
  const seconds = steps.map(stepSeconds);
  const total = seconds.reduce((a, b) => a + b, 0);
  const fastest = Math.max(...steps.map(s => s.speed), 0.1);
  return steps.map((s, i) => ({ width: seconds[i]! / total, height: Math.max(MIN_HEIGHT, s.speed / fastest) }));
}

/** The steps after `index` (-1 = before the first), at most `count` */
export function upcoming(steps: readonly ProgramStep[], index: number, count: number): ProgramStep[] {
  return steps.slice(index + 1, index + 1 + count);
}

/** The count of a timed step is in its last seconds: the panel blinks it red */
const ENDING_SOON_SECONDS = 10;

export function endingSoon(left: { sec: number } | { meters: number } | null): boolean {
  return left !== null && 'sec' in left && left.sec <= ENDING_SOON_SECONDS;
}

/** Where a run is in the steps as they were chosen: the step, and the share of it that is done (0..1) */
export interface WorkoutPosition { index: number; share: number }

const clamp01 = (v: number) => (Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0);
const lengthOf = (s: ProgramStep) => (s.sec !== undefined ? s.sec : s.meters);

/**
 * The position of a run in `original`, the steps as they were chosen. A resumed run is given what is left (its first step is the
 * rest of the step that was cut), so `base`, where the run before it ended, shifts it back: step numbers and shares are those of
 * the original steps. Display only.
 */
export function workoutPosition(original: readonly ProgramStep[], base: ResumeFrom | null, p: ProgramProgress): WorkoutPosition {
  if (!original.length) return { index: -1, share: 0 };
  const last = original.length - 1;
  const at = (index: number, doneNow: number, prior: number): WorkoutPosition => {
    const i = Math.min(index, last);
    const len = lengthOf(original[i]!);
    return { index: i, share: len > 0 ? clamp01((prior + doneNow) / len) : 0 };
  };
  if (p.index < 0 || !p.left) {
    if (!base) return { index: -1, share: 0 };
    const i = Math.min(base.index, last);
    return at(i, 0, doneIn(original[i]!, base.done));
  }
  const step = p.steps[p.index];
  if (!step) return { index: -1, share: 0 };
  const left = p.left;
  const doneNow = step.sec !== undefined ? step.sec - ('sec' in left ? left.sec : step.sec) : step.meters - ('meters' in left ? left.meters : step.meters);
  const index = base ? base.index + p.index : p.index;
  const prior = base && p.index === 0 && index <= last ? doneIn(original[index]!, base.done) : 0;
  return at(index, doneNow, prior);
}

/** How far along the width of the blocks a position is, 0..1 (the blocks are as wide as stepBars says) */
export function traceX(original: readonly ProgramStep[], pos: WorkoutPosition): number {
  const bars = stepBars(original);
  if (!bars.length || pos.index < 0) return 0;
  const before = bars.slice(0, pos.index).reduce((a, b) => a + b.width, 0);
  const own = bars[pos.index]?.width ?? 0;
  return clamp01(before + own * clamp01(pos.share));
}

/** A point of the walked line: x along the width of the blocks (0..1), y in the strip; `gap` starts a new stretch (after a pause) */
export interface TracePoint { x: number; y: number; gap?: boolean }

/** The walked line as an SVG path: one stretch from point to point, a new one wherever a point says `gap` */
export function tracePath(points: readonly TracePoint[], width: number): string {
  return points.map((p, i) => `${i === 0 || p.gap ? 'M' : 'L'}${(p.x * width).toFixed(1)},${p.y.toFixed(1)}`).join(' ');
}

/** Seconds left of the whole workout; null unless every step is timed (a distance step cannot be told in seconds) */
export function timeLeftTotal(original: readonly ProgramStep[], p: ProgramProgress): number | null {
  if (!original.length || !original.every(s => s.sec !== undefined)) return null;
  const rest = (from: number) => p.steps.slice(from).reduce((a, s) => a + (s.sec ?? 0), 0);
  if (p.index < 0) return rest(0);
  if (!p.left || !('sec' in p.left)) return null;
  return Math.max(0, p.left.sec) + rest(p.index + 1);
}
