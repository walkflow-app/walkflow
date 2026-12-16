import { afterEach, describe, expect, it, vi } from 'vitest';
import { setupControls, type ControlsHost } from './controls';

// setupControls binds the buttons and keys to the page. A missing element throws ($ in ../ui), and what was not bound yet then
// stays unbound. Stop must be bound first: no removed or renamed element may leave a Start without a Stop (spec 0021).

interface Button { onclick: (() => unknown) | null }

function page(missing: string[] = []) {
  const buttons = new Map<string, Button>();
  const keys: ((e: unknown) => void)[] = [];
  /** What setupControls asked of the page, in order */
  const asked: string[] = [];
  class Element { tagName = 'BODY'; isContentEditable = false; }
  vi.stubGlobal('HTMLElement', Element);
  vi.stubGlobal('HTMLInputElement', class extends Element {});
  const body = new Element();
  vi.stubGlobal('document', {
    getElementById: (id: string) => {
      asked.push(id);
      if (missing.includes(id)) return null;
      const b = buttons.get(id) ?? { onclick: null };
      buttons.set(id, b);
      return b;
    },
    addEventListener: (type: string, fn: (e: unknown) => void) => { asked.push(type); if (type === 'keydown') keys.push(fn); },
    querySelector: () => null,
    documentElement: { dataset: {} },
    activeElement: null,
    body,
  });
  const press = (key: string, code = key) => keys.forEach(fn => fn({ key, code, repeat: false, preventDefault: () => {}, target: body }));
  return { asked, click: (id: string) => void buttons.get(id)?.onclick?.(), press, bound: (id: string) => !!buttons.get(id)?.onclick };
}

function host() {
  const belt = { start: vi.fn(async () => true), stop: vi.fn(async () => true), pause: vi.fn(async () => true) };
  const h: ControlsHost = {
    connected: () => true,
    runner: { active: false },
    stage: { effectiveActive: () => null, runProgram: async () => {}, runRoute: async () => {}, setActive: () => {} },
    belt,
    speed: { step: () => {} },
    confirmStart: async () => true,
    count: () => {},
  };
  return { h, belt };
}

/** A page that lacks an element: setting up may throw, what was bound before stays bound */
function setUp(h: ControlsHost): void {
  try { setupControls(h); } catch { /* the missing element */ }
}

afterEach(() => vi.unstubAllGlobals());

describe('setupControls binds Stop before anything else', () => {
  for (const id of ['shClear', 'start', 'pause', 'sbStop']) {
    it(`Stop, Esc and Space still stop on a page without #${id}`, () => {
      const p = page([id]);
      const { h, belt } = host();
      setUp(h);
      p.click('stop');
      p.press('Escape');
      p.press(' ', 'Space');
      expect(belt.stop).toHaveBeenCalledTimes(3);
    });
  }

  it('asks the page for nothing before the keys and the two Stop buttons', () => {
    const p = page();
    setupControls(host().h);
    expect(p.asked.slice(0, 3)).toEqual(['keydown', 'stop', 'sbStop']);
  });

  it('the keys still stop on a page without #stop', () => {
    const p = page(['stop']);
    const { h, belt } = host();
    setUp(h);
    p.press('Escape');
    p.press(' ', 'Space');
    expect(belt.stop).toHaveBeenCalledTimes(2);
  });

  it('Start is never bound on a page where Stop could not be bound', () => {
    for (const id of ['stop', 'sbStop', 'pause']) {
      const p = page([id]);
      setUp(host().h);
      expect(p.bound('start')).toBe(false);
    }
  });

  it('on a whole page Start, Pause, Stop, the stop bar and "Train freely instead" are bound', () => {
    const p = page();
    setupControls(host().h);
    for (const id of ['start', 'pause', 'stop', 'sbStop', 'shClear']) expect(p.bound(id)).toBe(true);
  });
});
