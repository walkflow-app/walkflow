// The colour of a speed on the training screen's ring and blocks: the colours of the three speed buttons, blended between them
// (spec 0020, FR-006). Pure: it gives a CSS colour made of the theme tokens, so every palette, light and dark, follows.
//   up to the first button: the first colour; at the second: the second; halfway to the third: a bright gold; from the third: the third.
// Never the red of Stop and the alarms.

import type { SpeedPresets } from '../../core/safety/speed-presets';

const mix = (to: string, share: number, from: string) => `color-mix(in oklab, var(--${to}) ${Math.round(share * 1000) / 10}%, var(--${from}))`;
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/** The CSS colour for a speed in km/h, given the speeds of the three buttons */
export function paceColor(kmh: number, presets: SpeedPresets): string {
  if (!(kmh > presets.slow)) return 'var(--pace-slow)';
  if (kmh >= presets.run) return 'var(--pace-run)';
  if (kmh < presets.mid) {
    return kmh <= presets.slow ? 'var(--pace-slow)' : mix('pace-mid', clamp01((kmh - presets.slow) / (presets.mid - presets.slow)), 'pace-slow');
  }
  if (kmh === presets.mid) return 'var(--pace-mid)';
  const gold = (presets.mid + presets.run) / 2;
  if (kmh === gold) return 'var(--pace-between)';
  return kmh < gold
    ? mix('pace-between', clamp01((kmh - presets.mid) / (gold - presets.mid)), 'pace-mid')
    : mix('pace-run', clamp01((kmh - gold) / (presets.run - gold)), 'pace-between');
}
