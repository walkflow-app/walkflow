// The route in the training view: the map as the stage (or the route's shape where there is no map), the brightness of the dimmed
// map and the card with the waypoint. Moved out of route-ui.ts. Display only; it reads the position the route card already has
// and never reaches the treadmill. The map is requested only for a route that is chosen for training (mapWanted).

import {
  MAP_BRIGHTNESS_STORAGE_KEY, mapDimmed, mapWanted, readMapBrightness, type MapLoad,
} from '../../core/routes/map-config';
import { placeWaypoints, waypointText, waypointView, type PlacedWaypoint } from '../../core/routes/route-waypoints';
import type { Route, RouteStats } from '../../core/routes/routes';
import { lang, t } from '../../i18n/i18n';
import { fmtDistance } from '../../core/training/program';
import { el } from '../components/elements';
import { store } from '../store';
import { isDark } from '../theme';
import { $ } from '../ui';
import { createMapSlot, mapStyles, pickStyle, setMapBrightness, type MapSlot } from './route-map';
import { createOutline } from './route-outline';

export interface TrainingStageHost {
  /** The chosen route while the training view is about a route */
  shown(): { route: Route; stats: RouteStats } | null;
  /** When the map is requested */
  loadMode(): MapLoad;
  /** The pinned waypoint changed: draw the card again */
  redraw(): void;
}

export function setupTrainingStage(host: TrainingStageHost) {
  /** The walk has begun (Start was pressed for this route) */
  let walking = false;
  /** Whether the map was asked for: the slot reports its problem back, which draws again */
  let requested = false;
  /** The waypoint the person clicked: its text shows until it is clicked again or a later waypoint is reached */
  let pinned: PlacedWaypoint | null = null;
  /** The waypoints of the route, placed along it once (not at every update from the treadmill) */
  let placedFor: { route: Route; placed: PlacedWaypoint[] } | null = null;
  let problem: string | null = null;

  const shape = createOutline($('routeShape'));
  const slot: MapSlot | null = mapStyles
    ? createMapSlot($('routeMap'), pickStyle, message => { if (message !== problem) { problem = message; renderMaps(); } }, true, index => {
      const item = placedFor?.placed[index];
      pinned = !item || pinned === item ? null : item;
      host.redraw();
    })
    : null;

  const brightness = $<HTMLInputElement>('mapBrightness');
  brightness.value = String(readMapBrightness(store.get(MAP_BRIGHTNESS_STORAGE_KEY)));
  setMapBrightness(Number(brightness.value));
  brightness.oninput = () => {
    const v = readMapBrightness(brightness.value);
    setMapBrightness(v);
    store.set(MAP_BRIGHTNESS_STORAGE_KEY, String(v));
  };

  /** What the training view's map shows now: the map once it is asked for, else the route's shape */
  function renderMaps() {
    const chosen = host.shown();
    const wanted = mapWanted({ stylesInBuild: mapStyles !== null, routeChosen: chosen !== null, loadMode: host.loadMode(), walking });
    // Only on a change: the slot reports its problem back (onProblem), which draws this again
    if (wanted !== requested) { requested = wanted; slot?.setEnabled(wanted); }
    const failed = wanted ? problem : null;
    $('routeShape').hidden = !chosen || (wanted && !failed);
    const note = $('routeMapNote');
    note.textContent = failed ?? (chosen && !wanted && mapStyles ? t.routes.mapLater : '');
    note.hidden = !note.textContent;
    $('mapBrightnessBox').hidden = !chosen || !wanted || !!failed || !mapStyles || !mapDimmed(mapStyles, isDark());
  }

  /** The card: the waypoint the person is at, else the next one; a waypoint that was clicked shows with its text. The old
   *  layout has the same in the stage (#routeWaypoint), the large one in the message column (#routeCard). */
  function renderCard(route: Route, stats: RouteStats, covered: number, done: boolean) {
    if (placedFor?.route !== route) { placedFor = { route, placed: placeWaypoints(route, stats) }; pinned = null; }
    const view = waypointView(placedFor.placed, covered, pinned, done);
    pinned = view?.pinned ?? null;
    const boxes = [$('routeWaypoint'), $('routeCard')];
    for (const box of boxes) box.hidden = !view;
    if (!view) return;
    const name = waypointText(view.item.waypoint.name, lang) ?? '';
    const head = view.kind === 'here' ? t.routes.waypointHere(name) : view.kind === 'passed' ? t.routes.waypointPassed(name) : t.routes.waypointNext(name, fmtDistance(view.ahead));
    const text = view.showText ? waypointText(view.item.waypoint.text, lang) : undefined;
    for (const box of boxes) {
      box.replaceChildren(
        el('div', { className: 'rw-next', textContent: head }),
        ...(text ? [el('div', { className: 'hint', textContent: text })] : []),
      );
    }
  }

  return {
    renderMaps, renderCard,
    /** A route is chosen or changed: the map and the shape show it, the walk has not begun */
    setRoute(route: Route | null) { slot?.setRoute(route); shape.set(route); },
    /** The position on the route; null removes it */
    mark(pos: { lat: number; lon: number } | null) { slot?.mark(pos); shape.mark(pos); },
    /** A new route, or a new start of the same one: nothing is pinned, the walk has not begun */
    reset() { walking = false; pinned = null; },
    /** Start was pressed for the route: with "Load the map: when walking starts" the map is asked for now */
    walkStarted() { if (!walking) { walking = true; renderMaps(); } },
    /** Language or theme changed: the map is built again in the new style */
    rebuild() { slot?.rebuild(); renderMaps(); },
    hideCard() { $('routeCard').hidden = true; },
  };
}
