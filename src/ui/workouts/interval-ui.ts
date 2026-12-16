// The workout panel of the training view. In a large window (spec 0020) it is the ring with what is left of the step (and of the whole
// workout, smaller), the line above it ("Next", "First" or that this is the last step), and the steps as blocks (width = length, height =
// speed) that fill up, with the speed written above each block and a dot at the position at the height of the actual speed. In the small
// layout the panel keeps its current step, progress bar and list of the next steps (style.css). The numbers come from `workoutView`
// (core/training/interval.ts); this only paints them. Display only: it reads the runner's progress and changes nothing.

import { t } from '../../i18n/i18n';
import { stepBars, traceX, upcoming, workoutView, type WorkoutView } from '../../core/training/interval';
import { fmtDistance, programLength, type ProgramProgress, type ProgramStep } from '../../core/training/program';
import { viewLength, viewTime } from '../view-time';
import type { ResumeFrom } from '../../core/training/resume';
import type { SpeedPresets } from '../../core/safety/speed-presets';
import { paceColor } from '../components/pace-color';
import { drawRing } from '../components/ring';
import { $ } from '../ui';

/** The blocks use this much of the height; the rest is room for the speed written above the fastest one */
const BLOCKS_SHARE = 0.85;
const NEXT_COUNT = 3;
/** Below this speed the belt counts as standing: the dot stays where it was */
const STANDING_KMH = 0.5;
const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

export interface IntervalHost {
  /** The speeds of the three speed buttons (km/h): the blocks and the ring take their colours */
  presets(): SpeedPresets;
}

interface Block { box: HTMLElement; fill: HTMLElement }

export function setupInterval(host: IntervalHost) {
  const strip = $('ivStrip');
  let drawn: readonly ProgramStep[] | null = null;
  let drawnPresets = '';
  let blocks: Block[] = [];
  let labelTexts: HTMLElement[] = [];
  /** The steps as chosen and where the run before this one ended (resumed runs); a run counts in these */
  let original: readonly ProgramStep[] | null = null;
  let base: ResumeFrom | null = null;
  /** The speed the dot is drawn at: the last one walked, so it stays while the belt stands */
  let dotSpeed: number | null = null;
  let fastest = 0.1;
  let leadKey = '';

  const leftText = (left: { sec: number } | { meters: number }) => ('sec' in left ? viewTime(left.sec) : fmtDistance(left.meters));
  const describe = (s: ProgramStep) => `${viewLength({ sec: s.sec ?? 0, meters: s.meters ?? 0 })} · ${t.control.speed(s.speed)}`;
  /** A share of the drawing, for the stylesheet */
  const ratio = (v: number) => String(Math.round(v * 10000) / 10000);

  function drawStrip(steps: readonly ProgramStep[]) {
    const presets = host.presets();
    const key = JSON.stringify(presets);
    if (drawn === steps && drawnPresets === key) return;
    drawn = steps;
    drawnPresets = key;
    fastest = Math.max(...steps.map(s => s.speed), 0.1);
    // Boxes placed by shares of the drawing (width = length, height = speed): the stylesheet gives them their corners and
    // edge in px, so they look the same in a drawing of any shape
    let x = 0;
    const bars = stepBars(steps);
    blocks = bars.map((b, i) => {
      const box = document.createElement('div');
      box.className = 'iv-block iv-todo';
      box.style.setProperty('--x', ratio(x));
      box.style.setProperty('--w', ratio(b.width));
      box.style.setProperty('--h', ratio(b.height * BLOCKS_SHARE));
      box.style.setProperty('--pace', paceColor(steps[i]!.speed, presets));
      const fill = document.createElement('div');
      fill.className = 'iv-fill';
      fill.style.setProperty('--share', '0');
      box.append(fill);
      x += b.width;
      return { box, fill };
    });
    strip.replaceChildren(...blocks.map(b => b.box));
    // The speed of each block above it; the CSS shows it where the block is wide enough (a container query on the label)
    let at = 0;
    labelTexts = [];
    $('ivLabels').replaceChildren(...bars.map(b => {
      const label = document.createElement('div');
      label.className = 'iv-label';
      label.style.setProperty('--x', String(Math.round(at * 10000) / 10000));
      label.style.setProperty('--w', String(Math.round(b.width * 10000) / 10000));
      label.style.setProperty('--y', String(Math.round((1 - b.height * BLOCKS_SHARE) * 10000) / 10000));
      const text = document.createElement('span');
      labelTexts.push(text);
      label.append(text);
      at += b.width;
      return label;
    }));
  }

  function paintBlocks(steps: readonly ProgramStep[], view: WorkoutView) {
    drawStrip(steps);
    // Written on every paint: the unit or the language may have changed since the blocks were drawn
    labelTexts.forEach((text, i) => { text.textContent = t.u.speedValue(steps[i]!.speed, 1); });
    blocks.forEach((b, i) => {
      b.box.className = `iv-block ${i < view.pos.index ? 'iv-done' : i === view.pos.index ? 'iv-now-bar' : 'iv-todo'}`;
      const share = i < view.pos.index ? 1 : i === view.pos.index ? view.pos.share : 0;
      b.fill.style.setProperty('--share', ratio(share));
    });
  }

  /** The dot: where the walk is, at the height of the speed walked last (it stays there while the belt stands) */
  function paintDot(steps: readonly ProgramStep[], view: WorkoutView) {
    const dot = $('ivDot');
    dot.hidden = view.pos.index < 0 || dotSpeed === null;
    if (dot.hidden) return;
    dot.style.setProperty('--x', String(Math.round(traceX(steps, view.pos) * 10000) / 10000));
    dot.style.setProperty('--y', String(Math.round((1 - Math.min(1.2, Math.max(0, dotSpeed!) / fastest) * BLOCKS_SHARE) * 10000) / 10000));
  }

  /** The line above the ring: set only when it changes, it is a status and a step change is announced once */
  function paintLead(view: WorkoutView) {
    const { kind, step } = view.lead;
    const label = kind === 'last' ? t.interval.lastStep : kind === 'first' ? t.interval.first : kind === 'next' ? t.interval.next : '';
    // The words are part of the key: after a change of language the line is written again
    const key = `${kind}|${label}|${step ? describe(step) : ''}`;
    if (key === leadKey) return;
    leadKey = key;
    const lead = $('ivLead');
    if (kind === 'none') { lead.replaceChildren(); return; }
    const strong = document.createElement('strong');
    strong.textContent = kind === 'last' ? t.interval.lastStep : describe(step!);
    if (kind === 'last') { lead.replaceChildren(strong); return; }
    const word = document.createElement('span');
    word.className = 'l';
    word.textContent = label;
    lead.replaceChildren(word, strong);
  }

  function paintRing(steps: readonly ProgramStep[], view: WorkoutView) {
    const { left } = view;
    // Before the start: the whole workout, as a time when every step is timed (it fits the ring), else as time and distance, smaller
    const whole = programLength(steps);
    const wholeText = whole.meters === 0 ? viewTime(whole.sec) : viewLength(whole);
    $('ivBig').textContent = left ? leftText(left) : wholeText;
    const long = !left && whole.meters !== 0;
    $('ivBig').classList.toggle('iv-long', long);
    // With hours, or a long distance with its unit: smaller, so it stays inside the ring
    $('ivBig').classList.toggle('iv-wide', !long && $('ivBig').textContent.length >= 6);
    $('ivBigName').textContent = left ? ('sec' in left ? t.interval.timeLeft : t.interval.distanceLeft) : t.interval.total;
    $('ivBig').classList.toggle('iv-ending', view.ending);
    // Before the start the second line says what the number is; while it runs it is the time left of the whole workout, without words
    const total = view.totalSec !== null && left ? viewTime(view.totalSec) : '';
    $('ivSub').textContent = left ? total : t.interval.total;
    $('ivSubName').textContent = total ? t.interval.totalLeft(total) : '';
    const reduced = matchMedia(REDUCED_MOTION).matches;
    // Always the colour of the step's speed, never the red of Stop and the alarms (spec 0020): the number carries the warning
    drawRing($('ivRing'), { fraction: view.fraction, color: paceColor(view.stepSpeed ?? 0, host.presets()), dashed: view.ending && reduced });
  }

  /** The small layout's panel: the current step, the bar and the list of the next steps */
  function paintSmall(steps: readonly ProgramStep[], view: WorkoutView, p: ProgramProgress | null, target: number | null) {
    const step = p && p.index >= 0 ? p.steps[p.index] : undefined;
    const left = p ? p.left : view.left;
    $('ivSpeed').textContent = step ? t.u.speedValue(target ?? step.speed, 1) : steps[0] && !p ? t.u.speedValue(steps[0].speed, 1) : '–';
    $('ivLeft').textContent = p ? (!left ? '–' : leftText(left)) : viewLength(programLength(steps));
    $('ivLeftLabel').textContent = p ? (!left ? '' : 'sec' in left ? t.interval.timeLeft : t.interval.distanceLeft) : t.interval.total;
    // The time left of the whole workout (only when every step is timed) ends the info line; the large layout has it under the ring
    $('shTotal').textContent = p && view.totalSec !== null ? ` · ${t.interval.totalLeft(viewTime(view.totalSec))}` : '';
    $('ivLeft').classList.toggle('iv-ending', view.ending);
    $<HTMLProgressElement>('ivBar').value = p ? Math.round(p.fraction * 1000) : 0;
    const next = upcoming(steps, p ? view.pos.index : -1, NEXT_COUNT);
    $('ivNext').replaceChildren(...next.map(s => Object.assign(document.createElement('li'), { textContent: describe(s) })));
    if (p && !next.length && step) $('ivNext').replaceChildren(Object.assign(document.createElement('li'), { textContent: t.interval.lastStep, className: 'none' }));
  }

  return {
    /**
     * A chosen workout that is not running: not started (the ring is full with the whole workout), or ended by Pause or Stop, then `from`
     * is the memory: the blocks stay filled up to where the walk ended and the ring shows what is left of that step. It does not change
     * what a run counts in (`reset` does).
     */
    renderPreview(steps: readonly ProgramStep[], from: ResumeFrom | null) {
      const view = workoutView(steps, from, null);
      paintSmall(steps, view, null, null);
      paintBlocks(steps, view);
      paintDot(steps, view);
      paintLead(view);
      paintRing(steps, view);
    },
    /**
     * @param target the speed the belt is asked for now (capped to the limit), null if there is none yet
     * @param actual the speed the belt reports now, null if there is none
     */
    render(p: ProgramProgress, target: number | null, actual: number | null) {
      // The panel counts in the steps as they were chosen; a run that was not started through reset() counts in its own
      const steps = original ?? p.steps;
      const view = workoutView(steps, original ? base : null, p);
      if (actual !== null && actual >= STANDING_KMH && view.pos.index >= 0) dotSpeed = actual;
      paintSmall(steps, view, p, target);
      paintBlocks(steps, view);
      paintDot(steps, view);
      paintLead(view);
      paintRing(steps, view);
    },
    /**
     * A workout starts: its blocks are those of the steps as chosen. A resumed run (`base` says where the run before it ended)
     * keeps the dot of the run before; a new start draws it again.
     */
    reset(steps: readonly ProgramStep[], from: ResumeFrom | null) {
      original = steps;
      base = from;
      drawn = null;
      if (!from) dotSpeed = null;
    },
  };
}
