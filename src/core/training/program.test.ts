import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTreadmill, START_MS } from 'ftms-treadmill';
import { SimulatorAdapter } from 'ftms-treadmill/sim';
import { setLanguage, type Text } from '../../i18n/i18n';
import { setUnits } from '../../i18n/units';
import { fmtLength, fmtTime, formatProgram, parseProgram, programLength, ProgramRunner, totalSeconds, type ProgramHost } from './program';

describe('incline in the text format', () => {
  it('reads "incl <percent>" after the speed', () => {
    expect(parseProgram('5 4 incl 2\n400 m 3.5 incl 1,5\n1 3 incl -1')).toEqual([
      { sec: 300, speed: 4, incline: 2 }, { meters: 400, speed: 3.5, incline: 1.5 }, { sec: 60, speed: 3, incline: -1 },
    ]);
  });

  it('leaves it out when it is not there or not a number', () => {
    expect(parseProgram('5 4 incl\n5 4 incl x')).toEqual([{ sec: 300, speed: 4 }, { sec: 300, speed: 4 }]);
  });

  it('formatProgram writes it, and the text parses back to the same steps', () => {
    const steps = [{ sec: 300, speed: 4, incline: 2 }, { meters: 400, speed: 3.5, incline: 0 }, { sec: 20, speed: 3 }];
    expect(formatProgram(steps)).toBe('5 4 incl 2\n400 m 3.5 incl 0\n20 s 3');
    expect(parseProgram(formatProgram(steps))).toEqual(steps);
  });
});

describe('the text format in imperial units', () => {
  afterEach(() => setUnits('metric'));

  it('reads the speed as mph and converts it to km/h', () => {
    setUnits('imperial');
    expect(parseProgram('5 2.5\n30 s 3,1')).toEqual([{ sec: 300, speed: 4.02 }, { sec: 30, speed: 4.99 }]);
  });

  it('knows mi and ft next to m and km, in either system', () => {
    expect(parseProgram('0.25 mi 3\n1320 ft 3\n400 m 3\n1 km 3')).toEqual([
      { meters: 402, speed: 3 }, { meters: 402, speed: 3 }, { meters: 400, speed: 3 }, { meters: 1000, speed: 3 },
    ]);
    setUnits('imperial');
    expect(parseProgram('1 mi 2')).toEqual([{ meters: 1609, speed: 3.22 }]);
  });

  it('keeps "min" a unit of time, not of miles', () => {
    expect(parseProgram('5 min 3')).toEqual([{ sec: 300, speed: 3 }]);
  });

  it('writes mph, and miles or feet, and reads them back close to the same steps', () => {
    setUnits('imperial');
    const steps = [{ sec: 300, speed: 4.02 }, { meters: 1609, speed: 3.22 }, { meters: 100, speed: 4.83 }];
    const text = formatProgram(steps);
    expect(text).toBe('5 2.498\n1 mi 2.001\n328.084 ft 3.001');
    for (const [i, s] of parseProgram(text).entries()) {
      expect(s.speed).toBeCloseTo(steps[i]!.speed, 1);
      expect(s.meters ?? 0).toBeCloseTo(steps[i]!.meters ?? 0, -1);
    }
  });

  it('keeps a step exactly as it was when its line was not touched, so opening and applying changes nothing', () => {
    const steps = [{ sec: 300, speed: 4 }, { meters: 400, speed: 5.6 }, { meters: 1000, speed: 3.5, incline: 1 }];
    setUnits('imperial');
    expect(parseProgram(formatProgram(steps), steps)).toEqual(steps);
    // a changed line is read again, the others stay
    const text = formatProgram(steps).split('\n');
    text[0] = '5 3';
    const out = parseProgram(text.join('\n'), steps);
    expect(out[0]).toEqual({ sec: 300, speed: 4.83 });
    expect(out.slice(1)).toEqual(steps.slice(1));
  });

  it('does not change the metric text: whole numbers, m and km', () => {
    expect(formatProgram([{ sec: 300, speed: 4 }, { meters: 400, speed: 3.5 }, { meters: 1500, speed: 3 }])).toBe('5 4\n400 m 3.5\n1.5 km 3');
  });
});

describe('parseProgram', () => {
  it('reads "minutes km/h" lines', () => {
    expect(parseProgram('2 2.0\n3 3.5\n1 5')).toEqual([
      { sec: 120, speed: 2 }, { sec: 180, speed: 3.5 }, { sec: 60, speed: 5 },
    ]);
  });

  it('accepts decimal commas and tabs, ignores junk lines', () => {
    expect(parseProgram('0,5\t3,5\n# comment\n\n  1.25 4 rest is ignored')).toEqual([
      { sec: 30, speed: 3.5 }, { sec: 75, speed: 4 },
    ]);
  });

  it('empty text → empty program', () => {
    expect(parseProgram('')).toEqual([]);
  });

  it('units: min (default), s, m, km', () => {
    expect(parseProgram('20 s 3.5\n2 min 4\n400 m 3\n0,5km 4,5\n300m 3')).toEqual([
      { sec: 20, speed: 3.5 }, { sec: 120, speed: 4 }, { meters: 400, speed: 3 }, { meters: 500, speed: 4.5 },
      { meters: 300, speed: 3 },
    ]);
  });

  it('a distance step needs a speed above 0, otherwise it could never end', () => {
    expect(parseProgram('400 m 0\n400 m 3')).toEqual([{ meters: 400, speed: 3 }]);
  });

  it('formatProgram writes text that parses back to the same steps', () => {
    const steps = [{ sec: 120, speed: 2 }, { sec: 20, speed: 3.5 }, { meters: 400, speed: 3 }, { meters: 1500, speed: 4.5 }];
    expect(formatProgram(steps)).toBe('2 2\n20 s 3.5\n400 m 3\n1.5 km 4.5');
    expect(parseProgram(formatProgram(steps))).toEqual(steps);
  });

  it('length: time and distance are summed separately', () => {
    const steps = parseProgram('2 2\n3 3\n400 m 3\n1 km 4');
    expect(programLength(steps)).toEqual({ sec: 300, meters: 1400 });
    expect(fmtLength({ sec: 300, meters: 0 })).toBe('5:00 min');
    expect(fmtLength({ sec: 0, meters: 400 })).toBe('400 m');
    expect(fmtLength({ sec: 0, meters: 1400 })).toBe('1.40 km');
    expect(fmtLength({ sec: 300, meters: 1400 })).toBe('5:00 min + 1.40 km');
  });

  it('length is written with the unit names of the language', () => {
    setLanguage('uk');
    try {
      expect(fmtLength({ sec: 300, meters: 1400 })).toBe('5:00 хв + 1,40 км');
      expect(fmtLength({ sec: 0, meters: 400 })).toBe('400 м');
    } finally { setLanguage('en'); }
  });

  it('total duration and time format', () => {
    expect(totalSeconds(parseProgram('2 2\n3 3'))).toBe(300);
    expect(fmtTime(65)).toBe('1:05');
    expect(fmtTime(600)).toBe('10:00');
  });
});

/** Clock separate from the timers, so delayed timers (background tab) can be simulated. */
function setup(opts: { startOk?: boolean } = {}) {
  let offset = 0;
  let target: number | null = null;
  let dist: number | undefined;
  const calls: string[] = [];
  const logs: string[] = [];
  const statuses: (string | null)[] = [];
  const attention_: boolean[] = [];
  const host: ProgramHost = {
    start: vi.fn(async () => { calls.push('start'); return opts.startOk ?? true; }),
    stop: vi.fn(async () => { calls.push('stop'); }),
    setTarget: vi.fn((kmh: number) => { target = kmh; calls.push(`speed ${kmh}`); }),
    currentTarget: () => target,
    distance: () => dist,
    status: vi.fn((text: Text | null, attention?: boolean) => { statuses.push(text ? text() : null); attention_.push(attention === true); }),
    log: m => logs.push(m),
  };
  const runner = new ProgramRunner(host, { now: () => Date.now() + offset });
  const advance = (ms: number) => vi.advanceTimersByTimeAsync(ms);
  /** The clock jumps without timers firing (throttled tab). */
  const jump = (ms: number) => { offset += ms; };
  const lastStatus = () => statuses.at(-1);
  const lastNeedsAttention = () => attention_.at(-1);
  const setDist = (m: number | undefined) => { dist = m; };
  return { host, runner, calls, logs, statuses, lastStatus, lastNeedsAttention, advance, jump, setDist };
}

describe('ProgramRunner', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('starts, waits for the countdown and runs the steps one after another', async () => {
    const { runner, calls, advance } = setup();
    const done = runner.run([{ sec: 2, speed: 2 }, { sec: 1, speed: 4 }]);

    await advance(0);
    expect(calls).toEqual(['speed 2', 'start']);
    await advance(4499);
    expect(calls).toEqual(['speed 2', 'start']);
    await advance(1);
    expect(calls).toEqual(['speed 2', 'start', 'speed 2']);
    await advance(2000);
    expect(calls).toEqual(['speed 2', 'start', 'speed 2', 'speed 4']);
    await advance(1000);
    expect(calls).toEqual(['speed 2', 'start', 'speed 2', 'speed 4', 'stop']);
    await expect(done).resolves.toBe('finished');
    expect(runner.active).toBe(false);
  });

  it('tracks the remaining time per step, and says nothing while a step runs: the workout panel shows it', async () => {
    const { runner, lastStatus, lastNeedsAttention, advance } = setup();
    void runner.run([{ sec: 2, speed: 2 }]);
    await advance(0);
    expect(lastStatus()).toBe('Belt starting…');
    expect(lastNeedsAttention()).toBe(false);
    await advance(4500);
    expect(lastStatus()).toBeNull();
    expect(runner.progress()).toMatchObject({ index: 0, left: { sec: 2 } });
    await advance(1000);
    expect(lastStatus()).toBeNull();
    expect(runner.progress()).toMatchObject({ index: 0, left: { sec: 1 } });
    await advance(1000);
    expect(lastStatus()).toBe('Done. Stopping the belt.');
    expect(lastNeedsAttention()).toBe(false);
  });

  it('status texts follow a language change', async () => {
    const { host, runner, advance } = setup();
    void runner.run([{ sec: 2, speed: 2.5 }]);
    await advance(0);
    const text = vi.mocked(host.status).mock.lastCall![0]!;
    expect(text()).toBe('Belt starting…');
    setLanguage('de');
    expect(text()).toBe('Band startet…');
    setLanguage('en');
  });

  it('abort during the countdown: no step command after the early target, no extra stop', async () => {
    const { runner, calls, lastStatus, advance } = setup();
    const done = runner.run([{ sec: 60, speed: 3 }]);
    await advance(1000);
    runner.abort(() => 'Stopped');
    expect(lastStatus()).toBe('Stopped');
    await advance(10_000);
    expect(calls).toEqual(['speed 3', 'start']);
    await expect(done).resolves.toBe('aborted');
  });

  it('the first step\'s speed is asked for before host.start(), so start() cannot ramp to an older speed (#47)', async () => {
    const { runner, calls, advance } = setup();
    void runner.run([{ sec: 60, speed: 2 }]);
    await advance(0);
    expect(calls[0]).toBe('speed 2');
    expect(calls.indexOf('start')).toBe(1);
    expect(calls.slice(0, calls.indexOf('start')).every(c => c === 'speed 2')).toBe(true);
  });

  it('uses the library\'s START_MS as the countdown: one number for one fact', async () => {
    const { runner, calls, advance } = setup();
    void runner.run([{ sec: 60, speed: 2 }]);
    await advance(START_MS - 1);
    expect(calls).toEqual(['speed 2', 'start']);
    await advance(1);
    expect(calls).toEqual(['speed 2', 'start', 'speed 2']);
  });

  it('abort in the middle of a step: no further commands, not even from external ticks', async () => {
    const { runner, calls, lastStatus, advance } = setup();
    const done = runner.run([{ sec: 10, speed: 3 }, { sec: 10, speed: 5 }]);
    await advance(4500 + 3000);
    runner.abort();
    expect(lastStatus()).toBe('Program cancelled');
    await advance(60_000);
    runner.tick();
    expect(calls).toEqual(['speed 3', 'start', 'speed 3']);
    await expect(done).resolves.toBe('aborted');
  });

  it('abort while host.start() is still running', async () => {
    const { host, runner, calls, advance } = setup();
    let release!: () => void;
    host.start = vi.fn(() => new Promise<boolean>(r => { release = () => r(true); }));
    const done = runner.run([{ sec: 10, speed: 3 }]);
    runner.abort();
    release();
    await advance(20_000);
    expect(calls).toEqual(['speed 3']);
    await expect(done).resolves.toBe('aborted');
  });

  it('start failed → program ends without a speed command, and the belt is stopped (the start command may have gone through)', async () => {
    const { runner, calls, lastStatus, lastNeedsAttention, advance } = setup({ startOk: false });
    const done = runner.run([{ sec: 10, speed: 3 }]);
    await advance(20_000);
    expect(calls).toEqual(['speed 3', 'start', 'stop']);
    expect(lastStatus()).toBe('Start failed, program ended');
    expect(lastNeedsAttention()).toBe(true);
    await expect(done).resolves.toBe('aborted');
  });

  it('start threw → the same: program ends and the belt is stopped', async () => {
    const { host, runner, calls, lastStatus, advance } = setup();
    host.start = vi.fn(async () => { calls.push('start'); throw new Error('gatt'); });
    const done = runner.run([{ sec: 10, speed: 3 }]);
    await advance(20_000);
    expect(calls).toEqual(['speed 3', 'start', 'stop']);
    expect(lastStatus()).toBe('Start failed, program ended');
    await expect(done).resolves.toBe('aborted');
  });

  it('a stop that fails after a failed start does not leave the program running', async () => {
    const { host, runner, advance, lastStatus } = setup({ startOk: false });
    host.stop = vi.fn(async () => { throw new Error('gone'); });
    const done = runner.run([{ sec: 10, speed: 3 }]);
    await advance(20_000);
    expect(lastStatus()).toBe('Start failed, program ended');
    await expect(done).resolves.toBe('aborted');
  });

  it('a start that was aborted by the person in the meantime sends nothing more (the stop of that abort is theirs)', async () => {
    const { host, runner, calls, advance } = setup();
    let release!: (ok: boolean) => void;
    host.start = vi.fn(() => new Promise<boolean>(r => { release = r; }));
    const done = runner.run([{ sec: 10, speed: 3 }]);
    runner.abort();
    release(false);
    await advance(20_000);
    expect(calls).toEqual(['speed 3']);
    await expect(done).resolves.toBe('aborted');
  });

  it('a new run makes the old one ineffective', async () => {
    const { runner, calls, advance } = setup();
    const first = runner.run([{ sec: 10, speed: 3 }]);
    await advance(5000);
    const second = runner.run([{ sec: 1, speed: 2 }]);
    await advance(20_000);
    expect(calls).toEqual(['speed 3', 'start', 'speed 3', 'speed 2', 'start', 'speed 2', 'stop']);
    await expect(first).resolves.toBe('aborted');
    await expect(second).resolves.toBe('finished');
  });

  it('abort without an active program does not change the status', () => {
    const { host, runner } = setup();
    runner.abort(() => 'x');
    expect(host.status).not.toHaveBeenCalled();
  });

  it('delayed timers: jumps to the right step on the next tick and logs what was skipped', async () => {
    const { runner, calls, logs, advance, jump } = setup();
    void runner.run([{ sec: 10, speed: 2 }, { sec: 10, speed: 3 }, { sec: 10, speed: 4 }, { sec: 10, speed: 5 }]);
    await advance(4500);
    expect(calls).toEqual(['speed 2', 'start', 'speed 2']);
    jump(25_000); // 25 s without timers, e.g. background tab
    runner.tick(); // e.g. from a BLE notification
    expect(calls).toEqual(['speed 2', 'start', 'speed 2', 'speed 4']);
    expect(logs.join('\n')).toMatch(/Step 2 skipped/);
  });

  it('a status hook that throws at the end of a workout does not keep the stop from going out, and the run ends', async () => {
    const { host, runner, calls, advance } = setup();
    vi.mocked(host.status).mockImplementation(text => { if (text?.() === 'Done. Stopping the belt.') throw new Error('#progStatus missing in the DOM'); });
    const done = runner.run([{ sec: 2, speed: 2 }]);
    await advance(4500 + 2000);
    expect(calls).toEqual(['speed 2', 'start', 'speed 2', 'stop']);
    await expect(done).resolves.toBe('finished');
    expect(runner.active).toBe(false);
  });

  it('a status hook that throws while a step runs (status null) does not keep the next step or the stop from happening', async () => {
    const { host, runner, calls, advance } = setup();
    vi.mocked(host.status).mockImplementation(text => { if (text === null) throw new Error('#stageInterval missing in the DOM'); });
    const done = runner.run([{ sec: 2, speed: 2 }, { sec: 1, speed: 3 }]);
    await advance(4500 + 2000 + 1000);
    expect(calls).toEqual(['speed 2', 'start', 'speed 2', 'speed 3', 'stop']);
    await expect(done).resolves.toBe('finished');
  });

  it('a status hook that throws when the run starts does not keep the start from going out (the person has confirmed it before)', async () => {
    const { host, runner, calls, advance } = setup();
    vi.mocked(host.status).mockImplementation(text => { if (text?.() === 'Belt starting…') throw new Error('#progStatus missing in the DOM'); });
    const done = runner.run([{ sec: 2, speed: 2 }]);
    await advance(4500 + 2000);
    expect(calls).toEqual(['speed 2', 'start', 'speed 2', 'stop']);
    await expect(done).resolves.toBe('finished');
  });

  it('the stop at the end of a workout goes out before the status is drawn', async () => {
    const { host, runner, calls, advance } = setup();
    vi.mocked(host.status).mockImplementation(text => { if (text?.() === 'Done. Stopping the belt.') calls.push('status done'); });
    void runner.run([{ sec: 2, speed: 2 }]);
    await advance(4500 + 2000);
    expect(calls.slice(-2)).toEqual(['stop', 'status done']);
  });

  it('a status hook that throws is written to the log, if there is one', async () => {
    const { host, runner, logs, advance } = setup();
    vi.mocked(host.status).mockImplementation(() => { throw new Error('#progStatus missing in the DOM'); });
    void runner.run([{ sec: 2, speed: 2 }]);
    await advance(0);
    expect(logs.some(l => l.includes('#progStatus missing in the DOM'))).toBe(true);
  });

  it('delayed timers past the end of the program: stops immediately', async () => {
    const { runner, calls, advance, jump } = setup();
    const done = runner.run([{ sec: 10, speed: 2 }, { sec: 10, speed: 3 }]);
    await advance(4500);
    jump(60_000);
    runner.tick();
    await advance(0);
    expect(calls).toEqual(['speed 2', 'start', 'speed 2', 'stop']);
    await expect(done).resolves.toBe('finished');
  });

  it('the countdown runs on the clock, not on the timer', async () => {
    const { runner, calls, advance, jump } = setup();
    void runner.run([{ sec: 10, speed: 2 }]);
    await advance(0);
    jump(4600);
    runner.tick();
    expect(calls).toEqual(['speed 2', 'start', 'speed 2']);
  });

  it('external ticks do not send duplicate commands', async () => {
    const { runner, calls, advance } = setup();
    void runner.run([{ sec: 10, speed: 2 }]);
    await advance(4500);
    runner.tick(); runner.tick();
    await advance(500);
    runner.tick();
    expect(calls).toEqual(['speed 2', 'start', 'speed 2']);
  });

  it('steps with 0 minutes are skipped silently', async () => {
    const { runner, calls, logs, advance } = setup();
    void runner.run([{ sec: 0, speed: 5 }, { sec: 2, speed: 2 }]);
    await advance(4500);
    expect(calls).toEqual(['speed 2', 'start', 'speed 2']);
    expect(logs).toEqual([]);
  });

  it('reports phase and current step', async () => {
    const { runner, advance } = setup();
    expect(runner.phase).toBe('idle');
    void runner.run([{ sec: 2, speed: 2 }]);
    await advance(0);
    expect(runner.phase).toBe('countdown');
    await advance(4500);
    expect(runner.phase).toBe('running');
    expect(runner.stepIndex).toBe(0);
  });
});

describe('ProgramRunner: distance steps', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  /** Starts the program with a distance reading and waits for the countdown */
  async function started(steps: Parameters<ProgramRunner['run']>[0], dist: number | null = 5000) {
    const ctx = setup();
    ctx.setDist(dist ?? undefined);
    const done = ctx.runner.run(steps);
    await ctx.advance(4500);
    return { ...ctx, done };
  }

  it('a distance step ends when the belt has covered the distance, then the next step starts', async () => {
    const { runner, calls, setDist, advance } = await started([{ meters: 100, speed: 3 }, { sec: 5, speed: 2 }]);
    expect(calls).toEqual(['speed 3', 'start', 'speed 3']);
    setDist(5060); runner.tick();
    expect(calls).toEqual(['speed 3', 'start', 'speed 3']);
    setDist(5100); runner.tick();
    expect(calls).toEqual(['speed 3', 'start', 'speed 3', 'speed 2']);
    await advance(5000);
    expect(calls).toEqual(['speed 3', 'start', 'speed 3', 'speed 2', 'stop']);
  });

  it('the time of a following step counts from the end of the distance step, not from the program start', async () => {
    const { runner, calls, setDist, advance } = await started([{ meters: 100, speed: 3 }, { sec: 5, speed: 2 }]);
    await advance(60_000); // slow, but within the limit
    setDist(5100); runner.tick();
    expect(calls.at(-1)).toBe('speed 2');
    await advance(4000);
    expect(calls).not.toContain('stop');
    await advance(1000);
    expect(calls.at(-1)).toBe('stop');
  });

  it('is picked up by the timer as well, without any BLE notification', async () => {
    const { calls, setDist, advance } = await started([{ meters: 100, speed: 3 }, { sec: 5, speed: 2 }]);
    setDist(5100);
    await advance(1000);
    expect(calls).toEqual(['speed 3', 'start', 'speed 3', 'speed 2']);
  });

  it('tracks the remaining distance', async () => {
    const { runner, lastStatus, setDist } = await started([{ meters: 400, speed: 3 }, { meters: 2000, speed: 3 }]);
    expect(runner.progress()).toMatchObject({ index: 0, left: { meters: 400 } });
    setDist(5150); runner.tick();
    expect(runner.progress()).toMatchObject({ index: 0, left: { meters: 250 } });
    setDist(5400); runner.tick();
    expect(runner.progress()).toMatchObject({ index: 1, left: { meters: 2000 } });
    expect(lastStatus()).toBeNull();
  });

  it('counts from the reading at the start of the step (the belt counter does not start at 0)', async () => {
    const { runner, calls, setDist } = await started([{ meters: 100, speed: 3 }, { meters: 100, speed: 4 }], 12_345);
    setDist(12_445); runner.tick();
    expect(calls).toEqual(['speed 3', 'start', 'speed 3', 'speed 4']);
    setDist(12_500); runner.tick(); // only 55 m in the second step
    expect(calls).toEqual(['speed 3', 'start', 'speed 3', 'speed 4']);
  });

  it('a counter reset in the middle of a step neither ends the step early nor makes progress negative', async () => {
    const { runner, calls, setDist } = await started([{ meters: 100, speed: 3 }, { sec: 5, speed: 2 }]);
    setDist(5060); runner.tick();
    setDist(10); runner.tick(); // reset
    expect(calls).toEqual(['speed 3', 'start', 'speed 3']);
    setDist(50); runner.tick(); // 60 + 40 = 100
    expect(calls).toEqual(['speed 3', 'start', 'speed 3', 'speed 2']);
  });

  it('waits for the first reading when none has arrived yet and counts from there', async () => {
    const { runner, calls, setDist } = await started([{ meters: 100, speed: 3 }, { sec: 5, speed: 2 }], null);
    expect(runner.progress()).toMatchObject({ index: 0, left: { meters: 100 } });
    setDist(700); runner.tick();
    setDist(790); runner.tick();
    expect(calls).toEqual(['speed 3', 'start', 'speed 3']);
    setDist(800); runner.tick();
    expect(calls).toEqual(['speed 3', 'start', 'speed 3', 'speed 2']);
  });

  it('distance never advances: ends the program after twice the expected time plus 30 s, without touching the belt', async () => {
    const { calls, logs, lastStatus, lastNeedsAttention, advance, done } = await started([{ meters: 100, speed: 3 }, { sec: 5, speed: 2 }]);
    // 100 m at 3 km/h = 120 s → limit 270 s
    await advance(269_000);
    expect(calls).toEqual(['speed 3', 'start', 'speed 3']);
    await advance(2000);
    expect(calls).toEqual(['speed 3', 'start', 'speed 3']);
    expect(lastStatus()).toBe('Distance not advancing, program ended');
    expect(lastNeedsAttention()).toBe(true);
    expect(logs.join('\n')).toMatch(/Step 1/);
    await expect(done).resolves.toBe('aborted');
  });

  it('the limit follows the speed the app actually runs at, not the one in the program', async () => {
    const ctx = setup();
    ctx.setDist(0);
    ctx.host.setTarget = vi.fn((kmh: number) => { ctx.calls.push(`speed ${kmh}`); });
    ctx.host.currentTarget = () => 1.5; // capped to the limit
    void ctx.runner.run([{ meters: 100, speed: 6 }]);
    await ctx.advance(4500);
    // 100 m at 1.5 km/h = 240 s → limit 510 s
    await ctx.advance(500_000);
    expect(ctx.runner.active).toBe(true);
    await ctx.advance(20_000);
    expect(ctx.runner.active).toBe(false);
  });

  it('abort during a distance step: no further commands, even if the distance is reached afterwards', async () => {
    const { runner, calls, setDist, advance, done } = await started([{ meters: 100, speed: 3 }, { sec: 5, speed: 2 }]);
    runner.abort();
    setDist(9999); runner.tick();
    await advance(600_000);
    expect(calls).toEqual(['speed 3', 'start', 'speed 3']);
    await expect(done).resolves.toBe('aborted');
  });

  it('a distance step with 0 m is skipped silently', async () => {
    const { calls, logs } = await started([{ meters: 0, speed: 5 }, { sec: 2, speed: 2 }]);
    expect(calls).toEqual(['speed 2', 'start', 'speed 2']);
    expect(logs).toEqual([]);
  });

  it('the last step being a distance step: stops the belt when it is done', async () => {
    const { runner, calls, setDist, advance, done } = await started([{ sec: 2, speed: 2 }, { meters: 50, speed: 3 }]);
    await advance(2000);
    expect(calls).toEqual(['speed 2', 'start', 'speed 2', 'speed 3']);
    setDist(5050); runner.tick();
    await advance(0);
    expect(calls).toEqual(['speed 2', 'start', 'speed 2', 'speed 3', 'stop']);
    await expect(done).resolves.toBe('finished');
  });
});

describe('ProgramRunner: progress (display only)', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('is null while no program runs, and after it ended', async () => {
    const { runner, advance } = setup();
    expect(runner.progress()).toBeNull();
    const done = runner.run([{ sec: 1, speed: 2 }]);
    await advance(4500 + 1000);
    await done;
    expect(runner.progress()).toBeNull();
  });

  it('is before the first step while the belt starts and during its countdown', async () => {
    const { runner, advance } = setup();
    void runner.run([{ sec: 10, speed: 2 }, { sec: 5, speed: 3 }]);
    expect(runner.progress()).toMatchObject({ phase: 'starting', index: -1, left: null, fraction: 0 });
    await advance(0);
    expect(runner.progress()).toMatchObject({ phase: 'countdown', index: -1, left: null });
    expect(runner.progress()!.steps).toHaveLength(2);
  });

  it('counts the time left in a time step', async () => {
    const { runner, advance } = setup();
    void runner.run([{ sec: 4, speed: 2 }, { sec: 10, speed: 3 }]);
    await advance(4500);
    expect(runner.progress()).toMatchObject({ phase: 'running', index: 0, left: { sec: 4 }, fraction: 0 });
    await advance(1000);
    expect(runner.progress()).toMatchObject({ index: 0, left: { sec: 3 }, fraction: 0.25 });
    await advance(3000);
    expect(runner.progress()).toMatchObject({ index: 1, left: { sec: 10 }, fraction: 0 });
  });

  it('counts the distance left in a distance step', async () => {
    const ctx = setup();
    ctx.setDist(5000);
    void ctx.runner.run([{ meters: 100, speed: 3 }, { sec: 5, speed: 2 }]);
    await ctx.advance(4500);
    expect(ctx.runner.progress()).toMatchObject({ index: 0, left: { meters: 100 }, fraction: 0 });
    ctx.setDist(5025); ctx.runner.tick();
    expect(ctx.runner.progress()).toMatchObject({ index: 0, left: { meters: 75 }, fraction: 0.25 });
  });

  it('never changes what the runner does', async () => {
    const { runner, calls, advance } = setup();
    void runner.run([{ sec: 2, speed: 2 }]);
    await advance(4500);
    const before = [...calls];
    for (let i = 0; i < 5; i++) runner.progress();
    expect(calls).toEqual(before);
  });
});

// #47: after a run at 6 km/h, a program whose first step is 2 km/h must never cause a Set Speed above 2 km/h.
// The real library (createTreadmill) with the simulated treadmill, which records every speed the belt is told.
describe('ProgramRunner: the progress of the last run (resume after Pause)', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('is null before any run', () => {
    const { runner } = setup();
    expect(runner.lastProgress()).toBeNull();
  });

  it('keeps where a time step stood when the run is aborted', async () => {
    const { runner, advance } = setup();
    const steps = [{ sec: 10, speed: 2 }, { sec: 20, speed: 3 }];
    const done = runner.run(steps);
    await advance(4500 + 10_000 + 5000);
    runner.abort();
    await expect(done).resolves.toBe('aborted');
    expect(runner.progress()).toBeNull();
    expect(runner.lastProgress()).toMatchObject({ phase: 'running', index: 1, left: { sec: 15 }, fraction: 0.25 });
    expect(runner.lastProgress()!.steps).toEqual(steps);
  });

  it('keeps the meters left of a distance step', async () => {
    const { runner, advance, setDist } = setup();
    setDist(5000);
    void runner.run([{ meters: 100, speed: 3 }]);
    await advance(4500);
    setDist(5040);
    runner.tick();
    runner.abort();
    expect(runner.lastProgress()).toMatchObject({ index: 0, left: { meters: 60 }, fraction: 0.4 });
  });

  it('is null when the run finished: there is nothing to continue', async () => {
    const { runner, advance } = setup();
    const done = runner.run([{ sec: 1, speed: 2 }]);
    await advance(4500 + 1000);
    await expect(done).resolves.toBe('finished');
    expect(runner.lastProgress()).toBeNull();
  });

  it('is null when no step was entered: aborted while starting, during the countdown, or after a failed start', async () => {
    const a = setup();
    void a.runner.run([{ sec: 10, speed: 2 }]);
    a.runner.abort();
    expect(a.runner.lastProgress()).toBeNull();

    const b = setup();
    void b.runner.run([{ sec: 10, speed: 2 }]);
    await b.advance(1000);
    expect(b.runner.progress()).toMatchObject({ phase: 'countdown' });
    b.runner.abort();
    expect(b.runner.lastProgress()).toBeNull();

    const c = setup({ startOk: false });
    const done = c.runner.run([{ sec: 10, speed: 2 }]);
    await c.advance(0);
    await expect(done).resolves.toBe('aborted');
    expect(c.runner.lastProgress()).toBeNull();
  });

  it('a new run forgets the progress of the one before', async () => {
    const { runner, advance } = setup();
    void runner.run([{ sec: 10, speed: 2 }]);
    await advance(4500 + 2000);
    runner.abort();
    expect(runner.lastProgress()).not.toBeNull();
    void runner.run([{ sec: 10, speed: 2 }]);
    expect(runner.lastProgress()).toBeNull();
  });

  it('a run that a new run replaced leaves nothing to continue', async () => {
    const { runner, advance } = setup();
    void runner.run([{ sec: 10, speed: 2 }]);
    await advance(4500 + 2000);
    void runner.run([{ sec: 5, speed: 3 }]);
    expect(runner.lastProgress()).toBeNull();
  });
});

describe('ProgramRunner with the real library (#47)', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('after a run at 6 km/h a program starting at 2 km/h never asks the belt for more than 2 km/h', async () => {
    const tm = createTreadmill({ speedLimit: 8, maxStep: 1 });
    const adapter = new SimulatorAdapter({ countdownMs: 500 });
    const sent: number[] = [];
    const setTarget = adapter.belt.setTarget.bind(adapter.belt);
    adapter.belt.setTarget = kmh => { sent.push(kmh); setTarget(kmh); };
    const connecting = tm.connect(adapter);
    await vi.advanceTimersByTimeAsync(2000);
    await connecting;

    // free training at 6 km/h, then Stop
    const started = tm.start();
    await vi.advanceTimersByTimeAsync(5000);
    await started;
    tm.setSpeed(6);
    await vi.advanceTimersByTimeAsync(15_000);
    expect(Math.max(...sent)).toBeGreaterThan(2);
    const stopping = tm.stop();
    await vi.advanceTimersByTimeAsync(10_000);
    await stopping;
    sent.length = 0;

    const host: ProgramHost = {
      start: () => tm.start(),
      stop: () => tm.stop(),
      setTarget: kmh => { tm.setSpeed(kmh, { source: 'program' }); },
      currentTarget: () => tm.state.target,
      distance: () => undefined,
      status: () => undefined,
    };
    const runner = new ProgramRunner(host);
    const done = runner.run([{ sec: 20, speed: 2 }]);
    await vi.advanceTimersByTimeAsync(40_000);
    await done;
    expect(sent.length).toBeGreaterThan(0);
    expect(Math.max(...sent)).toBeLessThanOrEqual(2);
  });
});

describe('a workout on the wire (the real library and the simulated treadmill)', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('sends no Set Inclination for a step with an incline, and no speed above the limit for a faster step', async () => {
    const tm = createTreadmill({ speedLimit: 4, maxStep: 0.5 });
    const adapter = new SimulatorAdapter({ countdownMs: 500 });
    const writes: number[][] = [];
    const requestDevice = adapter.requestDevice.bind(adapter);
    adapter.requestDevice = async () => {
      const device = await requestDevice();
      const write = device.write.bind(device);
      device.write = (service, characteristic, data) => { writes.push([...data]); return write(service, characteristic, data); };
      return device;
    };
    const connecting = tm.connect(adapter);
    await vi.advanceTimersByTimeAsync(2000);
    await connecting;

    const runner = new ProgramRunner({
      start: () => tm.start(),
      stop: () => tm.stop(),
      setTarget: kmh => { tm.setSpeed(kmh, { source: 'program' }); },
      currentTarget: () => tm.state.target,
      distance: () => undefined,
      status: () => undefined,
    });
    const done = runner.run([{ sec: 20, speed: 8, incline: 5 }, { sec: 10, speed: 2, incline: 2 }]);
    await vi.advanceTimersByTimeAsync(60_000);
    await done;

    const speeds = writes.filter(w => w[0] === 0x02).map(w => w[1]! | (w[2]! << 8));
    expect(Math.max(...speeds)).toBe(400);
    expect(writes.filter(w => w[0] === 0x03)).toEqual([]);
    expect(writes.at(-1)).toEqual([0x08, 0x01]);
  });
});
