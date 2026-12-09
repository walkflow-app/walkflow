import { describe, expect, it } from 'vitest';
import { arrived, glideMs, MAX_GLIDE_MS, MIN_GLIDE_MS, positionAt, samePosition, START_GLIDE_MS, stepToward } from './map-follow';

const seg = { from: { lat: 50, lon: 8 }, to: { lat: 50.001, lon: 8.002 }, start: 1000, ms: 2000 };

describe('the glide of the following map', () => {
  it('takes about as long as the position took to change', () => {
    expect(glideMs(1000, 1000)).toBe(1000);
    expect(glideMs(1000, 3000)).toBe(2000);
    expect(glideMs(START_GLIDE_MS, 6000)).toBeGreaterThan(START_GLIDE_MS);
  });

  it('stays between the shortest and the longest glide, also after a long pause', () => {
    expect(glideMs(1000, 50)).toBe(MIN_GLIDE_MS);
    expect(glideMs(MAX_GLIDE_MS, 10 * 60_000)).toBe(MAX_GLIDE_MS);
  });

  it('keeps the glide when there is nothing to measure', () => {
    expect(glideMs(1500, 0)).toBe(1500);
    expect(glideMs(1500, -5)).toBe(1500);
    expect(glideMs(1500, Number.NaN)).toBe(1500);
  });

  it('knows the same position: a centimetre is no move', () => {
    expect(samePosition({ lat: 50, lon: 8 }, { lat: 50 + 5e-8, lon: 8 })).toBe(true);
    expect(samePosition({ lat: 50, lon: 8 }, { lat: 50 + 2e-5, lon: 8 })).toBe(false);
  });

  it('moves at a constant pace from the start to the end and stays there', () => {
    expect(positionAt(seg, 0)).toEqual(seg.from);
    const half = positionAt(seg, 2000);
    expect(half.lat).toBeCloseTo(50.0005, 9);
    expect(half.lon).toBeCloseTo(8.001, 9);
    expect(positionAt(seg, 3000)).toEqual(seg.to);
    expect(positionAt(seg, 99_000)).toEqual(seg.to);
    expect(arrived(seg, 2999)).toBe(false);
    expect(arrived(seg, 3000)).toBe(true);
  });

  it('is at once where it goes when a step takes no time', () => {
    expect(positionAt({ ...seg, ms: 0 }, 1000)).toEqual(seg.to);
  });

  it('does not move the camera while neither direction has a whole step', () => {
    expect(stepToward(1.9, -1.9)).toEqual({ x: 0, y: 0 });
    expect(stepToward(0, 0)).toEqual({ x: 0, y: 0 });
  });

  it('moves along a line: a step in one direction takes the other along when that is about as far', () => {
    expect(stepToward(2, 0)).toEqual({ x: 2, y: 0 });
    expect(stepToward(4.3, 3.9)).toEqual({ x: 4, y: 4 });
    expect(stepToward(-4.3, 3.9)).toEqual({ x: -4, y: 4 });
    expect(stepToward(6.2, 2.9)).toEqual({ x: 6, y: 2 });
  });

  it('leaves the other direction where it is while it has less than half a step', () => {
    expect(stepToward(2.4, 0.9)).toEqual({ x: 2, y: 0 });
    expect(stepToward(2.4, 1)).toEqual({ x: 2, y: 0 });
    expect(stepToward(0.9, -2.5)).toEqual({ x: 0, y: -2 });
  });

  it('works with another step', () => {
    expect(stepToward(7, 2, 3)).toEqual({ x: 6, y: 3 });
  });
});
