import { describe, expect, it } from 'vitest';
import { CONTROL_POS_DEFAULT, clampPos, dragContinues, formatPos, posAfterDrag, readControlPos } from './control-position';

// Where the control module sits at the right edge: one number, its share of the free height (0 top, 1 bottom). Never a
// horizontal value, never outside the window, whatever is stored (spec 0017, FR-004).

describe('readControlPos', () => {
  it('reads a stored share', () => {
    expect(readControlPos('0.25')).toBe(0.25);
    expect(readControlPos('0')).toBe(0);
    expect(readControlPos('1')).toBe(1);
  });
  it('clamps what is outside 0..1', () => {
    expect(readControlPos('-3')).toBe(0);
    expect(readControlPos('7')).toBe(1);
  });
  it('a missing or damaged value gives the default', () => {
    for (const raw of [null, '', 'abc', 'NaN', 'Infinity', '{"x":1}', '0.5px']) expect(readControlPos(raw)).toBe(CONTROL_POS_DEFAULT);
  });
});

describe('clampPos and formatPos', () => {
  it('keeps a share inside 0..1 and falls back for a number that is none', () => {
    expect(clampPos(0.4)).toBe(0.4);
    expect(clampPos(-1)).toBe(0);
    expect(clampPos(2)).toBe(1);
    expect(clampPos(Number.NaN)).toBe(CONTROL_POS_DEFAULT);
  });
  it('stores four decimals', () => {
    expect(formatPos(1 / 3)).toBe('0.3333');
    expect(readControlPos(formatPos(0.62))).toBe(0.62);
  });
});

describe('posAfterDrag: only the vertical movement counts, the module stays in the window', () => {
  it('moves by the share of the free height the pointer moved', () => {
    expect(posAfterDrag(0.5, 100, 400)).toBeCloseTo(0.75);
    expect(posAfterDrag(0.5, -100, 400)).toBeCloseTo(0.25);
  });
  it('stops at the top and at the bottom', () => {
    expect(posAfterDrag(0.9, 1000, 400)).toBe(1);
    expect(posAfterDrag(0.1, -1000, 400)).toBe(0);
  });
  it('without free height (the module fills the window) it does not move', () => {
    expect(posAfterDrag(0.3, 50, 0)).toBe(0.3);
    expect(posAfterDrag(0.3, 50, -20)).toBe(0.3);
  });
  it('a pointer that reports nonsense changes nothing', () => {
    expect(posAfterDrag(0.3, Number.NaN, 400)).toBe(0.3);
  });
});

describe('dragContinues: a drag that lost its end does not stick to the pointer', () => {
  it('goes on while the primary button is held (or a touch / pen is down)', () => {
    expect(dragContinues(1)).toBe(true);
    expect(dragContinues(3)).toBe(true);
  });
  it('ends when a move arrives with no button held: the release was lost (trackpad drag lock, window switch)', () => {
    expect(dragContinues(0)).toBe(false);
  });
  it('ends for a value that is none', () => {
    expect(dragContinues(Number.NaN)).toBe(false);
    expect(dragContinues(undefined as unknown as number)).toBe(false);
  });
});
