import { afterEach, describe, expect, it, vi } from 'vitest';
import { setupControlModule } from './control-module';

describe('the height of the bar', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it('is told to the stylesheet, so the page keeps that much room under it', () => {
    const set = vi.fn();
    const dock = { offsetHeight: 214 };
    let seen: (() => void) | null = null;
    const listen = { addEventListener: () => {} };
    const module = { ...listen, style: { setProperty: () => {} }, querySelector: (s: string) => (s === '.dock' ? dock : null) };
    vi.stubGlobal('document', { getElementById: (id: string) => (id === 'controlModule' ? module : listen), documentElement: { style: { setProperty: set } } });
    vi.stubGlobal('window', listen);
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} });
    vi.stubGlobal('ResizeObserver', class { constructor(cb: () => void) { seen = cb; } observe() { seen!(); } });
    setupControlModule();
    expect(set).toHaveBeenCalledWith('--bar-h', '214px');
    dock.offsetHeight = 150;
    seen!();
    expect(set).toHaveBeenLastCalledWith('--bar-h', '150px');
  });
});
