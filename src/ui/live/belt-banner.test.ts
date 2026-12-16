import { describe, expect, it } from 'vitest';
import { BeltBanner, START_MIN_MS, START_MS, STOP_HOLD_MS } from './belt-banner';

const connected = () => { const b = new BeltBanner(); b.setConnected(true); return b; };

describe('BeltBanner: connection', () => {
  it('shows the "not connected" overlay without a connection, nothing with one', () => {
    const b = new BeltBanner();
    expect(b.state(0)).toEqual({ kind: 'offline', opacity: 1 });
    b.setConnected(true);
    expect(b.state(0)).toEqual({ kind: 'none', opacity: 0 });
  });

  it('forgets a start or stop in progress when the connection is lost', () => {
    const b = connected();
    b.startRequested(0);
    b.setConnected(false);
    expect(b.state(100).kind).toBe('offline');
    b.setConnected(true);
    expect(b.state(200)).toEqual({ kind: 'none', opacity: 0 });
  });
});

describe('BeltBanner: start', () => {
  it('is fully there at the start and fades out evenly over the countdown', () => {
    const b = connected();
    b.startRequested(1000);
    expect(b.state(1000)).toEqual({ kind: 'start', opacity: 1 });
    expect(b.state(1000 + START_MS / 2)).toEqual({ kind: 'start', opacity: 0.5 });
    expect(b.state(1000 + START_MS)).toEqual({ kind: 'none', opacity: 0 });
    expect(b.state(1000 + START_MS + 10_000)).toEqual({ kind: 'none', opacity: 0 });
  });

  it('is gone once the belt moves and the minimum time has passed', () => {
    const b = connected();
    b.startRequested(0);
    b.speed(0, 1000);
    expect(b.state(1000).kind).toBe('start');
    b.speed(0.5, START_MIN_MS);
    expect(b.state(START_MIN_MS)).toEqual({ kind: 'none', opacity: 0 });
  });

  it('stays for the minimum time although the belt already reports a speed', () => {
    const b = connected();
    b.startRequested(1000);
    b.speed(2, 1200);
    expect(b.state(1200).kind).toBe('start');
    expect(b.state(1000 + START_MIN_MS - 1).kind).toBe('start');
    expect(b.state(1000 + START_MIN_MS)).toEqual({ kind: 'none', opacity: 0 });
  });

  it('a Stop, a Pause or a lost connection ends it at once, the minimum time does not delay them', () => {
    const b = connected();
    b.startRequested(0);
    b.speed(2, 500);
    b.stopRequested(600);
    expect(b.state(600).kind).toBe('stopping');
    const c = connected();
    c.startRequested(0);
    c.speed(2, 500);
    c.setConnected(false);
    expect(c.state(600).kind).toBe('offline');
    c.setConnected(true);
    expect(c.state(700)).toEqual({ kind: 'none', opacity: 0 });
  });

  it('a new start begins its own minimum time', () => {
    const b = connected();
    b.startRequested(0);
    b.speed(2, 100);
    b.startRequested(10_000);
    b.speed(0, 10_100);
    expect(b.state(10_000 + START_MIN_MS - 1).kind).toBe('start');
    // no speed seen in this start: it runs on to the end of the countdown
    expect(b.state(10_000 + START_MIN_MS + 500).kind).toBe('start');
  });

  it('a hint of a stop at the treadmill during the minimum time is not lost once the belt moves', () => {
    const b = connected();
    b.startRequested(0);
    b.speed(2, 200);
    b.stopHinted(1000);
    b.speed(1, 1500);
    expect(b.state(1500).kind).toBe('stopping');
    expect(b.state(1500).opacity).toBeGreaterThan(0);
  });

  it('never goes below 0 or above 1, whatever the clock does', () => {
    const b = connected();
    b.startRequested(1000);
    expect(b.state(500).opacity).toBe(1);
  });
});

describe('BeltBanner: stop', () => {
  it('starts without colour and gets more red the slower the belt is', () => {
    const b = connected();
    b.speed(4, 0);
    b.stopRequested(1000);
    expect(b.state(1000)).toEqual({ kind: 'stopping', opacity: 0 });
    b.speed(3, 1500);
    expect(b.state(1500)).toEqual({ kind: 'stopping', opacity: 0.25 });
    b.speed(1, 2500);
    expect(b.state(2500)).toEqual({ kind: 'stopping', opacity: 0.75 });
  });

  it('is fully red when the belt stands, stays for 3 seconds, then is gone', () => {
    const b = connected();
    b.speed(4, 0);
    b.stopRequested(0);
    b.speed(0, 3000);
    expect(b.state(3000)).toEqual({ kind: 'stopped', opacity: 1 });
    expect(b.state(3000 + STOP_HOLD_MS - 1)).toEqual({ kind: 'stopped', opacity: 1 });
    expect(b.state(3000 + STOP_HOLD_MS)).toEqual({ kind: 'none', opacity: 0 });
  });

  it('does not go back to less red when the reading jumps up a little', () => {
    const b = connected();
    b.speed(4, 0);
    b.stopRequested(0);
    b.speed(1, 1000);
    b.speed(1.6, 1500);
    expect(b.state(1500).opacity).toBe(0.75);
  });

  it('has nothing to show when the belt is not moving or its speed is not known', () => {
    const idle = connected();
    idle.speed(0, 0);
    idle.stopRequested(100);
    expect(idle.state(100).kind).toBe('none');
    const unknown = connected();
    unknown.stopRequested(100);
    expect(unknown.state(100).kind).toBe('none');
  });

  it('gives up when the treadmill never reports that the belt stands', () => {
    const b = connected();
    b.speed(4, 0);
    b.stopRequested(0);
    expect(b.state(5000).kind).toBe('stopping');
    expect(b.state(60_000).kind).toBe('none');
  });

  it('ends the stop when a start follows, and the start when a stop follows', () => {
    const b = connected();
    b.speed(4, 0);
    b.stopRequested(0);
    b.startRequested(500);
    expect(b.state(500).kind).toBe('start');
    b.speed(4, 600);
    b.stopRequested(1000);
    expect(b.state(1000).kind).toBe('stopping');
  });

  it('a second stop while stopping does not start the red over', () => {
    const b = connected();
    b.speed(4, 0);
    b.stopRequested(0);
    b.speed(2, 1000);
    b.stopRequested(1100);
    expect(b.state(1100).opacity).toBe(0.5);
  });
});

describe('BeltBanner: a stop at the treadmill itself (the Post-Workout hint)', () => {
  it('starts without colour at the hint and gets redder as the belt slows, then says it stands and is gone', () => {
    const b = connected();
    b.speed(3.5, 0);
    b.stopHinted(1000);
    expect(b.state(1000)).toEqual({ kind: 'stopping', opacity: 0 });
    b.speed(2.8, 2000);
    expect(b.state(2000).opacity).toBeCloseTo(0.2, 5);
    b.speed(1, 4000);
    expect(b.state(4000).opacity).toBeCloseTo(1 - 1 / 3.5, 5);
    b.speed(0, 7000);
    expect(b.state(7000)).toEqual({ kind: 'stopped', opacity: 1 });
    expect(b.state(7000 + STOP_HOLD_MS)).toEqual({ kind: 'none', opacity: 0 });
  });

  it('shows nothing when the belt does not move or its speed is not known', () => {
    const idle = connected();
    idle.speed(0, 0);
    idle.stopHinted(100);
    expect(idle.state(100).kind).toBe('none');
    const unknown = connected();
    unknown.stopHinted(100);
    expect(unknown.state(100).kind).toBe('none');
  });

  it('leaves a start under way alone: the hint can come while the treadmill counts down', () => {
    const b = connected();
    b.startRequested(0);
    b.stopHinted(500);
    expect(b.state(500).kind).toBe('start');
  });

  it('does not begin again after the app stopped the belt itself', () => {
    const b = connected();
    b.speed(4, 0);
    b.stopRequested(1000);
    b.speed(2, 2000);
    b.stopHinted(2500);
    expect(b.state(2500)).toEqual({ kind: 'stopping', opacity: 0.5 });
  });

  it('shows no colour when the belt does not slow down, and ends by itself', () => {
    const b = connected();
    b.speed(3.5, 0);
    b.stopHinted(1000);
    b.speed(3.5, 3000);
    expect(b.state(3000)).toEqual({ kind: 'stopping', opacity: 0 });
    expect(b.state(60_000).kind).toBe('none');
  });

  it('gives a stop that follows a hint with a belt that went on its own banner, from the speed it has then', () => {
    const b = connected();
    b.speed(3.5, 0);
    b.stopHinted(1000);
    b.speed(6, 5000);
    b.stopRequested(15_000);
    b.speed(3, 16_000);
    expect(b.state(16_000)).toEqual({ kind: 'stopping', opacity: 0.5 });
    expect(b.state(15_000 + 19_000).kind).toBe('stopping');
    b.speed(0, 26_000);
    expect(b.state(26_000)).toEqual({ kind: 'stopped', opacity: 1 });
  });

  it('keeps the banner of a stop that is under way when the app stops the belt as well', () => {
    const b = connected();
    b.speed(4, 0);
    b.stopHinted(1000);
    b.speed(2, 2000);
    b.stopRequested(2500);
    expect(b.state(2500)).toEqual({ kind: 'stopping', opacity: 0.5 });
    b.speed(1, 3000);
    expect(b.state(3000).opacity).toBe(0.75);
  });

  it('is forgotten when the connection is lost', () => {
    const b = connected();
    b.speed(3.5, 0);
    b.stopHinted(1000);
    b.setConnected(false);
    b.setConnected(true);
    expect(b.state(1500).kind).toBe('none');
  });
});

