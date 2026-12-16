import { describe, expect, it } from 'vitest';
import { RING_SWEEP, ringDashes, ringFill, ringTick } from './ring';

describe('ringFill: how much of the open ring is drawn', () => {
  it('is a share of the sweep, clamped to 0..1', () => {
    expect(ringFill(0)).toBe(0);
    expect(ringFill(1)).toBe(RING_SWEEP);
    expect(ringFill(0.5)).toBeCloseTo(RING_SWEEP / 2);
    expect(ringFill(1.7)).toBe(RING_SWEEP);
    expect(ringFill(-0.2)).toBe(0);
  });

  it('is empty for what is not a number', () => {
    expect(ringFill(NaN)).toBe(0);
    expect(ringFill(Infinity)).toBe(0);
  });
});

describe('ringTick: the small mark of the target', () => {
  it('lies on the circle, at the start of the arc for 0 and at its end for 1 (the arc opens at the bottom)', () => {
    const a = ringTick(0, 44, 7), b = ringTick(1, 44, 7);
    // start: bottom left, end: bottom right (SVG: y points down)
    expect(a.x1).toBeLessThan(50); expect(a.y1).toBeGreaterThan(50);
    expect(b.x1).toBeGreaterThan(50); expect(b.y1).toBeGreaterThan(50);
    expect(a.y1).toBeCloseTo(b.y1);
  });

  it('is at the top for the middle, and as long as asked, across the circle line', () => {
    const m = ringTick(0.5, 44, 7);
    expect(m.x1).toBeCloseTo(50); expect(m.x2).toBeCloseTo(50);
    expect(m.y1).toBeCloseTo(50 - 44 + 7);
    expect(m.y2).toBeCloseTo(50 - 44 - 7);
  });

  it('stays at the ends for a value outside 0..1, and at the start for what is not a number', () => {
    expect(ringTick(2, 44, 7)).toEqual(ringTick(1, 44, 7));
    expect(ringTick(NaN, 44, 7)).toEqual(ringTick(0, 44, 7));
  });
});

describe('ringDashes: the arc drawn dashed (the last seconds of a step with reduced motion: the warning is not colour alone)', () => {
  const nums = (s: string) => s.split(' ').map(Number);

  it('is nothing for an empty ring', () => {
    expect(ringDashes(0)).toBe('0 100');
    expect(ringDashes(NaN)).toBe('0 100');
  });

  it('dashes add up to the filled part and the rest is one long gap, so the pattern does not repeat', () => {
    for (const f of [0.05, 0.3, 0.5, 1, 1.4]) {
      const parts = nums(ringDashes(f));
      expect(parts.length % 2, String(f)).toBe(0);
      expect(parts.at(-1)).toBe(100);
      // dashes and the gaps between them reach exactly as far as the filled part
      expect(parts.slice(0, -1).reduce((a, b) => a + b, 0), String(f)).toBeCloseTo(ringFill(f) * 100, 1);
    }
  });

  it('has real gaps in it', () => {
    expect(nums(ringDashes(0.5)).filter((_, i) => i % 2 === 1).length).toBeGreaterThan(3);
  });
});
