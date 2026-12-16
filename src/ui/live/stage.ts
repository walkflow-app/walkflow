// The stage of the training view: what the person has chosen (a workout, a route or nothing) with its details, and as the main
// element the steps of a workout, the map of a route or the speed chart. It also starts what was chosen: workouts and routes
// run the same way, through the program runner. Drawing is display only.

import type { RunRecorder, RunTag } from '../../core/history/runs';
import { routeDescription, routeName, routePlace } from '../../core/routes/route-text';
import { viewLength } from '../view-time';
import { fmtDistance, fmtLength, programLength, type ProgramRunner, type ProgramStep } from '../../core/training/program';
import { progressToFrom, resumeChoice, resumeSteps, type ResumeFrom, type ResumeState } from '../../core/training/resume';
import { ACTIVE_STORAGE_KEY, readActive, type Active } from '../../core/training/selection';
import type { Treadmill } from 'ftms-treadmill';
import { lang, t } from '../../i18n/i18n';
import { bindText } from '../i18n-dom';
import type { setupRoutes } from '../routes/route-ui';
import { $, $button } from '../ui';
import { store } from '../store';
import { createRunCounter, type Count } from './run-count';
import type { setupInterval } from '../workouts/interval-ui';
import type { setupWorkouts } from '../workouts/workout-ui';

/** What the training view is about: a workout, a route, or nothing (free training). Chosen in the workouts and routes views,
 *  remembered across visits. Kept apart from the stage because those views ask for it while they are being set up. */
export function loadChosen() {
  let kind: Active = readActive(store.get(ACTIVE_STORAGE_KEY));
  return {
    get: () => kind,
    set(next: Active) { kind = next; store.set(ACTIVE_STORAGE_KEY, next ?? ''); },
  };
}
type Chosen = ReturnType<typeof loadChosen>;

export interface StageHost {
  chosen: Chosen;
  workouts: Pick<ReturnType<typeof setupWorkouts>, 'selectedInfo' | 'refresh' | 'refreshToday'>;
  routes: Pick<ReturnType<typeof setupRoutes>, 'current' | 'mapActive' | 'refresh' | 'refreshGoal' | 'restart' | 'walkRequest' | 'covered' | 'walkStarted'>;
  interval: Pick<ReturnType<typeof setupInterval>, 'render' | 'renderPreview' | 'reset'>;
  runner: ProgramRunner;
  recorder: RunRecorder;
  tm: Pick<Treadmill, 'state' | 'setProgramActive'>;
  connected(): boolean;
  /** The speed the belt reports now, km/h; null without a connection or a value */
  actualSpeed(): number | null;
  effectiveMax(): number;
  /** The question before a start, with an optional introduction */
  confirmStart(intro?: string): Promise<boolean>;
  /** Instead of that question, when Stop or another end left something to continue: continue, start again, or neither (cancelled).
   *  `left` says what is left. Quiet mode keeps only this choice. */
  confirmResume(intro: string, left: string): Promise<'continue' | 'restart' | null>;
  /** What the last run that ended left to continue; the belt fills in how the app ended it */
  resume: ResumeState;
  /** The speed chart is drawn again (it is not drawn while hidden) */
  redrawChart(): void;
  /** The usage count (a run started); read-only */
  count: Count;
}

/**
 * Which screen the stage is, for the layout (data-stage on <html>, spec 0020): `free` is nothing chosen, `workout` the steps (also
 * while they run), `route` a route in any mode (a route without its map keeps today's screen). Pure.
 */
export function stageKind(kind: Active, mode: 'interval' | 'map' | 'chart'): 'free' | 'workout' | 'route' {
  if (mode === 'interval') return 'workout';
  return kind === null ? 'free' : 'route';
}

export function setupStage(host: StageHost) {
  const { workouts, routes, interval, runner, recorder } = host;
  const { chosen } = host;
  let activeRun: { kind: RunTag['kind']; name: string } | null = null;
  const countRun = createRunCounter(host.count);

  /** What the Start button starts, if what was chosen still exists */
  function effectiveActive(): Active {
    if (chosen.get() === 'workout' && workouts.selectedInfo()) return 'workout';
    if (chosen.get() === 'route' && routes.current()) return 'route';
    return null;
  }

  /** What today's suggestion needs to know: free training, and whether the belt may run or a program runs */
  function trainingState() {
    const a = host.tm.state.controls;
    return { freeTraining: effectiveActive() === null, beltMayRun: a.pause || (host.connected() && !a.start), programRunning: runner.active };
  }

  function setActive(kind: Active) {
    chosen.set(kind);
    // "Train freely instead" or another choice: nothing is left to continue
    host.resume.clear();
    routes.refresh();
    workouts.refresh();
    render();
  }

  /** The chosen workout or route with its details, and as the main element the steps of a workout, the map of a route (if
   *  the map is on) or the speed chart. Display only, plus the read-only usage count of a run that has started
   *  (run-count.ts). */
  function render() {
    // render() is also the runner's status hook. The counter accepts a run in the countdown or running, but the runner
    // does not report during the countdown, so in practice the run is counted here at its first running step, once.
    // countRun never throws, never awaits and gets no handle to the belt.
    countRun(activeRun, runner.phase);
    const kind = effectiveActive();
    const p = runner.progress();
    const runningSteps = p !== null && activeRun?.kind === 'workout';
    const mode = runningSteps || kind === 'workout' ? 'interval' : kind === 'route' && routes.mapActive() ? 'map' : 'chart';
    const stage = $('stage');
    const was = stage.dataset.mode;
    stage.dataset.mode = mode;
    stage.dataset.kind = kind ?? '';
    // The layout of messages and banner lies outside #stage, so it reads the screen from <html>
    try { document.documentElement.dataset.stage = stageKind(kind, mode); } catch { /* display only */ }

    const workout = kind === 'workout' ? workouts.selectedInfo() : null;
    const route = kind === 'route' ? routes.current() : null;
    $('stageHead').hidden = $('stageInfo').hidden = !kind;
    workouts.refreshToday();
    $('shKind').textContent = kind === 'workout' ? t.history.tagWorkout : t.history.tagRoute;
    $('shName').textContent = workout?.name ?? (route ? routeName(route.route, lang) : '');
    $('shPlace').textContent = route ? routePlace(route.route, lang) ?? '' : '';
    // (The time left of the whole workout is under the ring; in small windows interval-ui writes it into this line, after shInfo)
    $('shInfo').textContent = workout ? t.program.summary(workout.steps.length, viewLength(programLength(workout.steps))) : route?.info ?? '';
    if (!workout) $('shTotal').textContent = '';
    const desc = route ? routeDescription(route.route, lang) : workout?.description ?? null;
    $('shDesc').textContent = desc?.text ?? '';
    $('shDesc').hidden = !desc;
    if (desc?.lang) $('shDesc').lang = desc.lang; else $('shDesc').removeAttribute('lang');
    const clear = $button('shClear');
    clear.textContent = t.stage.clear;
    clear.disabled = runner.active;

    $('stageInterval').hidden = mode !== 'interval';
    if (runningSteps) interval.render(p, host.tm.state.target, host.actualSpeed());
    else if (workout) {
      // Not running: not started, or ended by Pause or Stop. With Start about to continue or ask, the blocks and the ring stay where the walk ended
      const memory = host.resume.memory();
      const from = memory && resumeChoice(memory, { kind: 'workout', id: workout.id, steps: workout.steps }) !== 'fresh' ? memory.from : null;
      interval.renderPreview(workout.steps, from);
    }
    $('stageChart').hidden = mode !== 'chart';
    $('stageFreeHint').hidden = kind !== null;
    // The label stays "Start" (a longer one does not fit the button); what it starts is the tooltip
    $('startLabel').textContent = t.control.start;
    $('start').title = kind === 'workout' ? t.program.start : kind === 'route' ? t.routes.walk : '';
    if (mode === 'chart' && was !== 'chart') host.redrawChart();
  }

  /**
   * Workouts and routes start the same way: confirmation, connection check, then the runner with its ramp, limit and
   * stop rules. `tag` says what the run was, so the history can show it. A route is a workout of one distance step.
   * After Pause the run goes on with what is left, after Stop or another end one question asks whether to continue or start
   * again (spec 0017). Either way it is a new run for the runner and the history; only the steps it is given differ.
   * `walked` is what a route has covered (its tracker); a workout's position comes from the runner.
   */
  async function runSteps(
    steps: ProgramStep[], tag: Omit<RunTag, 'completed'>, intro: string,
    onFresh?: () => void, walked?: () => number, onBegin?: () => void,
  ) {
    const max = host.effectiveMax();
    const cap = (list: readonly ProgramStep[]) => (list.some(s => s.speed > max) ? ` ${t.program.capped(max)}` : '');
    const memory = host.resume.memory();
    const choice = resumeChoice(memory, { kind: tag.kind, id: tag.id, steps });
    let go = steps;
    let base: ResumeFrom | null = null;
    if (choice === 'fresh') {
      if (!(await host.confirmStart(intro + cap(steps)))) return;
      onFresh?.();
    } else {
      const from = memory!.from;
      const rest = resumeSteps(steps, from);
      let answer: 'continue' | 'restart' | null = 'continue';
      if (choice === 'continue') {
        // Pause: continue; the usual start question stays
        if (!(await host.confirmStart(intro + cap(rest)))) return;
      } else {
        answer = await host.confirmResume(intro + cap(steps), tag.kind === 'route'
          ? fmtDistance(rest[0]?.meters ?? 0)
          : fmtLength(programLength(rest)));
        if (answer === null) return;
      }
      if (answer === 'continue') { go = rest; base = from; } else onFresh?.();
    }
    if (!host.connected()) return;
    onBegin?.();
    const token = recorder.begin(tag);
    const mine = activeRun = { kind: tag.kind, name: tag.name };
    // The blocks and the ring are those of the steps as they were chosen; a resumed run keeps what was walked of them
    interval.reset(steps, base);
    host.resume.begin();
    // Start stays locked while it runs; a belt that stands still ends it (the treadmill watches while it runs)
    host.tm.setProgramActive(true);
    const result = await runner.run(go);
    // A newer run may have replaced this one in the meantime; then it has the memory
    if (activeRun === mine) {
      activeRun = null;
      const p = result === 'aborted' ? runner.lastProgress() : null;
      const from: ResumeFrom | null = !p ? null : walked ? { index: 0, done: { meters: walked() } } : progressToFrom(base, p);
      host.resume.end(from ? { kind: tag.kind, id: tag.id, steps, from } : null);
    }
    // A drawing that throws must not keep the run from being saved or Start from unlocking
    try { render(); } catch { /* display only */ }
    recorder.complete(token, result === 'finished');
    if (!runner.active) host.tm.setProgramActive(false);
    // The run is saved by now (or has failed): today's goal in the route card may have moved
    void recorder.settled().then(() => routes.refreshGoal());
  }

  async function runProgram() {
    const selected = workouts.selectedInfo();
    if (!selected?.steps.length) { bindText($('progStatus'), () => t.program.empty); return; }
    await runSteps(selected.steps, { kind: 'workout', id: selected.id, name: selected.name },
      t.program.confirm(selected.steps.length, fmtLength(programLength(selected.steps))));
  }

  async function runRoute() {
    const walk = routes.walkRequest();
    if (!walk) { bindText($('progStatus'), () => t.routes.cannotWalk); return; }
    const shown = Math.min(walk.kmh, host.effectiveMax());
    await runSteps(walk.steps, { kind: 'route', id: walk.route.id, name: routeName(walk.route, lang) },
      t.routes.walkConfirm(routeName(walk.route, lang), fmtDistance(walk.steps[0]?.meters ?? 0), shown), () => routes.restart(),
      () => routes.covered(), () => routes.walkStarted());
  }

  return {
    effectiveActive, setActive, render, runProgram, runRoute, trainingState,
  };
}
