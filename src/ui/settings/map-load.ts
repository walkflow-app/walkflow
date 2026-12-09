// The setting "Load the map" (Settings → General): when the training view's map is requested from the map server, at app start
// (for a route that is chosen) or when walking starts. Stored in the browser; the training view reads it through `get`.
// Display only: nothing here reaches the treadmill.

import { MAP_LOAD_STORAGE_KEY, readMapLoad, type MapLoad } from '../../core/routes/map-config';
import { store } from '../store';
import { $ } from '../ui';

/** @param available whether this build has a map at all (without one the setting is hidden)
 *  @param changed the person chose another time */
export function setupMapLoad(available: boolean, changed: () => void) {
  let mode: MapLoad = readMapLoad(store.get(MAP_LOAD_STORAGE_KEY));
  const select = $('mapLoad') as unknown as HTMLSelectElement;
  $('mapLoadField').hidden = !available;
  select.value = mode;
  select.onchange = () => {
    mode = readMapLoad(select.value);
    store.set(MAP_LOAD_STORAGE_KEY, mode);
    changed();
  };
  return { get: () => mode };
}
