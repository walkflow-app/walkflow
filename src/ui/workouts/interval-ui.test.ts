import { afterEach, describe, expect, it, vi } from 'vitest';
import indexHtml from '../../../index.html?raw';
import styleCss from '../../style.css?raw';
import layoutCss from '../live/training-layout.css?raw';
import { ringDashes } from '../components/ring';
import { paceColor } from '../components/pace-color';
import type { ProgramProgress, ProgramStep } from '../../core/training/program';
import { setupInterval } from './interval-ui';
import { setLanguage, t } from '../../i18n/i18n';
import { setUnits } from '../../i18n/units';

// No DOM in the tests: a page of fakes that keep what is written to them. The workout's ring, the line above it, the blocks and the dot
// are drawn from this module (spec 0020); it is display only and reads the runner's progress.
afterEach(() => { vi.unstubAllGlobals(); });

interface Fake {
  tag: string; textContent: string; hidden: boolean; className: string; dataset: Record<string, string>;
  attrs: Record<string, string>; props: Record<string, string>; children: Fake[]; replaced: number;
  style: { setProperty(k: string, v: string): void; [k: string]: unknown };
  classList: { toggle(c: string, on?: boolean): void; add(c: string): void; remove(c: string): void; contains(c: string): boolean };
  setAttribute(k: string, v: string): void; getAttribute(k: string): string | null; replaceChildren(...n: Fake[]): void; append(...n: Fake[]): void; querySelector(sel: string): Fake;
  value: number;
}

function make(tag = 'div'): Fake {
  const classes = new Set<string>();
  const kids = new Map<string, Fake>();
  const f: Fake = {
    tag, textContent: '', hidden: false, dataset: {}, attrs: {}, props: {}, children: [], replaced: 0, value: 0,
    get className() { return [...classes].join(' '); },
    set className(v: string) { classes.clear(); for (const c of v.split(/\s+/).filter(Boolean)) classes.add(c); },
    style: { setProperty(k: string, v: string) { f.props[k] = v; } },
    classList: {
      toggle(c, on) { if (on === undefined ? !classes.has(c) : on) classes.add(c); else classes.delete(c); },
      add(c) { classes.add(c); }, remove(c) { classes.delete(c); }, contains: c => classes.has(c),
    },
    setAttribute(k, v) { f.attrs[k] = v; if (k === 'class') f.className = v; },
    getAttribute: k => f.attrs[k] ?? null,
    replaceChildren(...n) { f.children = n; f.replaced++; },
    append(...n) { f.children.push(...n); },
    querySelector(sel) { if (!kids.has(sel)) kids.set(sel, make()); return kids.get(sel)!; },
  };
  return f;
}

function page(reducedMotion = false) {
  const els = new Map<string, Fake>();
  const get = (id: string) => { if (!els.has(id)) els.set(id, make()); return els.get(id)!; };
  vi.stubGlobal('document', { getElementById: get, createElementNS: (_n: string, tag: string) => make(tag), createElement: (tag: string) => make(tag) });
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: reducedMotion && /reduced-motion/.test(q) }));
  return get;
}

const PRESETS = { slow: 2.5, mid: 3.5, run: 5 };
const progress = (steps: ProgramStep[], index: number, left: ProgramProgress['left'], phase: ProgramProgress['phase'] = 'running'): ProgramProgress => ({ phase, steps, index, fraction: 0, left });
const timed: ProgramStep[] = [{ sec: 300, speed: 3 }, { sec: 60, speed: 5 }, { sec: 120, speed: 4 }];
const mixed: ProgramStep[] = [{ sec: 300, speed: 3 }, { meters: 200, speed: 4 }];
const bases = (get: (id: string) => Fake) => get('ivStrip').children;
const fills = (get: (id: string) => Fake) => bases(get).map(blockEl => blockEl.children[0]!);
/** How much of each block is filled as walked, 0..1 */
const shares = (get: (id: string) => Fake) => fills(get).map(f => Number(f.props['--share']));

describe('the ring of a workout', () => {
  it('shows the time left of the step large, the ring empties with it in the colour of the step, and the total is smaller under it, without words', () => {
    const get = page();
    const iv = setupInterval({ presets: () => PRESETS });
    iv.reset(timed, null);
    iv.render(progress(timed, 0, { sec: 240 }), 3, 3);
    expect(get('ivBig').textContent).toBe('4:00');
    const fill = get('ivRing').querySelector('.ring-fill');
    expect(fill.attrs['stroke-dasharray']).toBe('60.00 100');
    expect(fill.style.stroke).toBe(paceColor(3, PRESETS));
    expect(get('ivSub').textContent).toBe('7:00');
    expect(get('ivSubName').textContent).toContain('7:00');
  });

  it('a distance step shows the distance left, and no total when a step has no time', () => {
    const get = page();
    const iv = setupInterval({ presets: () => PRESETS });
    iv.reset(mixed, null);
    iv.render(progress(mixed, 1, { meters: 50 }), 4, 4);
    expect(get('ivBig').textContent).toBe('50 m');
    expect(get('ivRing').querySelector('.ring-fill').attrs['stroke-dasharray']).toBe('18.75 100');
    expect(get('ivSub').textContent).toBe('');
    expect(get('ivSubName').textContent).toBe('');
  });

  it('the number is red and blinks in the last 10 seconds of a timed step, not before and not in a distance step', () => {
    const get = page();
    const iv = setupInterval({ presets: () => PRESETS });
    iv.reset(timed, null);
    iv.render(progress(timed, 0, { sec: 11 }), 3, 3);
    expect(get('ivBig').classList.contains('iv-ending')).toBe(false);
    iv.render(progress(timed, 0, { sec: 10 }), 3, 3);
    expect(get('ivBig').classList.contains('iv-ending')).toBe(true);
    iv.reset(mixed, null);
    iv.render(progress(mixed, 1, { meters: 5 }), 4, 4);
    expect(get('ivBig').classList.contains('iv-ending')).toBe(false);
  });

  it('the arc keeps the colour of its step in the last 10 seconds: only the number turns red, ring and blocks are never the red of the alarms', () => {
    const get = page();
    const iv = setupInterval({ presets: () => PRESETS });
    iv.reset(timed, null);
    iv.render(progress(timed, 0, { sec: 10 }), 3, 3);
    expect(get('ivRing').querySelector('.ring-fill').style.stroke).toBe(paceColor(3, PRESETS));
  });

  it('with reduced motion the arc is drawn dashed in the last seconds, so the warning is not colour alone; without it the arc stays whole', () => {
    for (const reduced of [true, false]) {
      const get = page(reduced);
      const iv = setupInterval({ presets: () => PRESETS });
      iv.reset(timed, null);
      iv.render(progress(timed, 0, { sec: 9 }), 3, 3);
      const dash = get('ivRing').querySelector('.ring-fill').attrs['stroke-dasharray'];
      expect(dash).toBe(reduced ? ringDashes(9 / 300) : '2.25 100');
    }
  });

  it('before the start the ring is full with the length of the whole workout and "in total", the blocks are empty, and above it stands "First"', () => {
    const get = page();
    const iv = setupInterval({ presets: () => PRESETS });
    iv.renderPreview(timed, null);
    expect(get('ivBig').textContent).toBe('8:00');
    expect(get('ivBig').classList.contains('iv-long')).toBe(false);
    expect(get('ivRing').querySelector('.ring-fill').attrs['stroke-dasharray']).toBe('75.00 100');
    expect(get('ivSub').textContent).toBe('in total');
    expect(get('ivBig').classList.contains('iv-ending')).toBe(false);
    expect(shares(get).every(v => v === 0)).toBe(true);
    const lead = get('ivLead');
    expect(lead.children[0]!.textContent).toBe('First');
    expect(lead.children[1]!.textContent).toContain('5:00');
    expect(get('ivDot').hidden).toBe(true);
  });

  it('before the start a workout with a distance step shows time and distance, smaller, so it fits the ring', () => {
    const get = page();
    setupInterval({ presets: () => PRESETS }).renderPreview(mixed, null);
    expect(get('ivBig').textContent).toContain('5:00');
    expect(get('ivBig').textContent).toContain('200');
    expect(get('ivBig').classList.contains('iv-long')).toBe(true);
    expect(get('ivSub').textContent).toBe('in total');
  });

  it('in the last step "This is the last step" stands where "Next" stood', () => {
    const get = page();
    const iv = setupInterval({ presets: () => PRESETS });
    iv.reset(timed, null);
    iv.render(progress(timed, 1, { sec: 30 }), 5, 5);
    expect(get('ivLead').children[0]!.textContent).toBe('Next');
    iv.render(progress(timed, 2, { sec: 100 }), 4, 4);
    expect(get('ivLead').children.map(c => c.textContent)).toEqual(['This is the last step']);
  });

  it('the line above the ring is written again when the language changes', () => {
    const get = page();
    const iv = setupInterval({ presets: () => PRESETS });
    iv.reset(timed, null);
    iv.render(progress(timed, 2, { sec: 100 }), 4, 4);
    expect(get('ivLead').children[0]!.textContent).toBe('This is the last step');
    setLanguage('de');
    try {
      iv.render(progress(timed, 2, { sec: 99 }), 4, 4);
      expect(get('ivLead').children[0]!.textContent).toBe(t.interval.lastStep);
      expect(t.interval.lastStep).not.toBe('This is the last step');
    } finally { setLanguage('en'); }
  });

  it('the line above the ring is set only when it changes (a live region would announce every second)', () => {
    const get = page();
    const iv = setupInterval({ presets: () => PRESETS });
    iv.reset(timed, null);
    iv.render(progress(timed, 0, { sec: 240 }), 3, 3);
    const after = get('ivLead').replaced;
    iv.render(progress(timed, 0, { sec: 239 }), 3, 3);
    iv.render(progress(timed, 0, { sec: 238 }), 3, 3);
    expect(get('ivLead').replaced).toBe(after);
    iv.render(progress(timed, 1, { sec: 60 }), 5, 5);
    expect(get('ivLead').replaced).toBe(after + 1);
  });
});

describe('the small layout: the time left of the whole workout stays in the info line', () => {
  it('is written into the line while a workout runs and every step is timed, and the label of the step\'s time stays as it was', () => {
    const get = page();
    const iv = setupInterval({ presets: () => PRESETS });
    iv.reset(timed, null);
    iv.render(progress(timed, 0, { sec: 240 }), 3, 3);
    expect(get('shTotal').textContent).toBe(' · 7:00 left in total');
    expect(get('ivLeftLabel').textContent).toBe('left');
    iv.reset(mixed, null);
    iv.render(progress(mixed, 0, { sec: 240 }), 3, 3);
    expect(get('shTotal').textContent).toBe('');
  });

  it('is gone when the workout is not running', () => {
    const get = page();
    const iv = setupInterval({ presets: () => PRESETS });
    iv.reset(timed, null);
    iv.render(progress(timed, 0, { sec: 240 }), 3, 3);
    iv.renderPreview(timed, { index: 0, done: { sec: 60 } });
    expect(get('shTotal').textContent).toBe('');
  });
});

describe('a time of an hour or more is written with hours, smaller, so it fits the ring', () => {
  it('under an hour minutes and seconds at the large size; from an hour on hours, at the smaller size', () => {
    const get = page();
    const iv = setupInterval({ presets: () => PRESETS });
    iv.renderPreview([{ sec: 3599, speed: 3 }], null);
    expect(get('ivBig').textContent).toBe('59:59');
    expect(get('ivBig').classList.contains('iv-wide')).toBe(false);
    iv.renderPreview([{ sec: 7860, speed: 3 }], null);
    expect(get('ivBig').textContent).toBe('2:11:00');
    expect(get('ivBig').classList.contains('iv-wide')).toBe(true);
    iv.renderPreview(timed, null);
    expect(get('ivBig').classList.contains('iv-wide')).toBe(false);
  });

  it('the step\'s time left, the total under it and the line above the ring have hours too', () => {
    const get = page();
    const iv = setupInterval({ presets: () => PRESETS });
    const long: ProgramStep[] = [{ sec: 3700, speed: 3 }, { sec: 3600, speed: 4 }];
    iv.reset(long, null);
    iv.render(progress(long, 0, { sec: 3661 }), 3, 3);
    expect(get('ivBig').textContent).toBe('1:01:01');
    expect(get('ivSub').textContent).toBe('2:01:01');
    expect(get('ivLead').children[1]!.textContent).toBe(`1:00:00 · ${t.control.speed(4)}`);
  });

  it('a workout with a distance step and more than an hour shows the time with hours and the distance', () => {
    const get = page();
    setupInterval({ presets: () => PRESETS }).renderPreview([{ sec: 3600, speed: 3 }, { meters: 200, speed: 4 }], null);
    expect(get('ivBig').textContent).toContain('1:00:00 + 200');
  });
});

describe('the blocks of a workout', () => {
  it('are full colour where walked, pale ahead, and the current one fills up; the colour is that of the step\'s speed', () => {
    const get = page();
    const iv = setupInterval({ presets: () => PRESETS });
    iv.reset(timed, null);
    iv.render(progress(timed, 1, { sec: 30 }), 5, 5);
    expect(shares(get)).toEqual([1, 0.5, 0]);
    expect(bases(get).map(r => r.className)).toEqual(['iv-block iv-done', 'iv-block iv-now-bar', 'iv-block iv-todo']);
    expect(bases(get).map(r => r.props['--pace'])).toEqual(timed.map(s => paceColor(s.speed, PRESETS)));
    // width = length, height = speed
    expect(bases(get).map(r => Number(r.props['--w']))).toEqual([0.625, 0.125, 0.25]);
    expect(bases(get).map(r => Number(r.props['--h']))).toEqual([0.51, 0.85, 0.68]);
  });

  it('write the speed of each block above it, in the units of the settings', () => {
    const get = page();
    setupInterval({ presets: () => PRESETS }).renderPreview(timed, null);
    expect(get('ivLabels').children.map(l => l.children[0]!.textContent)).toEqual(['3.0', '5.0', '4.0']);
  });

  it('write the speed again in the new unit when the unit changes, without new steps', () => {
    const get = page();
    const iv = setupInterval({ presets: () => PRESETS });
    iv.renderPreview(timed, null);
    expect(get('ivLabels').children[0]!.children[0]!.textContent).toBe('3.0');
    setUnits('imperial');
    try {
      iv.renderPreview(timed, null);
      expect(get('ivLabels').children[0]!.children[0]!.textContent).toBe('1.9');
    } finally { setUnits('metric'); }
  });

  it('are drawn again when the speed buttons change (the colours follow them)', () => {
    const get = page();
    let presets = PRESETS;
    const iv = setupInterval({ presets: () => presets });
    iv.renderPreview(timed, null);
    presets = { slow: 2, mid: 3, run: 4 };
    iv.renderPreview(timed, null);
    expect(bases(get).map(r => r.props['--pace'])).toEqual(timed.map(s => paceColor(s.speed, presets)));
  });

  it('are not narrower than a sliver, and a block too narrow for its label gets its label from the CSS container, not from here', () => {
    const get = page();
    setupInterval({ presets: () => PRESETS }).renderPreview([{ sec: 1, speed: 3 }, { sec: 3000, speed: 4 }], null);
    // the least width is the stylesheet's (in px, whatever the window), so no block vanishes
    expect(styleCss).toMatch(/\.iv-block \{[^}]*width:max\(2px,/);
    expect(bases(get)).toHaveLength(2);
    expect(get('ivLabels').children).toHaveLength(2);
  });
});

describe('the dot', () => {
  it('marks the position at the height of the actual speed, and stays at the last height while the belt stands', () => {
    const get = page();
    const iv = setupInterval({ presets: () => PRESETS });
    iv.reset(timed, null);
    iv.render(progress(timed, 1, { sec: 30 }), 5, 5);
    const dot = get('ivDot');
    expect(dot.hidden).toBe(false);
    const top = dot.props['--y'];
    iv.render(progress(timed, 1, { sec: 29 }), 5, 0);
    expect(dot.hidden).toBe(false);
    expect(dot.props['--y']).toBe(top);
    expect(Number(dot.props['--x'])).toBeGreaterThan(0);
  });

  it('is hidden before the first step', () => {
    const get = page();
    const iv = setupInterval({ presets: () => PRESETS });
    iv.reset(timed, null);
    iv.render(progress(timed, -1, null, 'countdown'), 3, 0);
    expect(get('ivDot').hidden).toBe(true);
  });
});

describe('after Pause or Stop, and after Continue', () => {
  const from = { index: 0, done: { sec: 100 } };

  it('the preview with the memory keeps the blocks filled up to where the walk ended and the ring shows what is left of the step, not blinking', () => {
    const get = page();
    const iv = setupInterval({ presets: () => PRESETS });
    iv.reset(timed, null);
    iv.render(progress(timed, 0, { sec: 200 }), 3, 3);
    iv.renderPreview(timed, from);
    expect(get('ivBig').textContent).toBe('3:20');
    expect(get('ivBig').classList.contains('iv-ending')).toBe(false);
    expect(shares(get)[0]).toBeCloseTo(1 / 3, 3);
    expect(get('ivDot').hidden).toBe(false);
    expect(get('ivLead').children[0]!.textContent).toBe('Next');
    expect(get('ivSub').textContent).toBe('6:20');
  });

  it('a preview ending in the last seconds does not blink: it is not a run', () => {
    const get = page();
    const iv = setupInterval({ presets: () => PRESETS });
    iv.reset(timed, null);
    iv.render(progress(timed, 0, { sec: 5 }), 3, 3);
    expect(get('ivBig').classList.contains('iv-ending')).toBe(true);
    iv.renderPreview(timed, { index: 0, done: { sec: 295 } });
    expect(get('ivBig').classList.contains('iv-ending')).toBe(false);
  });

  it('the preview does not change what a run counts in: reset(steps, null) then render() counts from the first step', () => {
    const get = page();
    const iv = setupInterval({ presets: () => PRESETS });
    iv.renderPreview(timed, from);
    iv.reset(timed, null);
    iv.render(progress(timed, 0, { sec: 240 }), 3, 3);
    expect(get('ivRing').querySelector('.ring-fill').attrs['stroke-dasharray']).toBe('60.00 100');
    expect(get('ivBig').textContent).toBe('4:00');
  });

  it('after Continue the ring still empties over the step as it was chosen, not over what was left of it', () => {
    const get = page();
    const iv = setupInterval({ presets: () => PRESETS });
    const rest: ProgramStep[] = [{ sec: 200, speed: 3 }, timed[1]!, timed[2]!];
    iv.reset(timed, from);
    iv.render(progress(rest, 0, { sec: 150 }), 3, 3);
    expect(get('ivBig').textContent).toBe('2:30');
    expect(get('ivRing').querySelector('.ring-fill').attrs['stroke-dasharray']).toBe('37.50 100');
  });

  it('another workout than the last run\'s starts clean: what was walked does not belong to it', () => {
    const get = page();
    const iv = setupInterval({ presets: () => PRESETS });
    iv.reset(timed, null);
    iv.render(progress(timed, 1, { sec: 30 }), 5, 5);
    iv.renderPreview(mixed, null);
    expect(get('ivDot').hidden).toBe(true);
    expect(shares(get).every(v => v === 0)).toBe(true);
  });
});

describe('the markup and the styles', () => {
  it('the blocks are boxes with corners in px, not a stretched drawing: they stay round at every size', () => {
    expect(indexHtml).toMatch(/<div id="ivStrip" class="iv-strip"><\/div>/);
    expect(styleCss).toMatch(/\.iv-block \{[^}]*border-radius:\d+px/);
    // large windows: clearly visible before they are walked, with an edge in their own colour
    expect(layoutCss).toMatch(/\.iv-block \{[^}]*border:2px solid color-mix\(in srgb, var\(--pace\) 75%, var\(--fg\)\)/);
  });

  it('the ring and its digits are no live region: the digits are hidden from screen readers and have a hidden name; the line above is the one status', () => {
    const ring = /<div class="iv-ring-wrap">[\s\S]*?<\/div>\s*<div class="iv-now">/.exec(indexHtml)![0];
    expect(ring).not.toMatch(/aria-live|role="status"|role="alert"/);
    expect(ring).toMatch(/id="ivBig" aria-hidden="true"/);
    expect(ring).toMatch(/id="ivSub" aria-hidden="true"/);
    expect(ring).toMatch(/class="sr-only" id="ivBigName"/);
    expect(indexHtml).toMatch(/<p class="iv-lead" id="ivLead" role="status">/);
    // the card that was announced every second is gone, and so is the walked line
    expect(indexHtml).not.toMatch(/workoutCard|ivTrace/);
    // the blocks, their labels and the dot are drawing
    expect(/<div class="iv-blocks" aria-hidden="true">/.test(indexHtml)).toBe(true);
  });

  it('the blink of the number and its reduced-motion rule cover the ring\'s number too', () => {
    expect(styleCss).toMatch(/\.iv-big\.iv-ending\s*\{[^}]*animation:\s*iv-blink/);
    expect(styleCss).toMatch(/prefers-reduced-motion: reduce\) \{[^}]*\.iv-big\.iv-ending[^}]*\{ animation:none; \}/);
  });

  it('in a short window the blocks give way first, then the line above the ring (the bar is reached by scrolling); the ring, the status line and the tiles do not', () => {
    const wo = 'html[data-view="training"][data-stage="workout"]';
    const rule = (sel: string) => layoutCss.split('\n').find(l => l.trim().startsWith(`${sel} {`)) ?? '';
    // the line above the ring shrinks to nothing, the blocks take what is left, the ring, status, banner and tiles keep their height
    expect(rule(`${wo} .main-col`)).toMatch(/grid-template-rows:minmax\(0, auto\) auto auto auto auto minmax\(0, 1fr\) auto auto;/);
    expect(rule(`${wo} .iv-lead`)).toMatch(/min-height:0; overflow:hidden;/);
    expect(rule(`${wo} .iv-blocks`)).toMatch(/min-height:0; container-type:size;/);
    // the same for the drawing of free training: with no height left it must not lie over the line under it
    expect(rule('html[data-view="training"][data-stage="free"] #stageChart')).toMatch(/overflow:hidden;/);
    // too low for a block and its label: nothing is drawn rather than a sliver with text over it
    expect(layoutCss).toMatch(/@container \(max-height: 44px\) \{[^}]*\.iv-strip[^}]*\.iv-labels[^}]*\.iv-dot[^}]*display:none/);
  });

  it('a row that is empty costs no gap: the column spaces its parts by their own margins', () => {
    // the base styles give .main-col a gap, so the column has to take it away again, in one place only
    const gaps = [...layoutCss.matchAll(/\.main-col \{[^}]*row-gap:([^;]*);/g)].map(m => m[1]);
    expect(gaps).toEqual(['0']);
  });

  it('before the first connection nothing but the connect panel is on the column: the rules that hide the parts come after those that show them', () => {
    const rules = [...layoutCss.matchAll(/^\s*(html\[data-view="training"\][^{]*)\{([^}]*)\}/gm)].map(m => ({ sel: m[1]!, decl: m[2]!, at: m.index }));
    for (const stage of ['free', 'workout']) {
      const hides = rules.filter(r => r.sel.includes(`[data-stage="${stage}"][data-conn="fresh"]`) && r.sel.includes('.hero-stats') && /display:\s*none/.test(r.decl));
      const shows = rules.filter(r => /\.hero-stats(?![\w-])/.test(r.sel) && !r.sel.includes('fresh') && /display:\s*grid/.test(r.decl) && (r.sel.includes(`[data-stage="${stage}"]`) || r.sel.includes(':not([data-stage="route"])')));
      expect(hides, stage).toHaveLength(1);
      expect(shows.length, stage).toBeGreaterThan(0);
      for (const show of shows) expect(hides[0]!.at, `${stage}: ${show.sel}`).toBeGreaterThan(show.at);
    }
  });
});
