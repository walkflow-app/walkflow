import { describe, expect, it } from 'vitest';
import { endingSoon, stepBars, stepLeft, traceX, upcoming, workoutPosition, workoutView } from './interval';
import type { ProgramProgress, ProgramStep } from './program';

describe('stepBars', () => {
  it('is empty without steps', () => {
    expect(stepBars([])).toEqual([]);
  });

  it('gives each step a width by its duration and a height by its speed', () => {
    const bars = stepBars([{ sec: 60, speed: 2 }, { sec: 180, speed: 4 }]);
    expect(bars.map(b => b.width)).toEqual([0.25, 0.75]);
    expect(bars.map(b => b.height)).toEqual([0.5, 1]);
  });

  it('estimates a distance step at its own speed: 360 m at 3.6 km/h = 6 min', () => {
    const bars = stepBars([{ meters: 360, speed: 3.6 }, { sec: 360, speed: 3.6 }]);
    expect(bars[0]!.width).toBeCloseTo(0.5, 5);
  });

  it('widths add up to 1, and no step vanishes: a step of 0 s still gets a sliver', () => {
    const bars = stepBars([{ sec: 0, speed: 3 }, { sec: 100, speed: 3 }, { meters: 50, speed: 3 }]);
    expect(bars.reduce((s, b) => s + b.width, 0)).toBeCloseTo(1, 9);
    expect(bars.every(b => b.width > 0)).toBe(true);
  });

  it('keeps a very slow step visible in height', () => {
    const bars = stepBars([{ sec: 10, speed: 0.5 }, { sec: 10, speed: 20 }]);
    expect(bars[0]!.height).toBeGreaterThanOrEqual(0.15);
    expect(bars[1]!.height).toBe(1);
  });
});

describe('upcoming', () => {
  const steps = [{ sec: 1, speed: 1 }, { sec: 2, speed: 2 }, { sec: 3, speed: 3 }, { sec: 4, speed: 4 }, { sec: 5, speed: 5 }];

  it('lists the steps after the current one, at most the number asked for', () => {
    expect(upcoming(steps, 0, 3).map(s => s.speed)).toEqual([2, 3, 4]);
    expect(upcoming(steps, 3, 3).map(s => s.speed)).toEqual([5]);
  });

  it('is empty at the last step, and before the first one it starts from the beginning', () => {
    expect(upcoming(steps, 4, 3)).toEqual([]);
    expect(upcoming(steps, -1, 2).map(s => s.speed)).toEqual([1, 2]);
  });
});

describe('endingSoon', () => {
  it('is true for the last 10 seconds of a timed step, 0:10 included', () => {
    expect(endingSoon({ sec: 10 })).toBe(true);
    expect(endingSoon({ sec: 1 })).toBe(true);
    expect(endingSoon({ sec: 0 })).toBe(true);
  });

  it('is false before that', () => {
    expect(endingSoon({ sec: 11 })).toBe(false);
    expect(endingSoon({ sec: 600 })).toBe(false);
  });

  it('is false for a distance step, and when nothing is left to count', () => {
    expect(endingSoon({ meters: 5 })).toBe(false);
    expect(endingSoon(null)).toBe(false);
  });
});

const progress = (steps: ProgramStep[], index: number, left: ProgramProgress['left']): ProgramProgress =>
  ({ phase: 'running', steps, index, fraction: 0, left });

describe('workoutPosition: where the run is in the steps as they were chosen', () => {
  const steps: ProgramStep[] = [{ sec: 60, speed: 2 }, { sec: 120, speed: 4 }, { meters: 1000, speed: 3 }];

  it('is before the first step while the belt starts', () => {
    expect(workoutPosition(steps, null, progress(steps, -1, null))).toEqual({ index: -1, share: 0 });
  });

  it('is the share of a time step that is done, and of a distance step', () => {
    expect(workoutPosition(steps, null, progress(steps, 1, { sec: 30 }))).toEqual({ index: 1, share: 0.75 });
    expect(workoutPosition(steps, null, progress(steps, 2, { meters: 750 }))).toEqual({ index: 2, share: 0.25 });
  });

  it('a resumed run counts from the original steps: its first step is the rest of the step that was cut', () => {
    const base = { index: 0, done: { sec: 20 } };
    const rest: ProgramStep[] = [{ sec: 40, speed: 2 }, steps[1]!, steps[2]!];
    const a = workoutPosition(steps, base, progress(rest, 0, { sec: 10 }));
    expect(a.index).toBe(0);
    expect(a.share).toBeCloseTo(50 / 60, 9);
    expect(workoutPosition(steps, base, progress(rest, 1, { sec: 60 }))).toEqual({ index: 1, share: 0.5 });
    expect(workoutPosition(steps, base, progress(rest, 2, { meters: 1000 }))).toEqual({ index: 2, share: 0 });
  });

  it('a resumed run before its first step stands where the run before it ended', () => {
    const rest: ProgramStep[] = [{ sec: 100, speed: 4 }, steps[2]!];
    expect(workoutPosition(steps, { index: 1, done: { sec: 20 } }, progress(rest, -1, null))).toEqual({ index: 1, share: 20 / 120 });
  });

  it('stays inside the steps and between 0 and 1, whatever the numbers say', () => {
    expect(workoutPosition(steps, null, progress(steps, 0, { sec: 500 })).share).toBe(0);
    expect(workoutPosition(steps, null, progress(steps, 0, { sec: -5 })).share).toBe(1);
    expect(workoutPosition(steps, { index: 9, done: { sec: 1 } }, progress(steps, 0, { sec: 1 })).index).toBe(2);
    expect(workoutPosition([], null, progress([], 0, { sec: 1 }))).toEqual({ index: -1, share: 0 });
  });
});

describe('traceX: where the walked speed is drawn along the blocks', () => {
  const steps: ProgramStep[] = [{ sec: 60, speed: 2 }, { sec: 180, speed: 4 }];

  it('is the width of the steps before plus the share of the step, as a share of the whole width', () => {
    expect(traceX(steps, { index: -1, share: 0 })).toBe(0);
    expect(traceX(steps, { index: 0, share: 0.5 })).toBeCloseTo(0.125, 9);
    expect(traceX(steps, { index: 1, share: 0.5 })).toBeCloseTo(0.625, 9);
    expect(traceX(steps, { index: 1, share: 1 })).toBeCloseTo(1, 9);
  });

  it('works for a distance step at its estimated length, like the blocks', () => {
    const mixed: ProgramStep[] = [{ meters: 360, speed: 3.6 }, { sec: 360, speed: 3.6 }];
    expect(traceX(mixed, { index: 0, share: 1 })).toBeCloseTo(0.5, 9);
    expect(traceX(mixed, { index: 1, share: 0.5 })).toBeCloseTo(0.75, 9);
  });

  it('is 0 without steps', () => {
    expect(traceX([], { index: 0, share: 0.5 })).toBe(0);
  });
});

describe('stepLeft: what is left of a step as it was chosen, for the ring', () => {
  const steps: ProgramStep[] = [{ sec: 300, speed: 3 }, { meters: 800, speed: 4 }];

  it('is the whole step before it is entered, and what the share leaves of a time step', () => {
    expect(stepLeft(steps, { index: 0, share: 0 })).toEqual({ sec: 300 });
    expect(stepLeft(steps, { index: 0, share: 0.25 })).toEqual({ sec: 225 });
    expect(stepLeft(steps, { index: 0, share: 1 })).toEqual({ sec: 0 });
  });

  it('is metres for a distance step', () => {
    expect(stepLeft(steps, { index: 1, share: 0.5 })).toEqual({ meters: 400 });
  });

  it('is nothing before the first step and for a step that is not there', () => {
    expect(stepLeft(steps, { index: -1, share: 0 })).toBeNull();
    expect(stepLeft(steps, { index: 5, share: 0 })).toBeNull();
  });

  it('rounds to whole seconds and metres, and stays inside the step', () => {
    expect(stepLeft(steps, { index: 0, share: 1 / 3 })).toEqual({ sec: 200 });
    expect(stepLeft(steps, { index: 0, share: -1 })).toEqual({ sec: 300 });
    expect(stepLeft(steps, { index: 0, share: 7 })).toEqual({ sec: 0 });
  });
});

describe('workoutView: what the ring, the line above it and the blocks show', () => {
  const timed: ProgramStep[] = [{ sec: 300, speed: 3 }, { sec: 60, speed: 5 }, { sec: 120, speed: 4 }];
  const mixed: ProgramStep[] = [{ sec: 300, speed: 3 }, { meters: 200, speed: 4 }];

  it('before the start: the ring is full, "First" and the first step, the whole workout in total, nothing blinks', () => {
    const v = workoutView(timed, null, null);
    expect(v.pos.index).toBe(-1);
    expect(v.left).toBeNull();
    expect(v.fraction).toBe(1);
    expect(v.totalSec).toBe(480);
    expect(v.lead).toEqual({ kind: 'first', step: timed[0] });
    expect(v.ending).toBe(false);
    expect(v.stepSpeed).toBe(3);
  });

  it('in a time step: the time left, the ring empties with it, "Next" names the following step, the total counts the rest', () => {
    const v = workoutView(timed, null, progress(timed, 0, { sec: 240 }));
    expect(v.left).toEqual({ sec: 240 });
    expect(v.fraction).toBeCloseTo(0.8);
    expect(v.lead).toEqual({ kind: 'next', step: timed[1] });
    expect(v.totalSec).toBe(240 + 60 + 120);
    expect(v.stepSpeed).toBe(3);
  });

  it('the last 10 seconds of a timed step are ending', () => {
    expect(workoutView(timed, null, progress(timed, 0, { sec: 10 })).ending).toBe(true);
    expect(workoutView(timed, null, progress(timed, 0, { sec: 11 })).ending).toBe(false);
  });

  it('in a distance step: the distance left, no total (a distance step cannot be told in seconds), never ending', () => {
    const v = workoutView(mixed, null, progress(mixed, 1, { meters: 50 }));
    expect(v.left).toEqual({ meters: 50 });
    expect(v.fraction).toBeCloseTo(0.25);
    expect(v.totalSec).toBeNull();
    expect(v.ending).toBe(false);
  });

  it('in the last step: "This is the last step"', () => {
    expect(workoutView(timed, null, progress(timed, 2, { sec: 100 })).lead).toEqual({ kind: 'last', step: undefined });
  });

  it('a resumed run counts in the steps as they were chosen: the ring empties over the whole step, not over what was left of it', () => {
    const rest: ProgramStep[] = [{ sec: 200, speed: 3 }, timed[1]!, timed[2]!];
    const v = workoutView(timed, { index: 0, done: { sec: 100 } }, progress(rest, 0, { sec: 150 }));
    expect(v.pos).toEqual({ index: 0, share: 0.5 });
    expect(v.left).toEqual({ sec: 150 });
    expect(v.fraction).toBe(0.5);
    expect(v.totalSec).toBe(150 + 60 + 120);
  });

  it('after Pause or Stop (a preview with the memory): the ring shows what is left of the step, the next step above, nothing blinks', () => {
    const v = workoutView(timed, { index: 1, done: { sec: 20 } }, null);
    expect(v.pos).toEqual({ index: 1, share: 20 / 60 });
    expect(v.left).toEqual({ sec: 40 });
    expect(v.fraction).toBeCloseTo(40 / 60);
    expect(v.lead).toEqual({ kind: 'next', step: timed[2] });
    expect(v.totalSec).toBe(40 + 120);
    expect(v.ending).toBe(false);
  });

  it('a finished or never started workout has no memory: it is the start again', () => {
    expect(workoutView(timed, null, null).fraction).toBe(1);
  });

  it('no steps: nothing', () => {
    const v = workoutView([], null, null);
    expect(v.lead.kind).toBe('none');
    expect(v.totalSec).toBeNull();
    expect(v.stepSpeed).toBeNull();
  });
});
