// The open ring of the training screen (spec 0020): an arc of 270° that opens at the bottom and fills clockwise, with a small mark
// on it. The numbers here are pure; `drawRing` only writes them into the SVG of `index.html` (#ring).

/** Share of the whole circle the ring covers (270° of 360°) */
export const RING_SWEEP = 0.75;
const START_DEG = 135; // bottom left, measured clockwise from the right (SVG: y points down)
const clamp01 = (v: number) => (Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0);

/** The part of the circle that is filled for a fraction (0..1) of the ring: 0 .. RING_SWEEP */
export function ringFill(fraction: number): number {
  return clamp01(fraction) * RING_SWEEP;
}

/** A line across the circle (radius r, centre 50,50 of a 100 × 100 view box) at a fraction of the ring, `half` long to each side */
export function ringTick(fraction: number, r: number, half: number): { x1: number; y1: number; x2: number; y2: number } {
  const a = ((START_DEG + clamp01(fraction) * RING_SWEEP * 360) * Math.PI) / 180;
  const at = (d: number) => ({ x: 50 + Math.cos(a) * d, y: 50 + Math.sin(a) * d });
  const inner = at(r - half), outer = at(r + half);
  return { x1: inner.x, y1: inner.y, x2: outer.x, y2: outer.y };
}

export interface RingState {
  /** 0..1 */
  fraction: number;
  /** where the target mark lies (0..1); undefined: none */
  tick?: number;
  /** a CSS colour */
  color: string;
  /** the last seconds: the arc is drawn dashed, so the warning is not colour alone */
  dashed?: boolean;
}

/** Writes a state into the ring's SVG (`.ring-fill`, `.ring-tick`); display only */
export function drawRing(root: Element, s: RingState): void {
  const fill = root.querySelector<SVGElement>('.ring-fill');
  const tick = root.querySelector<SVGElement>('.ring-tick');
  if (fill) {
    fill.setAttribute('stroke-dasharray', `${(ringFill(s.fraction) * 100).toFixed(2)} 100`);
    fill.style.stroke = s.color;
    fill.classList.toggle('ring-dashed', s.dashed === true);
  }
  if (tick) {
    tick.style.display = s.tick === undefined ? 'none' : '';
    if (s.tick !== undefined) {
      const l = ringTick(s.tick, 44, 7);
      for (const [k, v] of Object.entries(l)) tick.setAttribute(k, v.toFixed(2));
    }
  }
}
