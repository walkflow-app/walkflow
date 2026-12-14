import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Features } from 'ftms-treadmill';
import { setupInclineCard } from './incline-card';

// The incline card sends Set Inclination only while the belt moves (a sPad 500 ignores it while the belt stands) and only
// to a treadmill that takes it. No DOM library in the tests, so a few fake elements stand in for index.html.

interface Fake {
  value: string; min: string; max: string; step: string; textContent: string; title: string; type: string; ariaLabel: string;
  hidden: boolean; disabled: boolean; children: Fake[];
  oninput: ((e: unknown) => void) | null; onchange: ((e: unknown) => void) | null; onclick: (() => void) | null;
  setAttribute(): void; replaceChildren(...els: Fake[]): void;
}

const fake = (): Fake => ({
  value: '', min: '', max: '', step: '', textContent: '', title: '', type: '', ariaLabel: '', hidden: false, disabled: false,
  children: [], oninput: null, onchange: null, onclick: null,
  setAttribute() { /* not needed */ },
  replaceChildren(...els: Fake[]) { this.children = els; },
});

let elements: Record<string, Fake>;
const el = (id: string) => (elements[id] ??= fake());

beforeEach(() => {
  elements = {};
  vi.stubGlobal('document', { getElementById: el, createElement: fake, documentElement: { dataset: {} }, activeElement: null });
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} });
});
afterEach(() => { vi.unstubAllGlobals(); });

const features = (target: number): Features => ({ machine: 0xffffffff, target, machineNames: [], targetNames: [] });

function card(target = 0xffffffff, levels = '5') {
  const setIncline = vi.fn(() => Promise.resolve(true));
  const c = setupInclineCard({ setIncline, uiConnected: () => true, now: () => 0, levelsChanged: () => {} });
  c.onConnected({ features: features(target), inclRange: { min: 0, max: 5, step: 0.1 } }, false);
  el('inclLevelsInput').oninput!({ target: { value: levels } });
  return { c, setIncline };
}

const slide = (value: string) => el('inclSlider').onchange!({ target: { value } });
const press = (level: number) => el('inclLevels').children[level]!.onclick!();

describe('the incline card', () => {
  it('sends nothing while the belt stands', () => {
    const { setIncline } = card();
    expect(el('inclLevels').children.every(b => b.disabled)).toBe(true);
    press(3);
    slide('3');
    expect(setIncline).not.toHaveBeenCalled();
  });

  it('sends the level once the belt moves, and nothing again after it stands', () => {
    const { c, setIncline } = card();
    c.beltMoving(true);
    press(3);
    expect(setIncline).toHaveBeenCalledExactlyOnceWith(3);
    c.beltMoving(false);
    press(1);
    expect(setIncline).toHaveBeenCalledTimes(1);
  });

  it('stays inside the range the treadmill reported', () => {
    const { c, setIncline } = card();
    c.beltMoving(true);
    slide('40');
    expect(setIncline).toHaveBeenCalledExactlyOnceWith(5);
  });

  it('sends nothing to a treadmill that does not take an incline, and hides the card', () => {
    const { c, setIncline } = card(0);
    c.beltMoving(true);
    slide('3');
    expect(setIncline).not.toHaveBeenCalled();
    expect(el('inclCard').hidden).toBe(true);
  });
});
