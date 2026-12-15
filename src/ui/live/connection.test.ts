import { beforeEach, describe, expect, it, vi } from 'vitest';

// The DOM, the adapters and the dialogs are not what is tested here: when the usage count is raised is.
vi.mock('ftms-treadmill/sim', () => ({ SimulatorAdapter: function SimulatorAdapter() { /* not used: the stub treadmill ignores the adapter */ } }));
vi.mock('ftms-treadmill/web-bluetooth', () => ({ WebBluetoothAdapter: class { availability() { return 'ok'; } } }));
vi.mock('../disclaimer', () => ({ ensureDisclaimer: () => Promise.resolve(true) }));
vi.mock('../desktop', () => ({ desktop: null }));
vi.mock('../components/dialogs', () => ({ choose: vi.fn(), confirmDialog: vi.fn() }));
vi.mock('../i18n-dom', () => ({ bindText: vi.fn() }));
vi.mock('../ui', () => {
  const el = () => ({ disabled: false, hidden: false, scrollIntoView: vi.fn(), closest: () => null });
  const els = new Map<string, ReturnType<typeof el>>();
  const get = (id: string) => { if (!els.has(id)) els.set(id, el()); return els.get(id)!; };
  return { $: get, $button: get, log: vi.fn() };
});

import { $ } from '../ui';
import { setupConnection, type ConnectionHost } from './connection';

function rig(connect: () => Promise<unknown>) {
  const order: string[] = [];
  let info = {};
  const host = {
    tm: { state: { connected: false, maybeRunning: false }, connect: vi.fn(() => { order.push('connect'); return connect(); }), disconnect: vi.fn(), on: vi.fn() },
    banner: { setConnected: vi.fn() },
    runner: { abort: vi.fn() },
    speed: { applyLimits: vi.fn() },
    incline: { reset: vi.fn(), onConnected: vi.fn() },
    background: { acquireWakeLock: () => Promise.resolve(), releaseWakeLock: vi.fn() },
    recorder: { finish: vi.fn() },
    live: {
      setSource: vi.fn(),
      resetDeviceInfo: vi.fn(() => { info = {}; order.push('reset'); }),
      deviceInfo: () => info,
    },
    count: vi.fn(() => { order.push('count'); }),
    stop: vi.fn(),
    now: () => 0,
    renderStats: vi.fn(), renderBanner: vi.fn(), renderControls: vi.fn(), renderSettingsLock: vi.fn(), demo: vi.fn(),
  };
  const conn = setupConnection(host as unknown as ConnectionHost);
  return { host, conn, order, setInfo: (i: object) => { info = i; } };
}

beforeEach(() => {
  vi.stubGlobal('document', { documentElement: { classList: { toggle: vi.fn() }, dataset: {} }, querySelectorAll: () => [] });
});

describe('the treadmill count', () => {
  it('is raised once, after connect resolved, with what the treadmill reported', async () => {
    // The notices come while connecting, after the reset
    const r = rig(() => { r.setInfo({ manufacturer: 'FITHOME', model: 'JJ-BT2-DL' }); return Promise.resolve({ deviceName: 'JJ-BT2-4F2A' }); });
    await r.conn.connect('ble');
    expect(r.host.count).toHaveBeenCalledTimes(1);
    expect(r.host.count).toHaveBeenCalledWith('tm.fithome.jj-bt2-dl');
    expect(r.order).toEqual(['reset', 'connect', 'count']);
  });

  it('is tm.unknown when no Device Information came', async () => {
    const r = rig(() => Promise.resolve({}));
    await r.conn.connect('ble');
    expect(r.host.count).toHaveBeenCalledWith('tm.unknown');
  });

  it('is tm.demo for the demo, whatever the simulator reports', async () => {
    const r = rig(() => { r.setInfo({ manufacturer: 'Walkflow' }); return Promise.resolve({}); });
    await r.conn.connect('demo');
    expect(r.host.count).toHaveBeenCalledTimes(1);
    expect(r.host.count).toHaveBeenCalledWith('tm.demo');
  });

  it('is not raised when connect fails', async () => {
    const r = rig(() => { r.setInfo({ manufacturer: 'FITHOME', model: 'JJ-BT2-DL' }); return Promise.reject(new Error('no device')); });
    await r.conn.connect('ble');
    expect(r.host.count).not.toHaveBeenCalled();
  });

  it('is not raised before connect resolves', async () => {
    let resolve!: (v: unknown) => void;
    const r = rig(() => new Promise(res => { resolve = res; }));
    const done = r.conn.connect('ble');
    await Promise.resolve();
    expect(r.host.count).not.toHaveBeenCalled();
    resolve({});
    await done;
    expect(r.host.count).toHaveBeenCalledTimes(1);
  });

  it('cannot skip the steps after connecting, whatever it throws', async () => {
    const r = rig(() => Promise.resolve({}));
    r.host.count.mockImplementation(() => { throw new Error('count'); });
    await r.conn.connect('ble');
    expect(r.host.incline.onConnected).toHaveBeenCalledTimes(1);
    expect(r.host.speed.applyLimits).toHaveBeenCalledTimes(1);

    const s = rig(() => Promise.resolve({}));
    s.host.live.deviceInfo = () => { throw new Error('info'); };
    await s.conn.connect('ble');
    expect(s.host.incline.onConnected).toHaveBeenCalledTimes(1);
    expect(s.host.speed.applyLimits).toHaveBeenCalledTimes(1);
  });
});

// What the stage shows around the connection (conn-state.ts, data-conn on <html>): the module is hidden while it says "fresh", so
// "fresh" must never be there while the treadmill is connected, and a break that may leave the belt running is never "fresh".
describe('the connection alarm after a loss while the belt ran', () => {
  const up = (r: ReturnType<typeof rig>) => { r.host.tm.state.connected = true; return Promise.resolve({}); };
  /** What the library says when the connection breaks; its event emitter catches what a handler throws, so the rest of the handler is lost */
  const broke = (r: ReturnType<typeof rig>) => {
    r.host.tm.state.connected = false;
    const handler = r.host.tm.on.mock.calls.find(c => c[0] === 'disconnected')![1] as (e: { wasRunning: boolean }) => void;
    try { handler({ wasRunning: true }); } catch { /* the emitter swallows it */ }
  };

  it('is shown although the program\'s abort throws (the status hook draws the stage)', async () => {
    const r = rig(() => up(r));
    await r.conn.connect('ble');
    $('alarm').hidden = true;
    r.host.runner.abort.mockImplementation(() => { throw new Error('#progStatus missing in the DOM'); });
    broke(r);
    expect($('alarm').hidden).toBe(false);
  });

  it('is shown although the figures cannot be drawn', async () => {
    const r = rig(() => up(r));
    await r.conn.connect('ble');
    $('alarm').hidden = true;
    r.host.renderStats.mockImplementation(() => { throw new Error('#vSpeed missing in the DOM'); });
    broke(r);
    expect($('alarm').hidden).toBe(false);
  });
});

describe('the demo flag (the log and the console show with the demo treadmill)', () => {
  const up = (r: ReturnType<typeof rig>) => { r.host.tm.state.connected = true; return Promise.resolve({}); };

  it('is on after a demo connect and off after a real one', async () => {
    const r = rig(() => up(r));
    await r.conn.connect('demo');
    expect(r.host.demo).toHaveBeenLastCalledWith(true);
    const s = rig(() => up(s));
    await s.conn.connect('ble');
    expect(s.host.demo).toHaveBeenLastCalledWith(false);
  });

  it('goes off when the connection ends', async () => {
    const r = rig(() => up(r));
    await r.conn.connect('demo');
    r.host.tm.state.connected = false;
    (r.host.tm.on.mock.calls.find(c => c[0] === 'disconnected')![1] as (e: { wasRunning: boolean }) => void)({ wasRunning: false });
    expect(r.host.demo).toHaveBeenLastCalledWith(false);
  });

  it('is off before a connect is tried, so a failed connect never leaves it on', async () => {
    const r = rig(() => Promise.reject(new Error('no device')));
    await r.conn.connect('ble').catch(() => undefined);
    expect(r.host.demo.mock.calls[0]).toEqual([false]);
    expect(r.host.demo).toHaveBeenLastCalledWith(false);
  });
});

describe('data-conn follows the connection', () => {
  const state = () => (document.documentElement.dataset as Record<string, string>).conn;
  /** What the library says when the connection ends */
  const disconnected = (r: ReturnType<typeof rig>, wasRunning = false) => {
    r.host.tm.state.connected = false;
    const handler = r.host.tm.on.mock.calls.find(c => c[0] === 'disconnected')![1] as (e: { wasRunning: boolean }) => void;
    handler({ wasRunning });
  };
  const up = (r: ReturnType<typeof rig>) => { r.host.tm.state.connected = true; return Promise.resolve({}); };

  it('starts fresh, is connected after a connect, and stays connected after Understood', async () => {
    const r = rig(() => up(r));
    expect(state()).toBe('fresh');
    await r.conn.connect('ble');
    expect(state()).toBe('connected');
    r.conn.alarmAcknowledged();
    expect(state()).toBe('connected');
  });

  it('is connected when the connect resolved but something after it failed (the catch path with a live connection)', async () => {
    const r = rig(() => up(r));
    r.host.speed.applyLimits.mockImplementation(() => { throw new Error('limits'); });
    await r.conn.connect('ble');
    expect(r.host.tm.state.connected).toBe(true);
    expect(state()).toBe('connected');
  });

  it('a failed connect changes nothing: fresh stays fresh, lost stays lost', async () => {
    const r = rig(() => Promise.reject(new Error('no device')));
    await r.conn.connect('ble');
    expect(state()).toBe('fresh');
    const s = rig(() => up(s));
    await s.conn.connect('ble');
    disconnected(s);
    expect(state()).toBe('lost');
    s.host.tm.connect.mockImplementation(() => Promise.reject(new Error('no device')));
    await s.conn.connect('ble');
    expect(state()).toBe('lost');
  });

  it('a lost connection is lost, Understood ends it, a reconnect is connected', async () => {
    const r = rig(() => up(r));
    await r.conn.connect('ble');
    disconnected(r);
    expect(state()).toBe('lost');
    r.conn.alarmAcknowledged();
    expect(state()).toBe('fresh');
    await r.conn.connect('ble');
    expect(state()).toBe('connected');
  });

  it('the person ending a connection is fresh', async () => {
    const r = rig(() => up(r));
    await r.conn.connect('ble');
    await r.conn.disconnectClicked();
    disconnected(r);
    expect(state()).toBe('fresh');
  });

  it('a break that may leave the belt running is lost, even when the person pressed "Disconnect anyway"', async () => {
    const r = rig(() => up(r));
    await r.conn.connect('ble');
    await r.conn.disconnectClicked();
    disconnected(r, true);
    expect(state()).toBe('lost');
  });

  it('a break after the catch path with a live connection is lost, not fresh', async () => {
    // connect threw although the library says it is connected: the loss tracker was never told, the break still is a loss
    const r = rig(() => { r.host.tm.state.connected = true; return Promise.reject(new Error('late')); });
    await r.conn.connect('ble');
    expect(state()).toBe('connected');
    disconnected(r);
    expect(state()).toBe('lost');
  });
});
