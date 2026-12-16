import { afterEach, describe, expect, it, vi } from 'vitest';
import { createResumeState } from '../../core/training/resume';
import { ProgramRunner, type ProgramStep } from '../../core/training/program';
import { setupStage, stageKind, type StageHost } from './stage';

// No DOM in the tests: every element the stage writes to is a plain object
function stubDocument() {
  const elements = new Map<string, object>();
  vi.stubGlobal('document', {
    documentElement: { dataset: {} },
    getElementById(id: string) {
      let el = elements.get(id);
      if (!el) {
        el = { id, dataset: {}, hidden: false, textContent: '', title: '', disabled: false, lang: '', removeAttribute() { /* none */ } };
        elements.set(id, el);
      }
      return el;
    },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('the usage count in the stage (wired into the runner status hook)', () => {
  it('counts run.workout once through starting, countdown and running, and setTarget still comes in the same tick, first', async () => {
    vi.useFakeTimers();
    stubDocument();
    const events: string[] = [];
    const steps: ProgramStep[] = [{ sec: 60, speed: 3 }, { sec: 60, speed: 4 }];
    let resolveStart!: (ok: boolean) => void;
    let stage: ReturnType<typeof setupStage> | null = null;
    const runner = new ProgramRunner({
      start: () => new Promise<boolean>(r => { resolveStart = r; }),
      stop: () => Promise.resolve(),
      setTarget: kmh => { events.push(`setTarget ${kmh}`); },
      currentTarget: () => null,
      distance: () => undefined,
      status: () => { stage?.render(); },
    }, { countdownMs: 1000, now: () => Date.now() });
    const host: StageHost = {
      chosen: { get: () => 'workout', set: () => undefined },
      workouts: { selectedInfo: () => ({ id: 'w', name: 'W', steps, description: null }), refresh: () => undefined, refreshToday: () => undefined },
      routes: {
        current: () => null, mapActive: () => false, refresh: () => undefined, refreshGoal: () => undefined,
        restart: () => undefined, walkRequest: () => null, covered: () => 0, walkStarted: () => undefined,
      } as never,
      interval: { render: () => undefined, renderPreview: () => undefined, reset: () => undefined },
      runner,
      recorder: { begin: () => 1, complete: () => undefined, settled: () => Promise.resolve() } as never,
      tm: { state: { target: null } as never, setProgramActive: () => undefined },
      connected: () => true,
      actualSpeed: () => null,
      effectiveMax: () => 6,
      confirmStart: () => Promise.resolve(true),
      confirmResume: () => Promise.resolve('continue'),
      resume: createResumeState(),
      redrawChart: () => undefined,
      count: name => { events.push(`count ${name}`); },
    };
    stage = setupStage(host);

    const done = stage.runProgram();
    await vi.advanceTimersByTimeAsync(0);
    expect(runner.phase).toBe('starting');
    // the first step's speed is held before the start, not sent while the belt stands
    expect(events).toEqual(['setTarget 3']);

    resolveStart(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(runner.phase).toBe('countdown');

    await vi.advanceTimersByTimeAsync(1000);
    expect(runner.phase).toBe('running');
    expect(events).toEqual(['setTarget 3', 'setTarget 3', 'count run.workout']);

    // Further ticks and the next step: no second count
    await vi.advanceTimersByTimeAsync(61_000);
    expect(events).toEqual(['setTarget 3', 'setTarget 3', 'count run.workout', 'setTarget 4']);

    runner.abort();
    await done;
    expect(events.filter(e => e.startsWith('count'))).toEqual(['count run.workout']);
  });
});


// Pause continues, Stop asks once (spec 0017, US3b). The runner, the memory and the stage are the real ones; the page is stubbed.
type Answer = 'continue' | 'restart' | null;

function rig(opts: { kind: 'workout' | 'route'; covered?: () => number; answer?: Answer } = { kind: 'workout' }) {
  vi.useFakeTimers();
  stubDocument();
  const workout: ProgramStep[] = [{ sec: 60, speed: 2 }, { meters: 200, speed: 3 }, { sec: 30, speed: 4 }];
  const routeSteps: ProgramStep[] = [{ meters: 1000, speed: 3 }];
  const seen: string[] = [];
  const asked: string[] = [];
  let answer: Answer = opts.answer === undefined ? 'continue' : opts.answer;
  let dist = 5000;
  let stage: ReturnType<typeof setupStage> | null = null;
  let chosenKind: 'workout' | 'route' | null = opts.kind;
  const resume = createResumeState();
  const runner = new ProgramRunner({
    start: () => Promise.resolve(true),
    stop: () => Promise.resolve(),
    setTarget: kmh => { seen.push(`speed ${kmh}`); },
    currentTarget: () => null,
    distance: () => dist,
    status: () => { stage?.render(); },
  }, { countdownMs: 1000, now: () => Date.now() });
  const routes = {
    current: () => null, mapActive: () => false, refresh: () => undefined, refreshGoal: () => undefined,
    restart: vi.fn(() => { seen.push('restart'); }),
    walkRequest: () => ({ route: { id: 'r1' }, steps: routeSteps, kmh: 3 }),
    covered: opts.covered ?? (() => 0),
    walkStarted: vi.fn(),
  };
  const confirmStart = vi.fn(() => { asked.push('start'); return Promise.resolve(true); });
  const confirmResume = vi.fn((left: string) => { asked.push(`resume ${left}`); return Promise.resolve(answer); });
  const recorder = { begin: vi.fn(() => 1), complete: vi.fn(), settled: () => Promise.resolve() };
  const interval = { render: vi.fn(), renderPreview: vi.fn(), reset: vi.fn() };
  const host: StageHost = {
    chosen: { get: () => chosenKind, set: k => { chosenKind = k; } },
    workouts: { selectedInfo: () => ({ id: 'w', name: 'W', steps: workout, description: null }), refresh: () => undefined, refreshToday: () => undefined },
    routes: routes as never,
    interval,
    runner,
    recorder: recorder as never,
    tm: { state: { target: null } as never, setProgramActive: () => undefined },
    connected: () => true,
    actualSpeed: () => null,
    effectiveMax: () => 6,
    confirmStart, confirmResume, resume,
    redrawChart: () => undefined,
    count: () => undefined,
  };
  stage = setupStage(host);
  const begin = () => (opts.kind === 'workout' ? stage.runProgram() : stage.runRoute());
  /** The app's Pause or Stop: the belt marks it, then the library's `ended` aborts the run (live-data.ts) */
  const end = (press: 'continue' | 'ask' | null) => { if (press) resume.press(press); runner.abort(); };
  const run = async (ms: number) => { await vi.advanceTimersByTimeAsync(ms); };
  return {
    stage, runner, resume, routes, interval, confirmStart, confirmResume, recorder, seen, asked, workout, routeSteps, begin, end, run,
    setAnswer: (a: Answer) => { answer = a; },
    setDist: (d: number) => { dist = d; },
    choose: (k: 'workout' | 'route' | null) => { stage.setActive(k); },
  };
}

describe('Pause continues, Stop asks', () => {
  it('after Pause, Start continues with what is left and asks only the usual start question', async () => {
    const r = rig();
    const first = r.begin();
    await r.run(1000 + 20_000); // countdown, 20 s into the first step
    r.end('continue');
    await first;
    expect(r.asked).toEqual(['start']);
    const second = r.begin();
    await r.run(0);
    expect(r.asked).toEqual(['start', 'start']);
    expect(r.confirmResume).not.toHaveBeenCalled();
    expect(r.runner.progress()?.steps).toEqual([{ sec: 40, speed: 2 }, { meters: 200, speed: 3 }, { sec: 30, speed: 4 }]);
    r.end(null);
    await second;
  });

  it('after Stop, Start asks once: continue or start again (and not the start question)', async () => {
    const r = rig({ kind: 'workout', answer: 'continue' });
    const first = r.begin();
    await r.run(1000 + 20_000);
    r.end('ask');
    await first;
    const second = r.begin();
    await r.run(0);
    expect(r.confirmStart).toHaveBeenCalledTimes(1);
    expect(r.confirmResume).toHaveBeenCalledTimes(1);
    expect(r.runner.progress()?.steps[0]).toEqual({ sec: 40, speed: 2 });
    r.end(null);
    await second;
  });

  it('"start again" begins at the beginning', async () => {
    const r = rig({ kind: 'workout', answer: 'restart' });
    const first = r.begin();
    await r.run(1000 + 20_000);
    r.end('ask');
    await first;
    const second = r.begin();
    await r.run(0);
    expect(r.runner.progress()?.steps).toEqual(r.workout);
    r.end(null);
    await second;
  });

  it('cancelling the question starts nothing and the question comes again', async () => {
    const r = rig({ kind: 'workout', answer: null });
    const first = r.begin();
    await r.run(1000 + 20_000);
    r.end('ask');
    await first;
    await r.begin();
    expect(r.runner.active).toBe(false);
    r.setAnswer('continue');
    const third = r.begin();
    await r.run(0);
    expect(r.confirmResume).toHaveBeenCalledTimes(2);
    expect(r.runner.active).toBe(true);
    r.end(null);
    await third;
  });

  it('Pause, then Stop, then Start asks', async () => {
    const r = rig();
    const first = r.begin();
    await r.run(1000 + 20_000);
    r.end('continue');
    await first;
    r.resume.press('ask');
    const second = r.begin();
    await r.run(0);
    expect(r.confirmResume).toHaveBeenCalledTimes(1);
    r.end(null);
    await second;
  });

  it('every other end asks: the machine, the safety key, a standstill', async () => {
    const r = rig();
    const first = r.begin();
    await r.run(1000 + 20_000);
    r.end(null);
    await first;
    const second = r.begin();
    await r.run(0);
    expect(r.confirmResume).toHaveBeenCalledTimes(1);
    r.end(null);
    await second;
  });

  it('a run that never entered a step, or that finished, begins at the start with the usual question', async () => {
    const r = rig();
    const first = r.begin();
    await r.run(500); // still in the countdown
    r.end('continue');
    await first;
    const second = r.begin();
    await r.run(1000 + 60_000 + 6000); // the first step is over, the program goes on
    expect(r.confirmResume).not.toHaveBeenCalled();
    expect(r.runner.progress()?.steps).toEqual(r.workout);
    r.end(null);
    await second;
    const third = r.begin();
    await r.run(0);
    expect(r.confirmResume).toHaveBeenCalledTimes(1);
    r.end(null);
    await third;
  });

  it('a second Pause keeps counting from the original steps', async () => {
    const r = rig();
    const a = r.begin();
    await r.run(1000 + 20_000);
    r.end('continue');
    await a;
    const b = r.begin();
    await r.run(1000 + 10_000);
    r.end('continue');
    await b;
    const c = r.begin();
    await r.run(0);
    expect(r.runner.progress()?.steps[0]).toEqual({ sec: 30, speed: 2 });
    r.end(null);
    await c;
  });

  it('every run is saved to the history on its own', async () => {
    const r = rig();
    const a = r.begin();
    await r.run(1000 + 20_000);
    r.end('continue');
    await a;
    const b = r.begin();
    await r.run(0);
    r.end(null);
    await b;
    expect(r.recorder.begin).toHaveBeenCalledTimes(2);
  });

  it('another choice forgets what was left', async () => {
    const r = rig();
    const a = r.begin();
    await r.run(1000 + 20_000);
    r.end('ask');
    await a;
    expect(r.resume.memory()).not.toBeNull();
    r.choose(null);
    expect(r.resume.memory()).toBeNull();
  });
});

describe('a route continues from the distance walked, not from the start', () => {
  it('after Pause the rest is the total minus the covered distance, and the route is not reset', async () => {
    const covered = { m: 0 };
    const r = rig({ kind: 'route', covered: () => covered.m });
    const a = r.begin();
    await r.run(1000);
    covered.m = 400;
    r.end('continue');
    await a;
    expect(r.routes.restart).toHaveBeenCalledTimes(1);
    const b = r.begin();
    await r.run(0);
    expect(r.routes.restart).toHaveBeenCalledTimes(1);
    expect(r.confirmResume).not.toHaveBeenCalled();
    expect(r.runner.progress()?.steps).toEqual([{ meters: 600, speed: 3 }]);
    r.end(null);
    await b;
  });

  it('after Stop the question names what is left; "start again" resets the route', async () => {
    const covered = { m: 0 };
    const r = rig({ kind: 'route', covered: () => covered.m, answer: 'restart' });
    const a = r.begin();
    await r.run(1000);
    covered.m = 400;
    r.end('ask');
    await a;
    const b = r.begin();
    await r.run(0);
    expect(r.confirmResume).toHaveBeenCalledTimes(1);
    expect(r.routes.restart).toHaveBeenCalledTimes(2);
    expect(r.runner.progress()?.steps).toEqual(r.routeSteps);
    r.end(null);
    await b;
  });

  it('a route that was walked to its end begins again', async () => {
    const covered = { m: 0 };
    const r = rig({ kind: 'route', covered: () => covered.m });
    const a = r.begin();
    await r.run(1000);
    covered.m = 1000;
    r.end('continue');
    await a;
    const b = r.begin();
    await r.run(0);
    expect(r.runner.progress()?.steps).toEqual(r.routeSteps);
    expect(r.routes.restart).toHaveBeenCalledTimes(2);
    r.end(null);
    await b;
  });
});

describe('stageKind: which screen the stage is (data-stage on <html>, spec 0020)', () => {
  it('free training is nothing chosen, a workout is the steps, everything else is a route', () => {
    expect(stageKind(null, 'chart')).toBe('free');
    expect(stageKind('workout', 'interval')).toBe('workout');
    expect(stageKind('route', 'map')).toBe('route');
  });

  it('a route without its map is a route, not free training, so it keeps today\'s screen', () => {
    expect(stageKind('route', 'chart')).toBe('route');
  });

  it('a workout that runs is a workout whatever else is chosen', () => {
    expect(stageKind(null, 'interval')).toBe('workout');
  });
});

describe('the preview of a workout that is not running gets the memory (spec 0020: the blocks and the ring stay where the walk ended)', () => {
  const lastFrom = (r: ReturnType<typeof rig>) => r.interval.renderPreview.mock.calls.at(-1)?.[1];

  it('exactly when Start would continue or ask: after Pause and after Stop, not before a first start, not after a choice', async () => {
    const r = rig();
    r.stage.render();
    expect(lastFrom(r)).toBeNull();
    const first = r.begin();
    await r.run(1000 + 20_000);
    r.end('continue');
    await first;
    expect(lastFrom(r)).toEqual({ index: 0, done: { sec: 20 } });
    // the stop asks: the memory is there too
    r.resume.press('ask');
    r.stage.render();
    expect(lastFrom(r)).toEqual({ index: 0, done: { sec: 20 } });
    // "Train freely instead" or another choice clears it
    r.choose(null);
    r.choose('workout');
    expect(lastFrom(r)).toBeNull();
  });

  it('is not the memory of another workout', async () => {
    const r = rig();
    const first = r.begin();
    await r.run(1000 + 20_000);
    r.end('continue');
    await first;
    const memory = r.resume.memory()!;
    r.resume.end({ ...memory, steps: [{ sec: 5, speed: 1 }], id: memory.id, kind: 'workout', from: memory.from });
    r.stage.render();
    expect(lastFrom(r)).toBeNull();
  });

  it('a drawing that throws at the end of a run does not keep the run from being saved or Start from unlocking', async () => {
    const r = rig();
    const first = r.begin();
    await r.run(1000 + 20_000);
    r.interval.renderPreview.mockImplementation(() => { throw new Error('no element'); });
    r.end('continue');
    await first;
    expect(r.recorder.complete).toHaveBeenCalledTimes(1);
    expect(r.runner.active).toBe(false);
  });

  it('clears the time left of the whole workout in the info line (shTotal, written by interval-ui in small windows) once no workout is chosen', () => {
    const r = rig();
    const total = () => document.getElementById('shTotal')!;
    total().textContent = ' · 7:00 left in total';
    r.stage.render();
    expect(total().textContent).toBe(' · 7:00 left in total');
    r.choose(null);
    expect(total().textContent).toBe('');
    r.choose('workout');
    total().textContent = ' · 7:00 left in total';
    r.choose('route');
    expect(total().textContent).toBe('');
  });

  it('calls nothing that drives the belt: the preview is a drawing', async () => {
    const r = rig();
    const first = r.begin();
    await r.run(1000 + 20_000);
    r.end('continue');
    await first;
    const sent = r.seen.length;
    r.stage.render();
    r.stage.render();
    expect(r.seen).toHaveLength(sent);
  });
});
