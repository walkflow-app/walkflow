// The workout panel of the training view: the steps as blocks (width = length, height = speed) with the speed that was walked
// drawn over them, and the card (step i of n, what is left, the next step). In the small layout the panel keeps its current
// step, progress bar and list of the next steps (style.css); the large layout shows blocks and card (training-layout.css).
// Display only; it reads the runner's progress and changes nothing.

import { t } from '../../i18n/i18n';
import { endingSoon, stepBars, tracePath, traceX, upcoming, workoutPosition, type TracePoint, type WorkoutPosition } from '../../core/training/interval';
import { fmtDistance, fmtLength, fmtTime, programLength, type ProgramProgress, type ProgramStep } from '../../core/training/program';
import type { ResumeFrom } from '../../core/training/resume';
import { el } from '../components/elements';
import { $ } from '../ui';

const SVG_NS = 'http://www.w3.org/2000/svg';
const STRIP_W = 400;
const STRIP_H = 60;
const STRIP_GAP = 1;
/** The blocks use this much of the height; the rest is room for a walked speed above the fastest step */
const BLOCKS_SHARE = 0.85;
const NEXT_COUNT = 3;
/** A walked point is added when the position moved this far along the width, or after this many ms */
const TRACE_STEP = 0.002;
const TRACE_EVERY_MS = 1000;
const TRACE_MAX = 3000;
/** Below this speed the belt counts as standing and the walked line is not drawn */
const TRACE_MIN_KMH = 0.5;

export function setupInterval() {
  const strip = $('ivStrip') as unknown as SVGSVGElement;
  const trace = $('ivTrace') as unknown as SVGSVGElement;
  const walked = document.createElementNS(SVG_NS, 'path');
  walked.setAttribute('class', 'iv-walked');
  walked.setAttribute('fill', 'none');
  trace.replaceChildren(walked);
  let drawn: readonly ProgramStep[] | null = null;
  let rects: SVGRectElement[] = [];
  /** The steps as chosen and where the run before this one ended (resumed runs); the panel counts in these */
  let original: readonly ProgramStep[] | null = null;
  let base: ResumeFrom | null = null;
  let points: TracePoint[] = [];
  /** The belt stood (a pause, a stop): the next point starts a new stretch of the line */
  let standing = false;
  let lastAt = 0;
  let fastest = 0.1;

  function drawStrip(steps: readonly ProgramStep[]) {
    if (drawn === steps) return;
    drawn = steps;
    fastest = Math.max(...steps.map(s => s.speed), 0.1);
    let x = 0;
    rects = stepBars(steps).map(b => {
      const r = document.createElementNS(SVG_NS, 'rect');
      const w = Math.max(1, b.width * STRIP_W - STRIP_GAP), h = b.height * STRIP_H * BLOCKS_SHARE;
      r.setAttribute('x', x.toFixed(2)); r.setAttribute('y', (STRIP_H - h).toFixed(2));
      r.setAttribute('width', w.toFixed(2)); r.setAttribute('height', h.toFixed(2));
      r.setAttribute('rx', '2');
      x += b.width * STRIP_W;
      return r;
    });
    strip.replaceChildren(...rects);
  }

  const describe = (s: ProgramStep) => `${fmtLength({ sec: s.sec ?? 0, meters: s.meters ?? 0 })} · ${t.control.speed(s.speed)}`;

  function drawWalked() {
    walked.setAttribute('d', tracePath(points, STRIP_W));
  }

  /** The walked speed at the position, drawn over the blocks: by step and share of the step, so it fits time and distance steps */
  function addPoint(steps: readonly ProgramStep[], pos: WorkoutPosition, actual: number | null) {
    if (actual === null || pos.index < 0) return;
    // A standing belt draws nothing: the pause is no drop to zero and back, the line goes on where the belt runs again
    if (actual < TRACE_MIN_KMH) { standing = true; return; }
    const x = traceX(steps, pos);
    const y = STRIP_H - Math.min(1.2, Math.max(0, actual) / fastest) * STRIP_H * BLOCKS_SHARE;
    const now = Date.now();
    const last = points.at(-1);
    if (last && Math.abs(last.x - x) < TRACE_STEP && now - lastAt < TRACE_EVERY_MS) { last.y = y; drawWalked(); return; }
    // (A resumed run starts again at the step it was cut in; its line joins the one from before)
    points.push(standing && points.length ? { x, y, gap: true } : { x, y });
    standing = false;
    if (points.length > TRACE_MAX) points = points.filter((p, i) => i % 2 === 0 || p.gap);
    lastAt = now;
    drawWalked();
  }

  function card(head: string, big: string, bigLabel: string, ending: boolean, next: string) {
    const box = $('workoutCard');
    box.hidden = false;
    box.replaceChildren(
      el('div', { className: 'rw-next', textContent: head }),
      ...(big ? [el('div', { className: `iv-card-left${ending ? ' iv-ending' : ''}` }, big, ' ', el('span', { className: 'hint', textContent: bigLabel }))] : []),
      el('div', { className: 'hint', textContent: next }),
    );
  }

  return {
    /** A chosen workout that has not started: its steps and total length */
    renderPreview(steps: readonly ProgramStep[]) {
      // The name and the summary are in the stage's heading already
      $('ivSpeed').textContent = steps[0] ? t.u.speedValue(steps[0].speed, 1) : '–';
      $('ivLeft').textContent = fmtLength(programLength(steps));
      $('ivLeftLabel').textContent = t.interval.total;
      $('ivLeft').classList.remove('iv-ending');
      $<HTMLProgressElement>('ivBar').value = 0;
      drawStrip(steps);
      // Another workout than the last run's: what was walked does not belong to it
      if (original && JSON.stringify(original) !== JSON.stringify(steps)) { original = null; base = null; points = []; standing = false; drawWalked(); }
      rects.forEach(r => r.setAttribute('class', 'iv-todo'));
      $('ivNext').replaceChildren(...upcoming(steps, -1, NEXT_COUNT).map(s => Object.assign(document.createElement('li'), { textContent: describe(s) })));
      card(t.interval.startTotal(fmtLength(programLength(steps))), '', '', false, steps[0] ? t.interval.firstStep(describe(steps[0])) : '');
    },
    /**
     * @param target the speed the belt is asked for now (capped to the limit), null if there is none yet
     * @param actual the speed the belt reports now, null if there is none
     */
    render(p: ProgramProgress, target: number | null, actual: number | null) {
      // The panel counts in the steps as they were chosen; a run that was not started through reset() counts in its own
      const steps = original ?? p.steps;
      const pos = workoutPosition(steps, original ? base : null, p);
      const step = p.index >= 0 ? p.steps[p.index] : undefined;
      $('ivSpeed').textContent = step ? t.u.speedValue(target ?? step.speed, 1) : '–';
      const left = p.left;
      const leftText = !left ? '–' : 'sec' in left ? fmtTime(left.sec) : fmtDistance(left.meters);
      const leftLabel = !left ? '' : 'sec' in left ? t.interval.timeLeft : t.interval.distanceLeft;
      const ending = step !== undefined && endingSoon(left);
      $('ivLeft').textContent = leftText;
      $('ivLeftLabel').textContent = leftLabel;
      $<HTMLProgressElement>('ivBar').value = Math.round(p.fraction * 1000);
      $('ivLeft').classList.toggle('iv-ending', ending);

      drawStrip(steps);
      rects.forEach((r, i) => r.setAttribute('class', i < pos.index ? 'iv-done' : i === pos.index ? 'iv-now-bar' : 'iv-todo'));
      addPoint(steps, pos, actual);

      const next = upcoming(steps, pos.index, NEXT_COUNT);
      $('ivNext').replaceChildren(...next.map(s => Object.assign(document.createElement('li'), { textContent: describe(s) })));
      if (!next.length && step) $('ivNext').replaceChildren(Object.assign(document.createElement('li'), { textContent: t.interval.lastStep, className: 'none' }));
      card(
        step ? t.interval.stepOf(pos.index + 1, steps.length) : t.interval.startTotal(fmtLength(programLength(steps))),
        step ? leftText : '', step ? leftLabel : '', ending,
        next[0] ? (step ? t.interval.nextStep : t.interval.firstStep)(describe(next[0])) : step ? t.interval.lastStep : '',
      );
    },
    /**
     * A workout starts: its blocks are those of the steps as chosen. A resumed run (`base` says where the run before it ended)
     * keeps the speed that was walked before; a new start draws it again.
     */
    reset(steps: readonly ProgramStep[], from: ResumeFrom | null) {
      original = steps;
      base = from;
      drawn = null;
      standing = false;
      if (!from) { points = []; drawWalked(); }
    },
  };
}
