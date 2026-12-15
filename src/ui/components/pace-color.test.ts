import { describe, expect, it } from 'vitest';
import { paceColor } from './pace-color';

const presets = { slow: 2.5, mid: 3.5, run: 5 };

describe('paceColor: the colour of a speed between the three speed buttons', () => {
  it('is the first button\'s colour up to its speed, and below it', () => {
    expect(paceColor(0, presets)).toBe('var(--pace-slow)');
    expect(paceColor(2.5, presets)).toBe('var(--pace-slow)');
  });

  it('is the second button\'s colour at its speed and the third\'s from its speed', () => {
    expect(paceColor(3.5, presets)).toBe('var(--pace-mid)');
    expect(paceColor(5, presets)).toBe('var(--pace-run)');
    expect(paceColor(9, presets)).toBe('var(--pace-run)');
  });

  it('blends the first into the second between them', () => {
    expect(paceColor(3, presets)).toBe('color-mix(in oklab, var(--pace-mid) 50%, var(--pace-slow))');
    expect(paceColor(2.75, presets)).toBe('color-mix(in oklab, var(--pace-mid) 25%, var(--pace-slow))');
  });

  it('goes from the second through a bright gold halfway to the third: never a plain mix of green and orange', () => {
    // 3.5 to 5 km/h: gold at 4.25
    expect(paceColor(4.25, presets)).toBe('var(--pace-between)');
    expect(paceColor(3.875, presets)).toBe('color-mix(in oklab, var(--pace-between) 50%, var(--pace-mid))');
    expect(paceColor(4.625, presets)).toBe('color-mix(in oklab, var(--pace-run) 50%, var(--pace-between))');
  });

  it('never uses the red of Stop and the alarms', () => {
    for (let v = 0; v <= 12; v += 0.25) expect(paceColor(v, presets)).not.toMatch(/--stop|--alarm/);
  });

  it('takes the presets as they are, also above the limit or close together', () => {
    expect(paceColor(6, { slow: 3, mid: 4, run: 6 })).toBe('var(--pace-run)');
    expect(paceColor(3.5, { slow: 3.5, mid: 3.51, run: 3.52 })).toBe('var(--pace-slow)');
  });

  it('survives a speed that is not a number', () => {
    expect(paceColor(NaN, presets)).toBe('var(--pace-slow)');
    expect(paceColor(-1, presets)).toBe('var(--pace-slow)');
  });
});
