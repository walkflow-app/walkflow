// The route's shape with the position on it, where there is no map: the map has not been asked for yet ("when walking starts"),
// it failed, or this build has none. Drawn from the route's points alone (src/core/routes/map-geo.ts); no request, display only.

import { routeOutline, type RouteOutline } from '../../core/routes/map-geo';
import type { Route } from '../../core/routes/routes';
import { svgEl } from './route-profile';

const SIZE = 200;

export function createOutline(box: HTMLElement) {
  let outline: RouteOutline | null = null;
  let dot: SVGCircleElement | null = null;
  let drawn: string | null = null;

  function draw(route: Route | null) {
    if (!route || route.points.length < 2) { outline = null; dot = null; drawn = null; box.replaceChildren(); return; }
    const key = `${route.id}:${route.updated}`;
    if (key === drawn) return;
    drawn = key;
    outline = routeOutline(route.points, SIZE, 12);
    const svg = svgEl('svg', { viewBox: `0 0 ${SIZE} ${SIZE}`, preserveAspectRatio: 'xMidYMid meet', 'aria-hidden': 'true' }, 'shape-svg');
    svg.append(
      svgEl('path', { d: outline.d, fill: 'none' }, 'shape-line'),
      svgEl('circle', { cx: outline.start[0], cy: outline.start[1], r: 4 }, 'shape-start'),
      svgEl('circle', { cx: outline.end[0], cy: outline.end[1], r: 4 }, 'shape-end'),
    );
    dot = svgEl('circle', { cx: -10, cy: -10, r: 6 }, 'shape-dot');
    svg.append(dot);
    box.replaceChildren(svg);
  }

  return {
    set: draw,
    /** The position on the route; null removes it */
    mark(pos: { lat: number; lon: number } | null) {
      if (!dot || !outline) return;
      if (!pos) { dot.setAttribute('cx', '-10'); dot.setAttribute('cy', '-10'); return; }
      const [x, y] = outline.project(pos.lat, pos.lon);
      dot.setAttribute('cx', String(x));
      dot.setAttribute('cy', String(y));
    },
  };
}
