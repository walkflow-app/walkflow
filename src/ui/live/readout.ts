// What the training view shows of the belt: the figures (and the stop bar of the other views), the banner over them, which
// of Start and Pause are available, and the speed chart. Display only: nothing here sends anything, and nothing here may get in
// the way of a stop (the drawing of banner and buttons swallows its own errors).

import { drawChart, drawWalkChart } from '../components/chart';
import { currentWalk } from '../../core/history/walk';
import type { Treadmill } from 'ftms-treadmill';
import { t } from '../../i18n/i18n';
import { speedUnit, toDist, toSpeed } from '../../i18n/units';
import { paceColor } from '../components/pace-color';
import { drawRing } from '../components/ring';
import type { SpeedPresets } from '../../core/safety/speed-presets';
import { viewTime } from '../view-time';
import { $, $button } from '../ui';
import type { BeltBanner } from './belt-banner';
import type { Figures } from './live-data';

export interface ReadoutHost {
  tm: Pick<Treadmill, 'state'>;
  figures: Figures;
  banner: Pick<BeltBanner, 'state'>;
  now(): number;
  /** The treadmill said it can change its incline (the figure is hidden until then) */
  inclineReported(): boolean;
  /** The person set incline levels in the settings ("none" hides everything about the incline in training) */
  inclineWanted(): boolean;
  /** The card shows level buttons: the figure is the level too, not the percent (which a level-based treadmill does not mean) */
  inclineShowsLevels(): boolean;
  /** The level of a reported incline, null if there is none */
  inclineLevel(pct: number | undefined): number | null;
  /** The speeds of the three speed buttons (km/h): the ring and the blocks take their colours */
  presets(): SpeedPresets;
}

const LARGE = '(min-width: 1024px) and (min-height: 600px)';

export function setupReadout(host: ReadoutHost) {
  const { tm, banner } = host;
  const { cur, samples } = host.figures;
  /** When the connection came up: the walk of free training begins there (spec 0020, FR-007) */
  let walkSince = 0;
  let wasConnected = false;

  /**
   * Start waits while the belt moves, a start was just sent or a program runs; Pause is there while the belt may be running
   * (the treadmill decides: state.controls). Stop is not touched here: the connection enables it, and nothing takes it away.
   */
  function renderControls() {
    try {
      const a = tm.state.controls;
      $button('start').disabled = !a.start;
      $button('pause').disabled = !a.pause;
    } catch { /* display only */ }
  }

  /** Follows the banner state: kind, colour, text and how strong it is */
  function renderBanner() {
    try {
      const { kind, opacity } = banner.state(host.now());
      const el = $('beltBanner');
      el.hidden = kind === 'none';
      if (kind === 'none') return;
      el.className = `belt-banner ${kind === 'start' ? 'bb-start' : kind === 'offline' ? 'bb-offline' : 'bb-stop'}`;
      el.style.opacity = kind === 'offline' ? '' : String(opacity);
      $('bbText').textContent = kind === 'start' ? t.banner.start : kind === 'stopping' ? t.banner.stopping : kind === 'stopped' ? t.banner.stopped : t.connection.offlineHint;
    } catch { /* display only */ }
  }

  /** The ring of the large layout: the speed relative to the highest allowed one, in the colour of that speed, a mark for the target */
  function renderRing() {
    try {
      const { connected, effectiveMax, target } = tm.state;
      const kmh = connected ? cur.speed : undefined;
      const ring = $('ring');
      $('ringUnit').textContent = speedUnit();
      drawRing(ring, {
        fraction: kmh !== undefined && effectiveMax > 0 ? kmh / effectiveMax : 0,
        tick: connected && target && effectiveMax > 0 ? target / effectiveMax : undefined,
        color: paceColor(kmh ?? 0, host.presets()),
      });
    } catch { /* display only */ }
  }

  function renderStats() {
    // Drawn from the treadmill's data handler, in front of the recording of the second's sample: a missing element must not end it
    try {
      if (tm.state.connected && !wasConnected) walkSince = Date.now();
      wasConnected = tm.state.connected;
      const f = (v: number | undefined, digits: number) => (v === undefined ? '–' : t.number(v, digits));
      const { connected, lastMeasured } = tm.state;
      // Without a connection the current speed is unknown; do not leave the last value standing
      const speed = connected ? f(cur.speed === undefined ? undefined : toSpeed(cur.speed), 1) : '–';
      $('vSpeed').textContent = speed;
      // From 10.0 on: smaller, so it keeps its room inside the ring
      $('vSpeed').classList.toggle('wide', speed.length >= 4);
      $('vDist').textContent = f(cur.dist === undefined ? undefined : toDist(cur.dist), 2);
      const levels = host.inclineShowsLevels();
      const level = levels ? host.inclineLevel(cur.incl) : null;
      $('vIncl').textContent = levels ? (level === null ? '–' : String(level)) : f(cur.incl, 1);
      const label = $('statIncl').querySelector<HTMLElement>('.l')!;
      const key = levels ? 'stats.inclineLevel' : 'stats.incline';
      if (label.dataset.i18n !== key) { label.dataset.i18n = key; label.textContent = levels ? t.stats.inclineLevel : t.stats.incline; }
      $('statIncl').hidden = !host.inclineWanted() || (!host.inclineReported() && cur.incl === undefined);
      $('vTime').textContent = cur.time === undefined ? '–' : viewTime(cur.time);
      $('vHr').textContent = cur.hr === undefined ? '–' : String(cur.hr);
      $('vKcal').textContent = cur.kcal === undefined ? '–' : String(cur.kcal);
      // Stop bar (views other than training)
      $('sbSpeed').textContent = connected && cur.speed !== undefined ? t.control.speed(cur.speed) : '–';
      $('sbMore').textContent = connected && cur.time !== undefined ? t.stopBar.more(viewTime(cur.time), cur.dist ?? 0) : '';
      $('sbState').textContent = (lastMeasured ?? 0) > 0 ? t.stopBar.running : t.stopBar.idle;
      // The workout's first tile; last, so that nothing before it depends on it
      $('vSpeedTile').textContent = $('vSpeed').textContent;
    } catch { /* display only */ }
    renderRing();
  }

  function redrawChart() {
    try {
      const { effectiveMax, target } = tm.state;
      const canvas = $<HTMLCanvasElement>('chart');
      // Free training in a large window draws the walk under way; everything else the last five minutes
      if (document.documentElement.dataset.stage === 'free' && matchMedia(LARGE).matches) drawWalkChart(canvas, currentWalk(samples, walkSince), { limit: effectiveMax });
      else drawChart(canvas, samples, { now: Date.now(), limit: effectiveMax, target: target ?? 0 });
    } catch { /* display only: it is drawn in front of the recording of the sample */ }
  }

  return { renderControls, renderBanner, renderStats, redrawChart };
}
