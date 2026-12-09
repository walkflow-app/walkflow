import { describe, expect, it } from 'vitest';
import type { ProgramProgress, ProgramStep } from './program';
import { createResumeState, progressToFrom, resumeChoice, resumeSteps, type ResumeMemory } from './resume';

// Continuing a workout or a route after Pause: which steps remain, where an ended run stood in the original steps, and what
// Start does next (continue without a question, ask once, or begin). Pure: no DOM, nothing that is sent to the belt.

const workout: ProgramStep[] = [{ sec: 60, speed: 2 }, { meters: 200, speed: 3 }, { sec: 30, speed: 4 }];

describe('resumeSteps: what is left of the original steps', () => {
  it('cuts a time step and keeps the steps after it', () => {
    expect(resumeSteps(workout, { index: 0, done: { sec: 20 } })).toEqual([{ sec: 40, speed: 2 }, { meters: 200, speed: 3 }, { sec: 30, speed: 4 }]);
  });
  it('cuts a distance step', () => {
    expect(resumeSteps(workout, { index: 1, done: { meters: 150 } })).toEqual([{ meters: 50, speed: 3 }, { sec: 30, speed: 4 }]);
  });
  it('a step that is done to the last second or metre is dropped', () => {
    expect(resumeSteps(workout, { index: 0, done: { sec: 60 } })).toEqual([{ meters: 200, speed: 3 }, { sec: 30, speed: 4 }]);
    expect(resumeSteps(workout, { index: 1, done: { meters: 250 } })).toEqual([{ sec: 30, speed: 4 }]);
  });
  it('nothing is left after the last step', () => {
    expect(resumeSteps(workout, { index: 2, done: { sec: 30 } })).toEqual([]);
  });
  it('keeps the other fields of a step (incline) and does not change the original', () => {
    const steps: ProgramStep[] = [{ sec: 60, speed: 2, incline: 3 }];
    expect(resumeSteps(steps, { index: 0, done: { sec: 10 } })).toEqual([{ sec: 50, speed: 2, incline: 3 }]);
    expect(steps).toEqual([{ sec: 60, speed: 2, incline: 3 }]);
  });
  it('a route is one distance step: its rest is the total minus what was covered', () => {
    expect(resumeSteps([{ meters: 3400, speed: 3.5 }], { index: 0, done: { meters: 1200 } })).toEqual([{ meters: 2200, speed: 3.5 }]);
  });
  it('a damaged position gives all the steps, never fewer than exist', () => {
    expect(resumeSteps(workout, { index: -1, done: { sec: 5 } })).toEqual(workout);
    expect(resumeSteps(workout, { index: 7, done: { sec: 5 } })).toEqual([]);
    expect(resumeSteps(workout, { index: 0, done: { sec: -50 } })).toEqual(workout);
  });
});

function progress(steps: ProgramStep[], index: number, left: ProgramProgress['left']): ProgramProgress {
  return { phase: 'running', steps, index, fraction: 0, left };
}

describe('progressToFrom: where an ended run stood in the original steps', () => {
  it('a first run: the runner counted from the original steps', () => {
    expect(progressToFrom(null, progress(workout, 0, { sec: 40 }))).toEqual({ index: 0, done: { sec: 20 } });
    expect(progressToFrom(null, progress(workout, 1, { meters: 50 }))).toEqual({ index: 1, done: { meters: 150 } });
  });
  it('a resumed run: its first step is the rest of the step the earlier run cut', () => {
    const base = { index: 0, done: { sec: 20 } };
    const resumed = resumeSteps(workout, base);
    // 10 s into the remaining 40 s: 30 s of the original 60 s are done
    expect(progressToFrom(base, progress(resumed, 0, { sec: 30 }))).toEqual({ index: 0, done: { sec: 30 } });
    // in the second remaining step the first run's offset only moves the index
    expect(progressToFrom(base, progress(resumed, 1, { meters: 120 }))).toEqual({ index: 1, done: { meters: 80 } });
  });
  it('a resumed distance step keeps counting from what was covered', () => {
    const base = { index: 1, done: { meters: 150 } };
    const resumed = resumeSteps(workout, base);
    expect(progressToFrom(base, progress(resumed, 0, { meters: 30 }))).toEqual({ index: 1, done: { meters: 170 } });
  });
  it('rounds to whole seconds and metres', () => {
    expect(progressToFrom(null, progress(workout, 0, { sec: 40.4 }))).toEqual({ index: 0, done: { sec: 20 } });
  });
  it('nothing is entered: no position', () => {
    expect(progressToFrom(null, { phase: 'running', steps: workout, index: -1, fraction: 0, left: null })).toBeNull();
  });
});

const memory = (ask: ResumeMemory['ask'], over: Partial<ResumeMemory> = {}): ResumeMemory =>
  ({ kind: 'workout', id: 'w1', steps: workout, from: { index: 0, done: { sec: 20 } }, ask, ...over });

describe('resumeChoice: what Start does', () => {
  it('without a memory, or for another choice or an edited workout, it begins', () => {
    expect(resumeChoice(null, { kind: 'workout', id: 'w1', steps: workout })).toBe('fresh');
    expect(resumeChoice(memory('continue'), { kind: 'route', id: 'w1', steps: workout })).toBe('fresh');
    expect(resumeChoice(memory('continue'), { kind: 'workout', id: 'w2', steps: workout })).toBe('fresh');
    expect(resumeChoice(memory('continue'), { kind: 'workout', id: 'w1', steps: [{ sec: 61, speed: 2 }, ...workout.slice(1)] })).toBe('fresh');
  });
  it('after Pause it continues without a question, after Stop or any other end it asks', () => {
    const same = { kind: 'workout', id: 'w1', steps: workout } as const;
    expect(resumeChoice(memory('continue'), same)).toBe('continue');
    expect(resumeChoice(memory('ask'), same)).toBe('ask');
  });
  it('nothing left to do begins again', () => {
    const done = memory('continue', { from: { index: 2, done: { sec: 30 } } });
    expect(resumeChoice(done, { kind: 'workout', id: 'w1', steps: workout })).toBe('fresh');
  });
});

describe('the resume state: the presses of the app and the end of a run', () => {
  const src = { kind: 'route', id: 'r1', steps: [{ meters: 3000, speed: 3 }] } as const;
  const from = { index: 0, done: { meters: 1000 } };

  it('Pause then end: continue', () => {
    const s = createResumeState();
    s.begin();
    s.press('continue');
    s.end({ ...src, from });
    expect(s.memory()).toEqual({ ...src, from, ask: 'continue' });
  });
  it('Stop, or an end nobody pressed (machine, safety key, standstill, distance stuck): ask', () => {
    const s = createResumeState();
    s.begin(); s.press('ask'); s.end({ ...src, from });
    expect(s.memory()?.ask).toBe('ask');
    s.begin(); s.end({ ...src, from });
    expect(s.memory()?.ask).toBe('ask');
  });
  it('Pause, then Stop while paused: ask', () => {
    const s = createResumeState();
    s.begin(); s.press('continue'); s.end({ ...src, from });
    s.press('ask');
    expect(s.memory()?.ask).toBe('ask');
  });
  it('a Pause press while nothing runs and nothing is remembered changes nothing, and nothing stays for the next run', () => {
    const s = createResumeState();
    s.press('continue');
    s.begin(); s.end({ ...src, from });
    expect(s.memory()?.ask).toBe('ask');
  });
  it('a Pause press while stopped does not turn "ask" into "continue"', () => {
    const s = createResumeState();
    s.begin(); s.press('ask'); s.end({ ...src, from });
    s.press('continue');
    expect(s.memory()?.ask).toBe('ask');
  });
  it('Stop, then Pause before the run has ended: still ask', () => {
    const s = createResumeState();
    s.begin(); s.press('ask'); s.press('continue'); s.end({ ...src, from });
    expect(s.memory()?.ask).toBe('ask');
  });
  it('Pause, then Stop, then Pause again while running: ask', () => {
    const s = createResumeState();
    s.begin(); s.press('continue'); s.press('ask'); s.press('continue'); s.end({ ...src, from });
    expect(s.memory()?.ask).toBe('ask');
  });
  it('a run that ended with no position (finished, nothing entered) leaves no memory', () => {
    const s = createResumeState();
    s.begin(); s.press('continue'); s.end(null);
    expect(s.memory()).toBeNull();
  });
  it('a new run clears the memory; so do clear() and the press of the run before it does not leak', () => {
    const s = createResumeState();
    s.begin(); s.press('continue'); s.end({ ...src, from });
    s.begin();
    expect(s.memory()).toBeNull();
    s.end({ ...src, from });
    expect(s.memory()?.ask).toBe('ask');
    s.clear();
    expect(s.memory()).toBeNull();
  });
  it('the memory is a copy: changing what it returned does not change it', () => {
    const s = createResumeState();
    s.begin(); s.end({ ...src, from });
    s.memory()!.from.done = { meters: 1 };
    expect(s.memory()?.from.done).toEqual({ meters: 1000 });
  });
});
