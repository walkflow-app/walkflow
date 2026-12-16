// The setting "Show heart rate" (Settings → General), off unless switched on: whether the training view has its tile and a saved
// run's details their line. It only hides: heart rate is recorded and exported as before. Display only, nothing here reaches the
// treadmill.

import { store } from '../store';
import { $, $input } from '../ui';

export const HEART_RATE_STORAGE_KEY = 'walkflow.showHeartRate';

/** What a run's details say about its heart rate, or null: no line */
export function heartRateOfRun(run: { avgHr?: number; maxHr?: number }, shown: boolean): { avg: number; max: number } | null {
  return shown && run.avgHr !== undefined && run.maxHr !== undefined ? { avg: run.avgHr, max: run.maxHr } : null;
}

let shown = false;
const listeners: (() => void)[] = [];

export const heartRateShown = (): boolean => shown;
/** Called when the person switches it */
export const onHeartRateChange = (cb: () => void): void => { listeners.push(cb); };

export function setupHeartRate(): void {
  shown = store.get(HEART_RATE_STORAGE_KEY) === '1';
  const sw = $input('heartRateSwitch');
  const apply = () => { sw.checked = shown; $('statHr').hidden = !shown; };
  sw.onchange = () => {
    shown = sw.checked;
    if (shown) store.set(HEART_RATE_STORAGE_KEY, '1');
    else store.remove(HEART_RATE_STORAGE_KEY);
    apply();
    for (const cb of listeners) cb();
  };
  apply();
}
