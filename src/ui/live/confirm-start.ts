// The question before a start. Quiet mode (settings) skips it, except for a raw Start in the experiment console.
// After Stop or another end that left something to continue, one question replaces it: continue or start again.

import { askBeforeStart } from '../../core/safety/quiet';
import { t } from '../../i18n/i18n';
import { choose, confirmDialog } from '../components/dialogs';

export function makeConfirmStart(quiet: () => boolean) {
  return (intro?: string, opts?: { always?: boolean }): Promise<boolean> =>
    askBeforeStart(quiet(), () => confirmDialog(t.start.title, [
      ...(intro ? [intro] : []),
      t.start.sideRails,
      t.start.safetyKey,
    ], t.start.confirm), opts);
}

/**
 * The one question that replaces the start question when something can be continued. It always asks (the choice is the
 * point); quiet mode only drops the two safety questions, as it does for the start question. Esc or Cancel: neither.
 */
export function makeConfirmResume(quiet: () => boolean) {
  return async (intro: string, left: string): Promise<'continue' | 'restart' | null> => {
    const r = await choose({
      title: t.start.resumeTitle,
      paragraphs: [intro, ...(quiet() ? [] : [t.start.sideRails, t.start.safetyKey])],
      cancelId: 'cancel',
      buttons: [
        { id: 'continue', label: t.start.resumeContinue(left), kind: 'primary' },
        { id: 'restart', label: t.start.resumeRestart },
        { id: 'cancel', label: t.common.cancel },
      ],
    });
    return r === 'cancel' ? null : r;
  };
}
