// Where the optional map gets its data from. The styles (one for the light theme, one for the dark) are fixed when the
// app is built (WALKFLOW_MAP_STYLE and WALKFLOW_MAP_STYLE_DARK), not typed into the running app: the Content-Security-Policy
// lists the map servers the app may talk to, and a setting at runtime would either be blocked by it or need a policy
// that lets the app talk to any server.

// "liberty" is OpenFreeMap's colourful style. Both themes use it: the dark theme dims it (mapDimmed) instead of switching to a
// black map, so a route stays as easy to read at night.
export const DEFAULT_MAP_STYLE_LIGHT = 'https://tiles.openfreemap.org/styles/liberty';

export interface MapStyles { light: string; dark: string }

const OFF = Symbol('off');

/** Empty = the default, "off" = no map, otherwise a plain https URL; anything else throws */
function resolveOne(name: string, raw: string | undefined): string | typeof OFF | null {
  const v = (raw ?? '').trim();
  if (!v) return null;
  if (v.toLowerCase() === 'off') return OFF;
  let url: URL;
  try { url = new URL(v); } catch { throw new Error(`${name} must be an https URL or "off", got "${v}"`); }
  if (url.protocol !== 'https:' || !url.hostname || url.username || url.password || !/^https:\/\/[^/\s]/.test(v)) {
    throw new Error(`${name} must be an https URL without credentials, or "off", got "${v}"`);
  }
  return v;
}

/**
 * The styles for a build. A bad value throws, so a typo in a build setting cannot quietly send map requests to a server
 * nobody chose. Only a light style given: it is used for the dark theme too. null = no map in this build.
 */
export function resolveMapStyles(light: string | undefined, dark: string | undefined): MapStyles | null {
  const l = resolveOne('WALKFLOW_MAP_STYLE', light);
  const d = resolveOne('WALKFLOW_MAP_STYLE_DARK', dark);
  if (l === OFF || d === OFF) return null;
  return { light: l ?? DEFAULT_MAP_STYLE_LIGHT, dark: d ?? l ?? DEFAULT_MAP_STYLE_LIGHT };
}

/** The server the policy has to let through: scheme, host and port of the style (the style names its tiles on it) */
export const mapOrigin = (styleUrl: string): string => new URL(styleUrl).origin;

/** Each server of the styles once */
export const mapOrigins = (styles: MapStyles): string[] => [...new Set([mapOrigin(styles.light), mapOrigin(styles.dark)])];

/** The dark theme shows the same style as the light one, so the map is dimmed instead; a style made for the dark theme is shown as it is */
export const mapDimmed = (styles: MapStyles, dark: boolean): boolean => dark && styles.dark === styles.light;

export const MAP_BRIGHTNESS_STORAGE_KEY = 'walkflow.mapBrightness';
const MAP_BRIGHTNESS_MIN = 45;
const MAP_BRIGHTNESS_MAX = 90;
export const MAP_BRIGHTNESS_DEFAULT = 68;

/** The stored brightness of the dimmed map in percent; a missing or damaged value gives the default, a number outside the range is clamped */
export function readMapBrightness(raw: string | null): number {
  if (raw === null || !/^\d+(\.\d+)?$/.test(raw.trim())) return MAP_BRIGHTNESS_DEFAULT;
  return Math.min(MAP_BRIGHTNESS_MAX, Math.max(MAP_BRIGHTNESS_MIN, Math.round(Number(raw))));
}

/** The filter of the map's canvas (not of the markers): dimmed, with the colours kept lively */
export const brightnessFilter = (percent: number): string =>
  `brightness(${Math.min(MAP_BRIGHTNESS_MAX, Math.max(MAP_BRIGHTNESS_MIN, percent)) / 100}) saturate(1.5) contrast(1.08)`;

export const MAP_LOAD_STORAGE_KEY = 'walkflow.mapLoad';
/** When the map is requested from the map server: at app start (for a route that is chosen) or when walking starts */
export type MapLoad = 'start' | 'walk';
/** Only the exact stored value "walk" waits for Start; anything else (missing, damaged) is the default */
export const readMapLoad = (raw: string | null): MapLoad => (raw === 'walk' ? 'walk' : 'start');

/**
 * Whether the training view's map is requested from the map server now: a route is chosen for training (chosen now or
 * remembered from the last visit), the build has a map, and the setting says so (at app start, or the walk has begun).
 * With no route chosen nothing is requested, whatever the setting.
 */
export const mapWanted = (o: { stylesInBuild: boolean; routeChosen: boolean; loadMode: MapLoad; walking: boolean }): boolean =>
  o.stylesInBuild && o.routeChosen && (o.loadMode === 'start' || o.walking);
