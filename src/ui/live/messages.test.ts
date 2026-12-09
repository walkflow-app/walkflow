import { describe, expect, it, vi } from 'vitest';
import { needsScroll, stopFailedHandler } from './messages';

describe('the alarm "the stop did not get through"', () => {
  it('shows, logs and reveals when the stop failed', () => {
    const alarm = { hidden: true };
    const log = vi.fn();
    const reveal = vi.fn();
    stopFailedHandler({ alarm, log, reveal })(true);
    expect(alarm.hidden).toBe(false);
    expect(log).toHaveBeenCalledTimes(1);
    expect(reveal).toHaveBeenCalledTimes(1);
  });
  it('hides again when the stop got through, without a log line or a scroll', () => {
    const alarm = { hidden: false };
    const log = vi.fn();
    const reveal = vi.fn();
    stopFailedHandler({ alarm, log, reveal })(false);
    expect(alarm.hidden).toBe(true);
    expect(log).not.toHaveBeenCalled();
    expect(reveal).not.toHaveBeenCalled();
  });
});

describe('when an alarm is scrolled into view', () => {
  it('in the narrow layout the page may be scrolled, so it is; in the large one the column is fixed and the page stays', () => {
    expect(needsScroll(null)).toBe(true);
    expect(needsScroll('static')).toBe(true);
    expect(needsScroll('fixed')).toBe(false);
  });
});
