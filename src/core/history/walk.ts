// The walk under way, for the drawing of free training (spec 0020, FR-007): the speed since the walk began, standing left out.
// A walk begins anew when the belt stood still as long as ends a run in the history (runs.ts), or on a new connection (`since`).
// Pure; it reads the samples the app keeps in memory (about one per second), not the recorder's data, so it does not depend on
// saving the history.

import type { Sample } from './export';
import { moving, RUN_END_IDLE_MS } from './runs';

/** x is the seconds walked (one per moving sample), speed in km/h */
export interface WalkPoint { x: number; speed: number }

/** The moving samples of the walk under way, after `since` (ms, the time of the last connection) */
export function currentWalk(samples: readonly Sample[], since: number): WalkPoint[] {
  let points: WalkPoint[] = [];
  let lastMoving: number | null = null;
  for (const s of samples) {
    if (s.ts < since) continue;
    if (lastMoving !== null && s.ts - lastMoving >= RUN_END_IDLE_MS) { points = []; lastMoving = null; }
    if (moving(s)) {
      points.push({ x: points.length, speed: s.speed! });
      lastMoving = s.ts;
    }
  }
  return points;
}
