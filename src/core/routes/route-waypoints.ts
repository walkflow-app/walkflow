// Waypoints of a route: places along it that are worth a word (a bridge, a view, where the path turns). A waypoint is a point
// on the map with a name and an optional text in several languages. Where it is along the route is worked out here from the
// route itself, so it stays right when the route is improved or simplified. Pure: no DOM, nothing sent to the treadmill.

import type { Lang } from '../../i18n/i18n';
import { plainName, type Route, type RouteStats, type Waypoint } from './routes';

/** A waypoint further than this from the route does not belong to it and is left out */
export const WAYPOINT_MAX_OFFSET = 150;
/** Metres per degree of latitude on a sphere of the earth's radius, like the distances in routes.ts */
const METERS_PER_DEGREE = (Math.PI / 180) * 6_371_000;
/** A later place on a loop has to be this much closer to count as better than an earlier one */
const TIE = 0.5;

export interface PlacedWaypoint {
  waypoint: Waypoint;
  /** Metres from the start of the route */
  meters: number;
  /** How far from the route the waypoint is, in metres */
  offset: number;
}

/** The waypoints of a route along it, in the order of the route; those too far away are left out */
export function placeWaypoints(route: Route, stats: RouteStats): PlacedWaypoint[] {
  const pts = route.points;
  const placed: PlacedWaypoint[] = [];
  for (const waypoint of route.waypoints ?? []) {
    const kx = METERS_PER_DEGREE * Math.cos((waypoint.lat * Math.PI) / 180);
    // The route's points in metres east and north of the waypoint
    const xy = (i: number): [number, number] => [(pts[i]!.lon - waypoint.lon) * kx, (pts[i]!.lat - waypoint.lat) * METERS_PER_DEGREE];
    let best = { offset: Infinity, meters: 0 };
    for (let i = 0; i + 1 < pts.length; i++) {
      const [ax, ay] = xy(i), [bx, by] = xy(i + 1);
      const dx = bx - ax, dy = by - ay;
      const len2 = dx * dx + dy * dy;
      const t = len2 > 0 ? Math.min(1, Math.max(0, -(ax * dx + ay * dy) / len2)) : 0;
      const offset = Math.hypot(ax + t * dx, ay + t * dy);
      if (offset < best.offset - TIE) best = { offset, meters: stats.cum[i]! + t * (stats.cum[i + 1]! - stats.cum[i]!) };
    }
    if (best.offset <= WAYPOINT_MAX_OFFSET) placed.push({ waypoint, ...best });
  }
  return placed.sort((a, b) => a.meters - b.meters);
}

/** A waypoint counts as "here" from this far before it ... */
const HERE_BEFORE = 15;
/** ... to this far after it, or until the next one is reached */
const HERE_AFTER = 150;

export interface WaypointCard {
  /** "here": the person is at the waypoint (name and text); "next": it is still ahead */
  kind: 'here' | 'next';
  item: PlacedWaypoint;
  /** Metres to go to the waypoint (0 once it is reached) */
  ahead: number;
}

/**
 * What the card of the training view says: the waypoint the person is at (15 m before to 150 m after it, until the next one is
 * reached, which then takes over), else the next one with the metres to go; null when none is left.
 */
export function waypointCard(placed: readonly PlacedWaypoint[], covered: number): WaypointCard | null {
  const reached = placed.filter(p => p.meters - HERE_BEFORE <= covered);
  const current = reached.at(-1);
  if (current && covered <= current.meters + HERE_AFTER) return { kind: 'here', item: current, ahead: Math.max(0, current.meters - covered) };
  const next = placed[reached.length];
  return next ? { kind: 'next', item: next, ahead: Math.max(0, next.meters - covered) } : null;
}

export interface WaypointView {
  /** "here": at the waypoint; "next": still ahead; "passed": a clicked one that lies behind */
  kind: 'here' | 'next' | 'passed';
  item: PlacedWaypoint;
  ahead: number;
  /** The text is shown (at a waypoint, and for one that was clicked) */
  showText: boolean;
  /** The clicked waypoint that still counts, null once it was let go */
  pinned: PlacedWaypoint | null;
}

/**
 * What the card shows: the card of waypointCard, or the waypoint the person clicked (until it is clicked again, or a later waypoint
 * is reached and takes over). `done`: the route is finished, so only a clicked waypoint is left to show.
 */
export function waypointView(placed: readonly PlacedWaypoint[], covered: number, pinned: PlacedWaypoint | null, done: boolean): WaypointView | null {
  const card = done ? null : waypointCard(placed, covered);
  const kept = pinned && card?.kind === 'here' && card.item !== pinned && card.item.meters > pinned.meters ? null : pinned;
  const item = kept ?? card?.item;
  if (!item) return null;
  const here = kept ? Math.abs(item.meters - covered) <= HERE_BEFORE : card?.kind === 'here';
  return { kind: here ? 'here' : item.meters < covered ? 'passed' : 'next', item, ahead: Math.max(0, item.meters - covered), showText: here || kept !== null, pinned: kept };
}

/** A text of a waypoint in the language of the app, else the plain one, else English, else any */
export function waypointText(texts: Readonly<Record<string, string>> | undefined, lang: Lang): string | undefined {
  return texts && (texts[lang] ?? plainName(texts));
}
