// The log, the experiment console and the demo's buttons in the training view: shown in developer mode, and always while the demo
// treadmill is connected. In a large window they are one drawer at the bottom (training-layout.css) that its title folds down.
// Display only: it sets two words on <html> and keeps the drawer open in the large layout; the console and the demo buttons are
// wired elsewhere (console.ts, main.ts) and keep their own checks.

import { devToolsShown } from '../../core/safety/dev-mode';
import { store } from '../store';
import { $, $button } from '../ui';

const COLLAPSED_STORAGE_KEY = 'walkflow.devDrawerCollapsed';
const LARGE = '(min-width: 1024px) and (min-height: 600px)';

export function setupDevDrawer() {
  const root = document.documentElement;
  const toggle = $button('devToggle');
  const large = window.matchMedia(LARGE);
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
    // In the drawer the two cards are always open: their titles are headings there, not buttons
    if (shown && large.matches) for (const c of cards) c.open = true;
  };
  for (const c of cards) c.addEventListener('toggle', () => { if (devToolsShown(dev, demo) && large.matches && !c.open) c.open = true; });
  large.addEventListener('change', render);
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
