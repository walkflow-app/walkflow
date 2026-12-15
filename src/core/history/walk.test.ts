import { describe, expect, it } from 'vitest';
import type { Sample } from './export';
import { currentWalk } from './walk';
import { RUN_END_IDLE_MS } from './runs';

const s = (sec: number, speed: number | undefined): Sample => ({ ts: 1_000_000 + sec * 1000, speed });
const run = (from: number, to: number, speed = 4): Sample[] => Array.from({ length: to - from + 1 }, (_, i) => s(from + i, speed));

describe('currentWalk: the speed of the walk under way, for the drawing of free training', () => {
  it('is empty without samples, and without a moving one', () => {
    expect(currentWalk([], 0)).toEqual([]);
    expect(currentWalk([s(0, 0), s(1, 0), s(2, undefined)], 0)).toEqual([]);
  });

  it('is the moving samples, with the seconds walked as x', () => {
    expect(currentWalk([s(0, 0), s(1, 2), s(2, 3), s(3, 4)], 0)).toEqual([{ x: 0, speed: 2 }, { x: 1, speed: 3 }, { x: 2, speed: 4 }]);
  });

  it('leaves standing out: the walk goes on where it stopped, no drop to zero and back', () => {
    const out = currentWalk([...run(0, 2), s(3, 0), s(4, 0), s(5, 0), ...run(6, 8)], 0);
    expect(out.map(p => p.speed)).toEqual([4, 4, 4, 4, 4, 4]);
    expect(out.map(p => p.x)).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it('does not count a long gap without samples as walked time', () => {
    const out = currentWalk([...run(0, 1), ...run(60, 61)], 0);
    expect(out.map(p => p.x)).toEqual([0, 1, 2, 3]);
  });

  it('begins anew after as long a standstill as ends a run in the history, not before', () => {
    const idle = RUN_END_IDLE_MS / 1000;
    const shortBreak = [...run(0, 3), ...Array.from({ length: idle - 2 }, (_, i) => s(4 + i, 0)), ...run(idle + 2, idle + 4)];
    expect(currentWalk(shortBreak, 0)).toHaveLength(4 + 3);
    const longBreak = [...run(0, 3), ...Array.from({ length: idle - 1 }, (_, i) => s(4 + i, 0)), ...run(idle + 3, idle + 5)];
    expect(currentWalk(longBreak, 0)).toEqual([{ x: 0, speed: 4 }, { x: 1, speed: 4 }, { x: 2, speed: 4 }]);
  });

  it('begins anew after a gap without samples as long as that (the connection was closed)', () => {
    const idle = RUN_END_IDLE_MS / 1000;
    expect(currentWalk([...run(0, 3), ...run(3 + idle, 4 + idle)], 0)).toHaveLength(2);
  });

  it('takes only what came after the connection: `since`', () => {
    const out = currentWalk(run(0, 9), 1_000_000 + 5000);
    expect(out).toHaveLength(5);
    expect(out[0]).toEqual({ x: 0, speed: 4 });
  });
});
