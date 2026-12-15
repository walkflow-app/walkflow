import { describe, expect, it } from 'vitest';
import { canvasLayout, labelStep, walkGeometry } from './chart';

describe('canvasLayout', () => {
  it('draws at the size the page gives the canvas, in device pixels', () => {
    expect(canvasLayout(560, 240, 1)).toEqual({ W: 560, H: 240, bw: 560, bh: 240 });
    expect(canvasLayout(560, 240, 2)).toEqual({ W: 560, H: 240, bw: 1120, bh: 480 });
    expect(canvasLayout(333.4, 160.2, 1.5)).toEqual({ W: 333.4, H: 160.2, bw: 500, bh: 240 });
  });

  it('does not draw a canvas that is not on screen: its size is 0 then, and must not grow the picture each time', () => {
    expect(canvasLayout(0, 0, 2)).toBeNull();
    expect(canvasLayout(560, 0, 2)).toBeNull();
    expect(canvasLayout(0, 240, 2)).toBeNull();
    expect(canvasLayout(NaN, 240, 2)).toBeNull();
  });

  it('takes a missing or odd pixel ratio for 1', () => {
    for (const dpr of [0, -1, NaN, Infinity]) expect(canvasLayout(100, 50, dpr)).toEqual({ W: 100, H: 50, bw: 100, bh: 50 });
  });
});

describe('labelStep', () => {
  it('labels every bar when the labels fit, and every second or third one when they do not (counted back from the last)', () => {
    expect(labelStep(22, 60)).toBe(1);
    expect(labelStep(22, 28)).toBe(1);
    expect(labelStep(22, 14)).toBe(2);
    expect(labelStep(22, 10)).toBe(3);
  });

  it('never goes below one, also for a slot that is not there', () => {
    expect(labelStep(0, 50)).toBe(1);
    expect(labelStep(22, 0)).toBe(1);
    expect(labelStep(22, NaN)).toBe(1);
  });
});

describe('walkGeometry: the drawing of free training', () => {
  const walk = (speeds: number[]) => speeds.map((speed, x) => ({ x, speed }));

  it('is empty without a walk', () => {
    expect(walkGeometry([], 6, 400, 100)).toEqual({ line: [], dot: null });
  });

  it('spreads the walk over the whole width, with the dot at its end, on a scale up to the highest allowed speed', () => {
    const g = walkGeometry(walk([0, 3, 6]), 6, 400, 100, 10);
    expect(g.line).toEqual([{ x: 10, y: 90 }, { x: 200, y: 50 }, { x: 390, y: 10 }]);
    expect(g.dot).toEqual({ x: 390, y: 10 });
  });

  it('puts a single point at the right edge, so the line grows from there', () => {
    expect(walkGeometry(walk([3]), 6, 400, 100, 10).dot).toEqual({ x: 390, y: 50 });
  });

  it('holds a speed above the limit (the limit was lowered) at the top and a negative one at the bottom', () => {
    const g = walkGeometry(walk([9, -1]), 6, 400, 100, 10);
    expect(g.line.map(p => p.y)).toEqual([10, 90]);
  });

  it('survives a limit that is not a number', () => {
    expect(walkGeometry(walk([3, 4]), 0, 400, 100, 10).line.map(p => p.y)).toEqual([90, 90]);
    expect(walkGeometry(walk([3, 4]), NaN, 400, 100, 10).line.map(p => p.y)).toEqual([90, 90]);
  });
});
