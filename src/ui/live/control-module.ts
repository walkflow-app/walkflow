// The control module of the training view. In a large window it is dragged up and down by its grip, never sideways: it writes its
// share of the free height (src/core/safety/control-position.ts), and the CSS keeps the module inside the window. In a small window
// its dock is the bar at the bottom edge, whose height it tells the stylesheet so the page keeps that much room under it.
// It never touches the buttons. Belt code by path: it sits where Stop is.

import {
  CONTROL_POS_DEFAULT, CONTROL_POS_STORAGE_KEY, dragContinues, formatPos, posAfterDrag, readControlPos,
} from '../../core/safety/control-position';
import { store } from '../store';
import { $ } from '../ui';

export function setupControlModule() {
  const module = $('controlModule');
  const box = module.querySelector<HTMLElement>('.module-box');
  const grip = $('moduleGrip');
  let pos = readControlPos(store.get(CONTROL_POS_STORAGE_KEY));
  const show = () => { module.style.setProperty('--pos', String(pos)); };
  show();
  const dock = module.querySelector<HTMLElement>('.dock');
  // Where the dock lends its children to the module's box (large) it has no size; the stylesheet asks only in small windows
  if (dock && typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(() => document.documentElement.style.setProperty('--bar-h', `${dock.offsetHeight}px`)).observe(dock);
  }

  const freeHeight = () => {
    if (!box) return 0;
    const pad = parseFloat(getComputedStyle(module).paddingBottom) || 0;
    return module.clientHeight - pad - box.offsetHeight;
  };

  let drag: { y: number; pos: number; free: number } | null = null;
  grip.addEventListener('pointerdown', e => {
    drag = { y: e.clientY, pos, free: freeHeight() };
    grip.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  const end = () => {
    if (!drag) return;
    drag = null;
    store.set(CONTROL_POS_STORAGE_KEY, formatPos(pos));
  };
  grip.addEventListener('pointermove', e => {
    if (!drag) return;
    // A release that never arrived (trackpad drag lock, a window switch) ends the drag here instead of sticking to the pointer
    if (!dragContinues(e.buttons)) { end(); return; }
    pos = posAfterDrag(drag.pos, e.clientY - drag.y, drag.free);
    show();
  });
  grip.addEventListener('pointerup', end);
  grip.addEventListener('pointercancel', end);
  grip.addEventListener('lostpointercapture', end);
  window.addEventListener('blur', end);
  window.addEventListener('keydown', e => { if (e.key === 'Escape') end(); });
  grip.addEventListener('dblclick', () => {
    pos = CONTROL_POS_DEFAULT;
    store.remove(CONTROL_POS_STORAGE_KEY);
    show();
  });

  return {
    /** What the header menus keep clear of: the dock in the narrow layout, the module in the large one (where the dock lends its
     *  children to the box and has no size of its own) */
    avoid: (): (Element | null)[] => [document.querySelector('.dock'), getComputedStyle(module).position === 'fixed' ? box : null],
  };
}
