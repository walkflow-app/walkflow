// Continuing a workout or a route after it was ended: what is left of the original steps, where an ended run stood in them,
// and what Start does next. Pure, and belt code by its job (it decides which speeds and lengths the program runner is given
// again, so it is reviewed and tested like the rest). It never calls the treadmill: the runner still starts the belt through the
// same host, with the same ramp, limit and stop rules, and a speed above the limit is still capped there.

import type { ProgramProgress, ProgramStep } from './program';

/** What is done of a step: seconds of a time step, metres of a distance step */
type Done = { sec: number } | { meters: number };
/** Where a run stood in the original steps: the step it was in and how much of it was done */
export interface ResumeFrom { index: number; done: Done }
/** How the app ended the run: its own Pause says "continue", Stop and every other end say "ask" */
export type PressKind = 'continue' | 'ask';

export interface ResumeMemory {
  kind: 'route' | 'workout';
  id: string;
  /** The steps as they were chosen, not what is left of them */
  steps: readonly ProgramStep[];
  from: ResumeFrom;
  ask: PressKind;
}

/** What Start was asked to start */
export interface ResumeTarget { kind: 'route' | 'workout'; id: string; steps: readonly ProgramStep[] }

/** How much of `step` is done: seconds of a time step, metres of a distance step; 0 when `done` is of the other kind or not a number */
export function doneIn(step: ProgramStep, done: Done): number {
  const v = step.sec !== undefined ? ('sec' in done ? done.sec : 0) : ('meters' in done ? done.meters : 0);
  return Number.isFinite(v) ? Math.max(0, v) : 0;
}

/** The steps that are left: the rest of the step the run was in, then the steps after it. A step that is used up is dropped. */
export function resumeSteps(steps: readonly ProgramStep[], from: ResumeFrom): ProgramStep[] {
  if (from.index < 0) return structuredClone<ProgramStep[]>([...steps]);
  if (from.index >= steps.length) return [];
  const first = steps[from.index]!;
  const done = doneIn(first, from.done);
  const rest: ProgramStep[] = [];
  if (first.sec !== undefined) {
    if (first.sec - done > 0) rest.push({ ...first, sec: first.sec - done });
  } else if (first.meters - done > 0) {
    rest.push({ ...first, meters: first.meters - done });
  }
  return [...rest, ...structuredClone<ProgramStep[]>(steps.slice(from.index + 1))];
}

/**
 * Where a run that ended stood in the original steps. `base` is where the run before it ended, when this run was itself a
 * resumed one (its first step is the rest of that step). null when no step was entered.
 */
export function progressToFrom(base: ResumeFrom | null, p: ProgramProgress): ResumeFrom | null {
  const step = p.steps[p.index];
  if (!step || !p.left) return null;
  // At most the step's length minus one second or metre: a step that was entered is not used up, so resuming never skips it
  const clamp = (v: number, len: number) => Math.max(0, Math.min(Math.round(v), Math.max(0, len - 1)));
  let done: Done;
  if (step.sec !== undefined && 'sec' in p.left) done = { sec: clamp(step.sec - p.left.sec, step.sec) };
  else if (step.meters !== undefined && 'meters' in p.left) done = { meters: clamp(step.meters - p.left.meters, step.meters) };
  else return null;
  if (!base) return { index: p.index, done };
  if (p.index > 0) return { index: base.index + p.index, done };
  // The first step of a resumed run is the rest of the step the run before it cut: add what was done of it before
  const before = 'sec' in base.done && 'sec' in done ? base.done.sec : 'meters' in base.done && 'meters' in done ? base.done.meters : 0;
  return { index: base.index, done: 'sec' in done ? { sec: before + done.sec } : { meters: before + done.meters } };
}

const sameSteps = (a: readonly ProgramStep[], b: readonly ProgramStep[]) => JSON.stringify(a) === JSON.stringify(b);

/**
 * What Start does for what is chosen: begin ('fresh': nothing is remembered, another workout or route was chosen, the
 * workout was edited, or nothing is left), continue without a question (Pause), or ask once (Stop, any other end).
 */
export function resumeChoice(memory: ResumeMemory | null, wanted: ResumeTarget): 'fresh' | 'continue' | 'ask' {
  if (!memory || memory.kind !== wanted.kind || memory.id !== wanted.id || !sameSteps(memory.steps, wanted.steps)) return 'fresh';
  if (resumeSteps(memory.steps, memory.from).length === 0) return 'fresh';
  return memory.ask === 'continue' ? 'continue' : 'ask';
}

export interface ResumeEnd { kind: 'route' | 'workout'; id: string; steps: readonly ProgramStep[]; from: ResumeFrom }

/**
 * The memory of the last run that ended and the presses of the app around it. `press` is called by the belt before it acts;
 * `begin` when a run starts (which also forgets the memory); `end` when it ended (null: it finished or never entered a step).
 * Held in memory only, never stored: closing the app forgets it.
 */
export function createResumeState() {
  let mem: ResumeMemory | null = null;
  let running = false;
  let pending: PressKind | null = null;
  return {
    memory(): ResumeMemory | null { return mem ? structuredClone(mem) : null; },
    begin() { mem = null; running = true; pending = null; },
    press(kind: PressKind) {
      // Stop after Pause: the question comes back. Pause after Stop changes nothing, while running or after.
      // A Pause the treadmill refused is recorded as 'ask', so it counts as a Stop for this run.
      if (running) { if (!(kind === 'continue' && pending === 'ask')) pending = kind; }
      else if (mem && kind === 'ask') mem.ask = 'ask';
    },
    end(e: ResumeEnd | null) {
      running = false;
      mem = e ? { kind: e.kind, id: e.id, steps: structuredClone(e.steps) as ProgramStep[], from: structuredClone(e.from), ask: pending ?? 'ask' } : null;
      pending = null;
    },
    clear() { mem = null; },
  };
}
export type ResumeState = ReturnType<typeof createResumeState>;
