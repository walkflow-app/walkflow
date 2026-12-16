import { afterEach, describe, expect, it, vi } from 'vitest';
import { drawChart, drawWalkChart } from '../components/chart';
import { paceColor } from '../components/pace-color';
import { setupReadout, type ReadoutHost } from './readout';

vi.mock('../components/chart', () => ({ drawChart: vi.fn(), drawWalkChart: vi.fn() }));

// No DOM in the tests: a page without the elements the figures write to is the case that matters here. The figures are drawn from
// the treadmill's data handler, in front of the recording of the second's sample; a drawing that fails must not end the handler.
afterEach(() => { vi.unstubAllGlobals(); vi.mocked(drawChart).mockClear(); vi.mocked(drawWalkChart).mockClear(); });

const PRESETS = { slow: 2.5, mid: 3.5, run: 5 };

function host(): ReadoutHost {
  return {
    tm: { state: { connected: true, lastMeasured: 1 } } as unknown as ReadoutHost['tm'],
    figures: { cur: { speed: 3, dist: 100, time: 60 }, samples: [] },
    banner: { state: () => ({ kind: 'none', opacity: 0 }) } as unknown as ReadoutHost['banner'],
    now: () => 0,
    inclineReported: () => false, inclineWanted: () => false, inclineShowsLevels: () => false, inclineLevel: () => null,
    presets: () => PRESETS,
  };
}

describe('the figures', () => {
  it('are drawn without throwing when an element is missing: the data handler goes on to record the sample', () => {
    vi.stubGlobal('document', { getElementById: () => null });
    const readout = setupReadout(host());
    expect(() => readout.renderStats()).not.toThrow();
  });

  it('the chart is drawn without throwing when its canvas is missing (it is drawn in front of the recording of the sample)', () => {
    vi.stubGlobal('document', { getElementById: () => null });
    const h = host();
    (h.tm as unknown as { state: object }).state = { connected: true, lastMeasured: 1, effectiveMax: 6, target: 3 };
    expect(() => setupReadout(h).redrawChart()).not.toThrow();
  });

  it('the banner and the buttons already swallow a missing element', () => {
    vi.stubGlobal('document', { getElementById: () => null });
    const readout = setupReadout(host());
    expect(() => readout.renderBanner()).not.toThrow();
    expect(() => readout.renderControls()).not.toThrow();
  });
});

// A page made of fakes that keep what is written to them
interface Fake { textContent: string; hidden: boolean; dataset: Record<string, string>; style: Record<string, string>; attrs: Record<string, string>; classes: Set<string>;
  setAttribute(k: string, v: string): void; classList: { toggle(c: string, on?: boolean): void }; querySelector(sel: string): Fake }
function page() {
  const make = (): Fake => {
    const kids = new Map<string, Fake>();
    const f: Fake = {
      textContent: '', hidden: false, dataset: {}, style: {}, attrs: {}, classes: new Set(),
      setAttribute(k, v) { f.attrs[k] = v; },
      classList: { toggle(c, on) { if (on === false || (on === undefined && f.classes.has(c))) f.classes.delete(c); else f.classes.add(c); } },
      querySelector(sel) { if (!kids.has(sel)) kids.set(sel, make()); return kids.get(sel)!; },
    };
    return f;
  };
  const els = new Map<string, Fake>();
  vi.stubGlobal('document', { getElementById: (id: string) => { if (!els.has(id)) els.set(id, make()); return els.get(id)!; } });
  return els;
}
const withState = (h: ReadoutHost, state: object, cur: object) => {
  (h.tm as unknown as { state: object }).state = state;
  (h.figures as unknown as { cur: object }).cur = cur;
  return h;
};

describe('the walk\'s time', () => {
  it('is written with hours from an hour on, in the tile and in the stop bar of the other views', () => {
    const els = page();
    setupReadout(withState(host(), { connected: true, lastMeasured: 1, effectiveMax: 8, target: 5 }, { speed: 4, time: 7860 })).renderStats();
    expect(els.get('vTime')!.textContent).toBe('2:11:00');
    expect(els.get('sbMore')!.textContent).toContain('2:11:00');
  });

  it('a speed of four characters is drawn smaller in the ring', () => {
    const els = page();
    const h = withState(host(), { connected: true, lastMeasured: 1, effectiveMax: 16, target: 12 }, { speed: 12, time: 60 });
    setupReadout(h).renderStats();
    expect(els.get('vSpeed')!.classes.has('wide')).toBe(true);
    (h.figures as unknown as { cur: object }).cur = { speed: 8, time: 61 };
    setupReadout(h).renderStats();
    expect(els.get('vSpeed')!.classes.has('wide')).toBe(false);
  });
});

describe('the ring of free training', () => {
  it('fills with the speed relative to the highest allowed speed, takes the colour of that speed and marks the target', () => {
    const els = page();
    const h = withState(host(), { connected: true, lastMeasured: 1, effectiveMax: 8, target: 5 }, { speed: 4, time: 60 });
    setupReadout(h).renderStats();
    const ring = els.get('ring')!;
    const fill = ring.querySelector('.ring-fill'), tick = ring.querySelector('.ring-tick');
    expect(fill.attrs['stroke-dasharray']).toBe('37.50 100');
    expect(fill.style.stroke).toBe(paceColor(4, PRESETS));
    expect(tick.style.display).toBe('');
    expect(Number(tick.attrs.x1)).toBeGreaterThan(50); // 5 of 8: right of the top
  });

  it('the speed is also the first tile, for the workout (its ring shows the step, not the speed)', () => {
    const els = page();
    setupReadout(withState(host(), { connected: true, lastMeasured: 1, effectiveMax: 8, target: 5 }, { speed: 4 })).renderStats();
    expect(els.get('vSpeedTile')!.textContent).toBe(els.get('vSpeed')!.textContent);
    expect(els.get('vSpeedTile')!.textContent).not.toBe('–');
    setupReadout(withState(host(), { connected: false, effectiveMax: 8 }, { speed: 4 })).renderStats();
    expect(els.get('vSpeedTile')!.textContent).toBe('–');
  });

  it('shows the unit of the settings under the number', () => {
    const els = page();
    setupReadout(withState(host(), { connected: true, lastMeasured: 1, effectiveMax: 8, target: 5 }, { speed: 4 })).renderStats();
    expect(els.get('ringUnit')!.textContent).toBe('km/h');
  });

  it('is empty and without a mark while there is no connection (the speed is unknown)', () => {
    const els = page();
    setupReadout(withState(host(), { connected: false, effectiveMax: 8, target: 5 }, { speed: 4 })).renderStats();
    const fill = els.get('ring')!.querySelector('.ring-fill');
    expect(fill.attrs['stroke-dasharray']).toBe('0.00 100');
    expect(els.get('vSpeed')!.textContent).toBe('–');
  });

  it('has no mark without a target and keeps the figures when the ring is not there', () => {
    const els = page();
    setupReadout(withState(host(), { connected: true, lastMeasured: 1, effectiveMax: 8, target: undefined }, { speed: 4 })).renderStats();
    expect(els.get('ring')!.querySelector('.ring-tick').style.display).toBe('none');
    // a ring that throws does not take the other figures with it
    vi.stubGlobal('document', { getElementById: (id: string) => { if (id === 'ring') throw new Error('#ring missing in the DOM'); return els.get(id) ?? null; } });
    els.get('vDist')!.textContent = 'old';
    expect(() => setupReadout(withState(host(), { connected: true, lastMeasured: 1, effectiveMax: 8 }, { speed: 4, dist: 100 })).renderStats()).not.toThrow();
    expect(els.get('vDist')!.textContent).not.toBe('old');
  });
});

describe('the chart of the training view', () => {
  const sample = (sec: number, speed: number) => ({ ts: 1_000_000 + sec * 1000, speed });
  function large(stage: string, matches = true) {
    const els = page();
    const doc = (globalThis as unknown as { document: { getElementById: (id: string) => unknown } }).document;
    vi.stubGlobal('document', { ...doc, documentElement: { dataset: { stage } } });
    vi.stubGlobal('matchMedia', () => ({ matches }));
    return els;
  }

  it('is the walk in free training in a large window, and the last five minutes everywhere else', () => {
    const h = host();
    (h.figures as unknown as { samples: unknown[] }).samples = [sample(0, 3), sample(1, 4)];
    (h.tm as unknown as { state: object }).state = { connected: true, lastMeasured: 1, effectiveMax: 8, target: 4 };
    large('free');
    setupReadout(h).redrawChart();
    expect(drawWalkChart).toHaveBeenCalledTimes(1);
    expect(drawChart).not.toHaveBeenCalled();
    for (const [stage, matches] of [['route', true], ['workout', true], ['free', false]] as const) {
      vi.mocked(drawChart).mockClear();
      large(stage, matches);
      setupReadout(h).redrawChart();
      expect(drawChart, `${stage} ${matches}`).toHaveBeenCalledTimes(1);
    }
  });

  it('begins a new walk when the connection comes up: what was recorded before does not count', () => {
    const h = host();
    const state = { connected: false, lastMeasured: 0, effectiveMax: 8, target: 4 };
    (h.tm as unknown as { state: object }).state = state;
    (h.figures as unknown as { samples: unknown[] }).samples = [sample(0, 3), sample(1, 3)];
    large('free');
    const readout = setupReadout(h);
    vi.useFakeTimers({ now: 1_000_000 + 5000 });
    try {
      readout.renderStats();
      state.connected = true;
      readout.renderStats();
      (h.figures as unknown as { samples: unknown[] }).samples.push(sample(6, 3), sample(7, 3));
      readout.redrawChart();
    } finally { vi.useRealTimers(); }
    const points = vi.mocked(drawWalkChart).mock.calls[0]![1];
    expect(points).toHaveLength(2);
  });
});
