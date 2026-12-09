import { describe, expect, it } from 'vitest';
import { waypointCard, waypointView, placeWaypoints, waypointText, WAYPOINT_MAX_OFFSET } from './route-waypoints';
import { analyzeRoute, type Route, type Waypoint } from './routes';

// A straight route along a meridian: 0.001° of latitude is about 111 m
const line = (n = 11): Route => ({
  id: 'r', name: 'Line', updated: 0,
  points: Array.from({ length: n }, (_, i) => ({ lat: 52 + i * 0.001, lon: 13 })),
});
const wp = (lat: number, lon: number, name: Record<string, string> = { en: 'Here' }, text?: Record<string, string>): Waypoint => ({ lat, lon, name, ...(text ? { text } : {}) });
const place = (route: Route) => placeWaypoints(route, analyzeRoute(route));

describe('placeWaypoints', () => {
  it('puts a waypoint at the metres along the route where the nearest point of the route is', () => {
    const r = { ...line(), waypoints: [wp(52.005, 13)] };
    const [p] = place(r);
    expect(p!.meters).toBeGreaterThan(550);
    expect(p!.meters).toBeLessThan(560);
    expect(p!.offset).toBeLessThan(1);
  });

  it('projects onto the segment: a point between two track points is between them', () => {
    const r = { ...line(3), waypoints: [wp(52.0015, 13)] };
    const [p] = place(r);
    expect(p!.meters).toBeGreaterThan(160);
    expect(p!.meters).toBeLessThan(173);
  });

  it('keeps a waypoint a little beside the route, and says how far it is', () => {
    const r = { ...line(), waypoints: [wp(52.005, 13.0005)] };
    const [p] = place(r);
    expect(p!.offset).toBeGreaterThan(30);
    expect(p!.offset).toBeLessThan(40);
  });

  it('leaves out a waypoint that is too far from the route to belong to it', () => {
    expect(WAYPOINT_MAX_OFFSET).toBe(150);
    const r = { ...line(), waypoints: [wp(52.005, 13.01), wp(52.005, 13)] };
    expect(place(r)).toHaveLength(1);
  });

  it('sorts by position along the route, whatever the order in the file', () => {
    const r = { ...line(), waypoints: [wp(52.008, 13, { en: 'C' }), wp(52.002, 13, { en: 'A' }), wp(52.005, 13, { en: 'B' })] };
    expect(place(r).map(p => p.waypoint.name.en)).toEqual(['A', 'B', 'C']);
  });

  it('puts a waypoint before the start at the start and one past the end at the end', () => {
    const r = { ...line(), waypoints: [wp(51.9995, 13), wp(52.0105, 13)] };
    const placed = place(r);
    expect(placed[0]!.meters).toBe(0);
    expect(placed[1]!.meters).toBeCloseTo(analyzeRoute(r).total, 0);
  });

  it('a loop: a point at the start is the start, not the end', () => {
    const loop: Route = { id: 'l', name: 'Loop', updated: 0, points: [[52, 13], [52.001, 13], [52.001, 13.001], [52, 13.001], [52, 13]].map(([lat, lon]) => ({ lat: lat!, lon: lon! })) };
    const [p] = place({ ...loop, waypoints: [wp(52, 13)] });
    expect(p!.meters).toBe(0);
  });

  it('is empty for a route without waypoints', () => {
    expect(place(line())).toEqual([]);
    expect(place({ ...line(), waypoints: [] })).toEqual([]);
  });
});

describe('waypointCard: what the card of the training view says', () => {
  const r = { ...line(), waypoints: [wp(52.002, 13, { en: 'A' }), wp(52.006, 13, { en: 'B' })] };
  const placed = place(r);
  const a = placed[0]!.meters;
  const b = placed[1]!.meters;

  it('says what is next and how far, while a waypoint is ahead', () => {
    const c = waypointCard(placed, 100);
    expect(c?.kind).toBe('next');
    expect(c?.item.waypoint.name.en).toBe('A');
    expect(c!.ahead).toBeCloseTo(a - 100, 0);
  });

  it('is "here" from 15 m before a waypoint to 150 m after it', () => {
    expect(waypointCard(placed, a - 16)?.kind).toBe('next');
    expect(waypointCard(placed, a - 15)?.kind).toBe('here');
    expect(waypointCard(placed, a)?.kind).toBe('here');
    expect(waypointCard(placed, a + 149)).toMatchObject({ kind: 'here', item: { waypoint: { name: { en: 'A' } } } });
    expect(waypointCard(placed, a + 151)).toMatchObject({ kind: 'next', item: { waypoint: { name: { en: 'B' } } } });
  });

  it('the next waypoint takes over as soon as it is reached, even within 150 m of the one before', () => {
    const close = place({ ...line(), waypoints: [wp(52.002, 13, { en: 'A' }), wp(52.0032, 13, { en: 'B' })] });
    const [first, second] = close;
    expect(second!.meters - first!.meters).toBeLessThan(150);
    expect(waypointCard(close, second!.meters - 14)).toMatchObject({ kind: 'here', item: { waypoint: { name: { en: 'B' } } } });
    expect(waypointCard(close, second!.meters - 16)?.kind).toBe('here');
    expect(waypointCard(close, second!.meters - 16)?.item.waypoint.name.en).toBe('A');
  });

  it('is nothing after the last one has been left behind, and nothing for a route without any', () => {
    expect(waypointCard(placed, b + 200)).toBeNull();
    expect(waypointCard([], 0)).toBeNull();
  });
});

describe('waypointView: the card with a waypoint the person clicked', () => {
  const r = { ...line(), waypoints: [wp(52.002, 13, { en: 'A' }), wp(52.006, 13, { en: 'B' })] };
  const placed = place(r);
  const [a, b] = placed as [typeof placed[0], typeof placed[0]];

  it('without a click it is the card: next with the metres to go, here with the text', () => {
    expect(waypointView(placed, 100, null, false)).toMatchObject({ kind: 'next', item: a, showText: false });
    expect(waypointView(placed, a.meters + 5, null, false)).toMatchObject({ kind: 'here', item: a, showText: true });
  });

  it('a clicked waypoint stays with its text, whether it is ahead or passed', () => {
    expect(waypointView(placed, 100, b, false)).toMatchObject({ kind: 'next', item: b, showText: true, pinned: b });
    expect(waypointView(placed, b.meters + 200, a, false)).toMatchObject({ kind: 'passed', item: a, showText: true, pinned: a });
  });

  it('a clicked waypoint that is being passed reads "here"', () => {
    expect(waypointView(placed, a.meters + 3, a, false)).toMatchObject({ kind: 'here', item: a, pinned: a });
  });

  it('is let go once a later waypoint is reached, which takes over', () => {
    const v = waypointView(placed, b.meters - 5, a, false);
    expect(v).toMatchObject({ kind: 'here', item: b, pinned: null });
  });

  it('after the end there is nothing but a clicked waypoint, and nothing without waypoints', () => {
    expect(waypointView(placed, b.meters + 500, null, true)).toBeNull();
    expect(waypointView(placed, b.meters + 500, a, true)).toMatchObject({ item: a });
    expect(waypointView([], 0, null, false)).toBeNull();
  });
});

describe('waypointText', () => {
  it('is the language of the app, else English, else the first one there is', () => {
    expect(waypointText({ de: 'Hallo', en: 'Hello' }, 'de')).toBe('Hallo');
    expect(waypointText({ en: 'Hello', fr: 'Salut' }, 'de')).toBe('Hello');
    expect(waypointText({ fr: 'Salut' }, 'de')).toBe('Salut');
    expect(waypointText({ und: 'Hi', fr: 'Salut' }, 'de')).toBe('Hi');
  });

  it('is nothing without a text', () => {
    expect(waypointText(undefined, 'en')).toBeUndefined();
    expect(waypointText({}, 'en')).toBeUndefined();
  });
});
