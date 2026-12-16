// The log, the experiment console and the demo's buttons in the training view: shown in developer mode, and always while the demo
// treadmill is connected. In a large window they are one drawer at the bottom (training-layout.css) that its title folds down,
// in a small one they stand at the end of the page. Display only: it sets words on <html> and keeps the two cards open; the console
// and the demo buttons are wired elsewhere (console.ts, main.ts) and keep their own checks.

import { devToolsShown } from '../../core/safety/dev-mode';
import { store } from '../store';
import { $, $button } from '../ui';

const COLLAPSED_STORAGE_KEY = 'walkflow.devDrawerCollapsed';

export function setupDevDrawer() {
  const root = document.documentElement;
  const toggle = $button('devToggle');
  const cards = [$('logCard'), $('consoleCard')] as HTMLDetailsElement[];
  let dev = false;
  let demo = false;
  let collapsed = store.get(COLLAPSED_STORAGE_KEY) === '1';

  const render = () => {
    const shown = devToolsShown(dev, demo);
    root.dataset.devtools = shown ? '1' : '0';
    root.dataset.demo = demo ? '1' : '0';
    root.dataset.devCollapsed = collapsed ? '1' : '0';
    toggle.setAttribute('aria-expanded', String(!collapsed));
    // The two cards are always open while they are shown: their titles are headings, not buttons
    if (shown) for (const c of cards) c.open = true;
  };
  for (const c of cards) c.addEventListener('toggle', () => { if (devToolsShown(dev, demo) && !c.open) c.open = true; });
  toggle.addEventListener('click', () => {
    collapsed = !collapsed;
    store.set(COLLAPSED_STORAGE_KEY, collapsed ? '1' : '0');
    render();
  });
  render();

  return {
    /** Developer mode was switched (Settings → General) */
    setDev(on: boolean) { dev = on; render(); },
    /** The demo treadmill is connected, or not any more */
    setDemo(on: boolean) { demo = on; render(); },
  };
}
