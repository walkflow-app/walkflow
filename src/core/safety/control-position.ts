// Where the control module sits at the right edge of the training view: one number, its share of the free height (0 = top, 1 =
// bottom). The CSS turns it into two spacers above and below the module, so the module cannot leave the window whatever the
// number is; this file only keeps the number sane. Never a horizontal value: the module always stays at the right edge.

export const CONTROL_POS_STORAGE_KEY = 'walkflow.controlPos';
export const CONTROL_POS_DEFAULT = 0.5;

/** A share inside 0..1; a number that is none gives the default */
export function clampPos(v: number): number {
  if (!Number.isFinite(v)) return CONTROL_POS_DEFAULT;
  return Math.min(1, Math.max(0, v));
}

/** What is stored: a plain decimal number. Anything else (missing, damaged) gives the default. */
export function readControlPos(raw: string | null): number {
  if (raw === null || !/^-?\d+(\.\d+)?$/.test(raw.trim())) return CONTROL_POS_DEFAULT;
  return clampPos(Number(raw));
}

export const formatPos = (v: number): string => String(Math.round(clampPos(v) * 10000) / 10000);

/** The share after the pointer moved `deltaY` px; `freeHeight` is the window's free height minus the module's (px) */
export function posAfterDrag(start: number, deltaY: number, freeHeight: number): number {
  if (!Number.isFinite(deltaY) || !(freeHeight > 0)) return clampPos(start);
  return clampPos(start + deltaY / freeHeight);
}

/**
 * Whether a drag goes on when the pointer moves. `buttons` is what the move event reports: bit 0 is the primary button (a touch or
 * a pen in contact counts as it). A move with nothing held means the release got lost (trackpad drag lock, a window switch while
 * holding), so the drag is over and must not follow the pointer back to the grip.
 */
export function dragContinues(buttons: number): boolean {
  return Number.isFinite(buttons) && (buttons & 1) === 1;
}
