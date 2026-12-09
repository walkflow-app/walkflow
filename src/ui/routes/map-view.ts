// The map itself. Loaded on demand (src/ui/routes/route-map.ts), because the library is large and most sessions never open a
// map. Display only: it takes a route and a position and sends nothing to the treadmill.

import { Map as MapLibreMap, Marker, NavigationControl, setWorkerUrl } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import 'maplibre-gl/dist/maplibre-gl.css';
import { isLoop, routeBounds, routeLine } from '../../core/routes/map-geo';
import { placeWaypoints, waypointText } from '../../core/routes/route-waypoints';
import { analyzeRoute, type Route } from '../../core/routes/routes';
import { lang } from '../../i18n/i18n';
import { countError } from '../usage';
import { arrived, glideMs, type Pos, positionAt, samePosition, type Segment, START_GLIDE_MS, stepToward } from './map-follow';

export interface RouteMap {
  /** Draw the route and fit it into the view */
  show(route: Route): void;
  /** The position marker; null removes it */
  mark(pos: { lat: number; lon: number } | null): void;
  destroy(): void;
}

export interface RouteMapOptions {
  style: string;
  /** The style is a dark one: the route is drawn in a light colour then */
  dark: boolean;
  /** Texts of the map's own controls and gesture hints */
  locale: Record<string, string>;
  /** Name of the marker where a loop starts and finishes */
  startFinish: string;
  /** The training view's map follows the position: no keyboard (the arrows change the speed) and no panning */
  follow: boolean;
  /** A waypoint marker was clicked: its index among the waypoints that lie on the route (placeWaypoints) */
  onWaypoint?(index: number): void;
  /** The style, a tile or the WebGL context failed to load */
  onError(): void;
}

const SOURCE = 'route';
/** Route line and the edge around it, for a light and for a dark map */
const COLORS = { light: { line: '#15803d', casing: '#ffffff' }, dark: { line: '#4ade80', casing: '#0b1f12' } } as const;
const FIT_PADDING = 28;
/** The zoom the following map starts at (street level) */
const FOLLOW_ZOOM = 15.5;

export function createRouteMap(box: HTMLElement, opts: RouteMapOptions): RouteMap {
  // The worker is a file of its own next to the app (the policy allows workers from the app's origin only)
  setWorkerUrl(new URL(workerUrl, document.baseURI).href);

  const map = new MapLibreMap({
    container: box,
    style: opts.style,
    locale: opts.locale,
    cooperativeGestures: true,
    keyboard: !opts.follow,
    dragPan: !opts.follow,
    dragRotate: false,
    touchPitch: false,
    pitchWithRotate: false,
    maxPitch: 0,
    attributionControl: { compact: true },
  });
  map.touchZoomRotate.disableRotation();
  map.addControl(new NavigationControl({ showCompass: false, showZoom: true }), 'top-right');
  map.on('error', () => { countError('map-style'); opts.onError(); });

  let loaded = false;
  let pending: Route | null = null;
  /** The route on show, and whether the person has moved or zoomed the map since it was fitted */
  let shown: Route | null = null;
  let touched = false;
  /** The following map has been centred on the position once */
  let followed = false;
  /** The glide of the following map to the position, how long a step takes (measured), when it changed last, the frame that is due */
  let segment: Segment = { from: { lat: 0, lon: 0 }, to: { lat: 0, lon: 0 }, start: 0, ms: 0 };
  let glide = START_GLIDE_MS;
  let changedAt = 0;
  let frame = 0;
  let marker: Marker | null = null;
  /** The waypoints of the route on show, a small marker each with its name as the tooltip */
  let waypointMarkers: Marker[] = [];
  /** Where a loop starts and finishes; null for a route from one place to another */
  let loopMarker: Marker | null = null;

  /**
   * One frame of the following map: the camera follows the glide in steps of a few whole pixels, in both directions at once,
   * and only when there is one (a redraw of a large map costs a lot, and a camera that moves by fractions of a pixel makes
   * thin edges and the frames of labels shimmer). The dot sits at the camera's centre and moves with it. It stops when the
   * glide has arrived and the camera is where it should be.
   */
  function follow(now: number) {
    frame = 0;
    if (!marker || !followed) return;
    const at = positionAt(segment, now);
    let moved = false;
    if (!map.isMoving()) {
      const centre = map.project(map.getCenter());
      const goal = map.project([at.lon, at.lat]);
      const { x: dx, y: dy } = stepToward(goal.x - centre.x, goal.y - centre.y);
      if (dx !== 0 || dy !== 0) { map.jumpTo({ center: map.unproject([centre.x + dx, centre.y + dy]) }); moved = true; }
      const c = map.getCenter();
      marker.setLngLat([c.lng, c.lat]);
    }
    if (moved || !arrived(segment, now) || map.isMoving()) frame = requestAnimationFrame(follow);
  }

  function glideTo(pos: Pos) {
    const now = performance.now();
    glide = glideMs(glide, now - changedAt);
    changedAt = now;
    segment = { from: positionAt(segment, now), to: pos, start: now, ms: glide };
    if (!frame) frame = requestAnimationFrame(follow);
  }

  function draw(route: Route) {
    const data = routeLine(route.points);
    const source = map.getSource(SOURCE);
    if (source && 'setData' in source) {
      (source as unknown as { setData(d: unknown): void }).setData(data);
    } else {
      map.addSource(SOURCE, { type: 'geojson', data: data as never });
      const layout = { 'line-join': 'round', 'line-cap': 'round' } as const;
      map.addLayer({ id: 'route-casing', type: 'line', source: SOURCE, layout, paint: { 'line-color': COLORS[opts.dark ? 'dark' : 'light'].casing, 'line-width': 8, 'line-opacity': 0.9 } });
      map.addLayer({ id: 'route-line', type: 'line', source: SOURCE, layout, paint: { 'line-color': COLORS[opts.dark ? 'dark' : 'light'].line, 'line-width': 4 } });
    }
    drawWaypoints(route);
    drawStartFinish(route);
    fit(route);
    shown = route;
    touched = false;
  }

  function drawWaypoints(route: Route) {
    for (const m of waypointMarkers) m.remove();
    // Only those that are on the route (placeWaypoints), as everywhere else
    waypointMarkers = placeWaypoints(route, analyzeRoute(route)).map(({ waypoint: w }, i) => {
      const el = document.createElement('div');
      el.className = 'map-wp';
      el.title = waypointText(w.name, lang) ?? '';
      if (opts.onWaypoint) { el.addEventListener('click', () => opts.onWaypoint?.(i)); el.style.cursor = 'pointer'; }
      return new Marker({ element: el }).setLngLat([w.lon, w.lat]).addTo(map);
    });
  }

  function drawStartFinish(route: Route) {
    loopMarker?.remove();
    loopMarker = null;
    if (!isLoop(route.points)) return;
    const el = document.createElement('div');
    el.className = 'map-start-finish';
    el.title = opts.startFinish;
    el.setAttribute('role', 'img');
    el.setAttribute('aria-label', opts.startFinish);
    const { lat, lon } = route.points[0]!;
    loopMarker = new Marker({ element: el }).setLngLat([lon, lat]).addTo(map);
  }

  function fit(route: Route) {
    map.fitBounds(routeBounds(route.points), { padding: FIT_PADDING, animate: false, maxZoom: 18 });
  }

  // The map's size changes (window, phone turned): fit the route again, unless the person has set the view themselves
  map.on('dragstart', () => { touched = true; });
  map.on('zoomstart', e => { if ((e as { originalEvent?: unknown }).originalEvent) touched = true; });
  map.on('resize', () => { if (loaded && shown && !touched && !(opts.follow && followed)) fit(shown); });

  map.on('load', () => {
    loaded = true;
    if (pending) { draw(pending); pending = null; }
  });

  return {
    show(route) {
      if (loaded) draw(route); else pending = route;
    },
    mark(pos) {
      if (!pos) { marker?.remove(); marker = null; return; }
      if (!marker) {
        const dot = document.createElement('div');
        dot.className = 'map-dot';
        marker = new Marker({ element: dot }).setLngLat([pos.lon, pos.lat]).addTo(map);
      } else if (!(opts.follow && followed)) {
        marker.setLngLat([pos.lon, pos.lat]);
      }
      if (opts.follow && loaded) {
        // The map follows the position; the first time it also comes close enough to see the street, then the person's zoom stays
        if (!followed) {
          map.jumpTo({ center: [pos.lon, pos.lat], zoom: Math.max(map.getZoom(), FOLLOW_ZOOM) });
          followed = true;
          changedAt = performance.now();
          segment = { from: pos, to: pos, start: changedAt, ms: 0 };
        } else if (!samePosition(segment.to, pos)) {
          glideTo(pos);
        }
      }
    },
    destroy() {
      cancelAnimationFrame(frame);
      frame = 0;
      for (const m of waypointMarkers) m.remove();
      waypointMarkers = [];
      loopMarker?.remove();
      loopMarker = null;
      marker?.remove();
      marker = null;
      map.remove();
    },
  };
}
