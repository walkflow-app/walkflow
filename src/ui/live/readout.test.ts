import { afterEach, describe, expect, it, vi } from 'vitest';
import { setupReadout, type ReadoutHost } from './readout';

// No DOM in the tests: a page without the elements the figures write to is the case that matters here. The figures are drawn from
// the treadmill's data handler, in front of the recording of the second's sample; a drawing that fails must not end the handler.
afterEach(() => { vi.unstubAllGlobals(); });

function host(): ReadoutHost {
  return {
    tm: { state: { connected: true, lastMeasured: 1 } } as unknown as ReadoutHost['tm'],
    figures: { cur: { speed: 3, dist: 100, time: 60 }, samples: [] },
    banner: { state: () => ({ kind: 'none', opacity: 0 }) } as unknown as ReadoutHost['banner'],
    now: () => 0,
    inclineReported: () => false, inclineWanted: () => false, inclineShowsLevels: () => false, inclineLevel: () => null,
  };
}

describe('the figures', () => {
  it('are drawn without throwing when an element is missing: the data handler goes on to record the sample', () => {
    vi.stubGlobal('document', { getElementById: () => null });
    const readout = setupReadout(host());
    expect(() => readout.renderStats()).not.toThrow();
  });

  it('the chart is drawn without throwing when its canvas is missing (it is drawn in front of the recording of the sample)', () => {
    vi.stubGlobal('document', { getElementById: () => null });
    const h = host();
    (h.tm as unknown as { state: object }).state = { connected: true, lastMeasured: 1, effectiveMax: 6, target: 3 };
    expect(() => setupReadout(h).redrawChart()).not.toThrow();
  });

  it('the banner and the buttons already swallow a missing element', () => {
    vi.stubGlobal('document', { getElementById: () => null });
    const readout = setupReadout(host());
    expect(() => readout.renderBanner()).not.toThrow();
    expect(() => readout.renderControls()).not.toThrow();
  });
});
