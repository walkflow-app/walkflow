// How the training view and the stop bar write a time: with hours from one hour on ("2:11:00"), under an hour as the rest of the
// app ("11:00"). The editor, the lists and the questions before a start keep minutes (core/training/program.ts). Pure.

import { clock } from '../i18n/locales/format';
import { fmtDistance, fmtLength } from '../core/training/program';

const HOUR = 3600;

/** "11:00", "2:11:00" */
export const viewTime = (sec: number): string => clock(sec);

/** A length of time, distance or both: "5:00 min", "400 m", "2:11:00 + 200 m" */
export function viewLength(length: { sec: number; meters: number }): string {
  if (length.sec < HOUR) return fmtLength(length);
  return [clock(length.sec), ...(length.meters > 0 ? [fmtDistance(length.meters)] : [])].join(' + ');
}
