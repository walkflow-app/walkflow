import { afterEach, describe, expect, it, vi } from 'vitest';
import indexHtml from '../../../index.html?raw';
import { de } from '../../i18n/locales/de';
import { en } from '../../i18n/locales/en';
import { fr } from '../../i18n/locales/fr';
import { uk } from '../../i18n/locales/uk';
import { es } from '../../i18n/locales/es';
import { HEART_RATE_STORAGE_KEY, heartRateOfRun, heartRateShown, onHeartRateChange, setupHeartRate } from './heart-rate';

// No DOM in the tests: the switch and the tile are fakes that keep what is written to them
afterEach(() => { vi.unstubAllGlobals(); });

function page(stored: Record<string, string> = {}) {
  const values = { ...stored };
  const els = new Map<string, { hidden: boolean; checked: boolean; onchange: (() => void) | null }>();
  const get = (id: string) => { if (!els.has(id)) els.set(id, { hidden: false, checked: false, onchange: null }); return els.get(id)!; };
  vi.stubGlobal('document', { getElementById: get });
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => values[k] ?? null,
    setItem: (k: string, v: string) => { values[k] = v; },
    removeItem: (k: string) => { delete values[k]; },
  });
  return { get, values, toggle(on: boolean) { get('heartRateSwitch').checked = on; get('heartRateSwitch').onchange!(); } };
}

describe('the setting "Show heart rate"', () => {
  it('is off when nothing was chosen: no tile, and the switch is off', () => {
    const p = page();
    setupHeartRate();
    expect(heartRateShown()).toBe(false);
    expect(p.get('statHr').hidden).toBe(true);
    expect(p.get('heartRateSwitch').checked).toBe(false);
  });

  it('switched on shows the tile and is kept; switched off again removes what was stored', () => {
    const p = page();
    const changed = vi.fn();
    setupHeartRate();
    onHeartRateChange(changed);
    p.toggle(true);
    expect(heartRateShown()).toBe(true);
    expect(p.get('statHr').hidden).toBe(false);
    expect(p.values).toEqual({ [HEART_RATE_STORAGE_KEY]: '1' });
    p.toggle(false);
    expect(heartRateShown()).toBe(false);
    expect(p.get('statHr').hidden).toBe(true);
    expect(p.values).toEqual({});
    expect(changed).toHaveBeenCalledTimes(2);
  });

  it('a stored choice is applied at the start', () => {
    const p = page({ [HEART_RATE_STORAGE_KEY]: '1' });
    setupHeartRate();
    expect(heartRateShown()).toBe(true);
    expect(p.get('statHr').hidden).toBe(false);
    expect(p.get('heartRateSwitch').checked).toBe(true);
  });

  it('works for this visit when nothing can be stored', () => {
    const p = page();
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error(); }, setItem: () => { throw new Error(); }, removeItem: () => { throw new Error(); } });
    setupHeartRate();
    p.toggle(true);
    expect(heartRateShown()).toBe(true);
    expect(p.get('statHr').hidden).toBe(false);
  });

  it('a run\'s details have the heart rate line only when it is shown and the run has one', () => {
    const run = { avgHr: 101, maxHr: 120 };
    expect(heartRateOfRun(run, true)).toEqual({ avg: 101, max: 120 });
    expect(heartRateOfRun(run, false)).toBeNull();
    expect(heartRateOfRun({}, true)).toBeNull();
  });

  it('the page has the switch under General, and the tile is hidden before the script has read the choice', () => {
    const general = /id="sd-general"[\s\S]*?<\/section>/.exec(indexHtml)![0];
    expect(general).toContain('id="heartRateSwitch"');
    expect(indexHtml).toMatch(/<div class="stat" id="statHr" hidden>\s*<div class="v" id="vHr">/);
  });

  it.each([['en', en], ['de', de], ['fr', fr], ['uk', uk], ['es', es]] as const)('has its label and hint in %s', (_n, loc) => {
    expect(loc.settings.heartRateLabel.length).toBeGreaterThan(5);
    expect(loc.settings.heartRateHint.length).toBeGreaterThan(20);
  });
});
