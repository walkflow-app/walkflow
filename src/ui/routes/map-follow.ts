// How the following map moves between two reports of the position. Display only.
//
// A map that is drawn anew every frame costs a lot on a large screen (the laptop gets hot), and a camera that moves by
// fractions of a pixel makes the labels shimmer, because their glyphs are placed on whole pixels. A walker moves less than one
// pixel a second at street level. So the position glides in a small model here, and the camera follows it in whole device
// pixels, and only when there is one: a few redraws a second at the most, and the labels move as one with the map.

export interface Pos { lat: number; lon: number }

/** The glide before two changes of the position are there to measure from */
export const START_GLIDE_MS = 1000;
export const MIN_GLIDE_MS = 600;
export const MAX_GLIDE_MS = 4000;
/** A position that moved less than this (about a centimetre, in degrees) is the same position */
const SAME_DEGREES = 1e-7;

export function samePosition(a: Pos, b: Pos): boolean {
  return Math.abs(a.lat - b.lat) < SAME_DEGREES && Math.abs(a.lon - b.lon) < SAME_DEGREES;
}

/**
 * How long the glide to a new position takes: about as long as the position took to change, so it moves at the walking pace
 * without standing still between two reports (a treadmill that counts the distance in steps of ten metres reports every few
 * seconds). `previous` is the glide so far, `sinceChangeMs` the time since the position changed last.
 */
export function glideMs(previous: number, sinceChangeMs: number): number {
  if (!Number.isFinite(sinceChangeMs) || sinceChangeMs <= 0) return previous;
  return Math.min(MAX_GLIDE_MS, Math.max(MIN_GLIDE_MS, Math.round((previous + sinceChangeMs) / 2)));
}

/** A straight way from one position to the next in `ms` milliseconds from `start` */
export interface Segment { from: Pos; to: Pos; start: number; ms: number }

/** Where the glide is at `now`, at a constant pace */
export function positionAt(seg: Segment, now: number): Pos {
  const f = seg.ms <= 0 ? 1 : Math.min(1, Math.max(0, (now - seg.start) / seg.ms));
  return { lat: seg.from.lat + (seg.to.lat - seg.from.lat) * f, lon: seg.from.lon + (seg.to.lon - seg.from.lon) * f };
}

export function arrived(seg: Segment, now: number): boolean {
  return now >= seg.start + seg.ms;
}

/** The camera moves in steps of this many CSS pixels at least: whole pixels of the page, so the dots and flags (placed on whole CSS pixels) and the map move together */
const FOLLOW_STEP_PX = 2;

/** The nearest whole number of steps; a half goes to the smaller one, so the camera goes at most half a step further than the glide */
function nearestSteps(value: number, step: number): number {
  const n = Math.abs(value) / step;
  const whole = Math.floor(n);
  const k = n - whole > 0.5 ? whole + 1 : whole;
  return (Math.sign(value) * k * step) || 0;
}

/**
 * How far the camera moves for the distance `x`, `y` (CSS pixels) between it and the glide: nothing while neither direction
 * has a whole step. When one has, both go by their nearest whole step, so a walk across the map moves the map across too and
 * not only along one direction and then the other.
 */
export function stepToward(x: number, y: number, step = FOLLOW_STEP_PX): { x: number; y: number } {
  if (Math.max(Math.abs(x), Math.abs(y)) < step) return { x: 0, y: 0 };
  return { x: nearestSteps(x, step), y: nearestSteps(y, step) };
}
