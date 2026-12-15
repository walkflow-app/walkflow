// Start, pause and stop as the rest of the page uses them: the one place where "the person wants the belt to stop" becomes a call
// to the treadmill. A reason is what a running program shows as its end; without one it shows what the treadmill says.
// Moved out of main.ts unchanged so that ui/live/belt.test.ts can call it (#49).

import type { Text } from '../../i18n/i18n';
import type { PressKind } from '../../core/training/resume';
import type { Treadmill } from 'ftms-treadmill';

export type TreadmillCommands = Pick<Treadmill, 'start' | 'stop' | 'pause'>;

export interface Belt {
  start: () => Promise<boolean>;
  stop: (reason?: Text) => Promise<boolean>;
  pause: (reason?: Text) => Promise<boolean>;
}

/**
 * `abort` ends the running program with the reason; it runs before the command, so the program cannot start the belt again.
 * `press` tells the resume memory how the app ends the run (Pause continues, Stop asks); it runs first of all, so whoever
 * reads it when the run has ended finds it. It only records; it never changes what is sent to the belt.
 */
export function createBelt(tm: TreadmillCommands, abort: (reason: Text) => void, press?: (kind: PressKind) => void): Belt {
  // Nothing may keep a Stop or Pause from going out: a failing record is dropped
  const note = (kind: PressKind) => { try { press?.(kind); } catch { /* the memory is not worth a stop that does not go */ } };
  // The abort of the program redraws the stage; a drawing that fails must not keep the command from going out
  const ended = (reason: Text) => { try { abort(reason); } catch { /* the drawing is not worth a stop that does not go */ } };
  return {
    start: () => tm.start(),
    stop: (reason?: Text) => { note('ask'); if (reason) ended(reason); return tm.stop(); },
    // A Pause the treadmill did not take leaves the run going: it ends some other way later, and then Start asks
    pause: (reason?: Text) => {
      note('continue');
      if (reason) ended(reason);
      let sent: Promise<boolean>;
      try { sent = tm.pause(); } catch (e) { note('ask'); throw e; }
      return sent.then(ok => { if (!ok) note('ask'); return ok; }, (e: unknown) => { note('ask'); throw e; });
    },
  };
}

export interface GlobalStopHost {
  connected(): boolean;
  belt: Pick<Belt, 'stop'>;
  /** Logs the stop (the text is the caller's) */
  log(): void;
  /** What a running program shows as its end */
  reason: Text;
}

/** The desktop app's global Stop shortcut (it works while another window has the focus) */
export function globalStop(host: GlobalStopHost): void {
  if (!host.connected()) return;
  // The Stop first: the log line is drawing, and a drawing that fails must not keep it from going out
  void host.belt.stop(host.reason);
  try { host.log(); } catch { /* display only */ }
}
