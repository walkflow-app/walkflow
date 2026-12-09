import { describe, expect, it } from 'vitest';
import { buildCsp } from '../../platform/csp';
import {
  brightnessFilter, DEFAULT_MAP_STYLE_LIGHT, MAP_BRIGHTNESS_DEFAULT, mapDimmed, mapOrigin, mapOrigins, mapWanted,
  readMapBrightness, readMapLoad, resolveMapStyles,
} from './map-config';

describe('resolveMapStyles', () => {
  it('uses OpenFreeMap\'s colourful style "liberty" for both themes when nothing is set (the dark theme dims it, see mapDimmed)', () => {
    const both = { light: DEFAULT_MAP_STYLE_LIGHT, dark: DEFAULT_MAP_STYLE_LIGHT };
    expect(resolveMapStyles(undefined, undefined)).toEqual(both);
    expect(resolveMapStyles('', '  ')).toEqual(both);
    for (const url of Object.values(both)) expect(new URL(url).protocol).toBe('https:');
    expect(DEFAULT_MAP_STYLE_LIGHT).toBe('https://tiles.openfreemap.org/styles/liberty');
  });

  it('takes another https style for both themes when only one is given', () => {
    const own = 'https://maps.example.org/styles/plain.json';
    expect(resolveMapStyles(` ${own} `, undefined)).toEqual({ light: own, dark: own });
  });

  it('takes a dark style of its own on top of the default light one', () => {
    const dark = 'https://maps.example.org/styles/night.json';
    expect(resolveMapStyles(undefined, dark)).toEqual({ light: DEFAULT_MAP_STYLE_LIGHT, dark });
  });

  it('turns the map off with "off", whichever of the two says so', () => {
    expect(resolveMapStyles('off', undefined)).toBeNull();
    expect(resolveMapStyles(' OFF ', undefined)).toBeNull();
    expect(resolveMapStyles(undefined, 'off')).toBeNull();
  });

  it('refuses anything that is not a plain https URL, instead of falling back to another server', () => {
    for (const bad of ['http://maps.example.org/s.json', 'javascript:alert(1)', 'data:application/json,{}', 'file:///etc/passwd',
      'maps.example.org/s.json', 'https://user:pw@maps.example.org/s.json', 'https://', 'not a url', '//maps.example.org/s.json']) {
      expect(() => resolveMapStyles(bad, undefined), bad).toThrow();
      expect(() => resolveMapStyles(undefined, bad), bad).toThrow();
    }
  });
});

describe('mapOrigin and mapOrigins', () => {
  it('is the origin of the style, without path and query', () => {
    expect(mapOrigin('https://tiles.openfreemap.org/styles/liberty')).toBe('https://tiles.openfreemap.org');
    expect(mapOrigin('https://maps.example.org:8443/a/b.json?key=1#x')).toBe('https://maps.example.org:8443');
  });

  it('lists each server once', () => {
    expect(mapOrigins({ light: DEFAULT_MAP_STYLE_LIGHT, dark: DEFAULT_MAP_STYLE_LIGHT })).toEqual(['https://tiles.openfreemap.org']);
    expect(mapOrigins({ light: 'https://a.example/x', dark: 'https://b.example/y' })).toEqual(['https://a.example', 'https://b.example']);
  });
});

describe('buildCsp', () => {
  const directives = (csp: string) => Object.fromEntries(csp.split('; ').map(d => { const [k, ...v] = d.split(' '); return [k!, v]; }));

  it('stays closed to the outside without a map', () => {
    const d = directives(buildCsp({ mapOrigins: [], relays: [], header: false }));
    expect(d['default-src']).toEqual(["'self'"]);
    expect(d['connect-src']).toEqual(["'self'"]);
    expect(d['img-src']).toEqual(["'self'", 'data:']);
    expect(d['script-src']).toEqual(["'self'"]);
  });

  it('lets the map servers in for tiles only, never for scripts, styles, frames or forms', () => {
    const origins = ['https://tiles.openfreemap.org', 'https://b.example'];
    const d = directives(buildCsp({ mapOrigins: origins, relays: [], header: false }));
    expect(d['connect-src']).toEqual(["'self'", ...origins]);
    expect(d['img-src']).toEqual(["'self'", 'data:', ...origins]);
    for (const k of ['default-src', 'script-src', 'style-src', 'font-src', 'worker-src', 'manifest-src', 'object-src', 'form-action', 'base-uri'])
      for (const o of origins) expect(JSON.stringify(d[k]), k).not.toContain(o);
  });

  it('never allows inline code or eval', () => {
    const csp = buildCsp({ mapOrigins: ['https://tiles.openfreemap.org'], relays: [], header: true });
    expect(csp).not.toMatch(/unsafe-/);
    expect(csp).not.toContain('*');
  });

  it('adds frame-ancestors only where it is a header (a meta tag ignores it)', () => {
    expect(buildCsp({ mapOrigins: [], relays: [], header: true })).toContain("frame-ancestors 'none'");
    expect(buildCsp({ mapOrigins: [], relays: [], header: false })).not.toContain('frame-ancestors');
  });
});

describe('mapDimmed', () => {
  it('only the dark theme on a style that is the same as the light one is dimmed; a style of its own for the dark theme is shown as it is', () => {
    const same = { light: 'https://a.example/s', dark: 'https://a.example/s' };
    const own = { light: 'https://a.example/s', dark: 'https://a.example/night' };
    expect(mapDimmed(same, true)).toBe(true);
    expect(mapDimmed(same, false)).toBe(false);
    expect(mapDimmed(own, true)).toBe(false);
    expect(mapDimmed(own, false)).toBe(false);
  });
});

describe('the brightness of the dimmed map', () => {
  it('reads a whole percent between 45 and 90, and clamps what is outside', () => {
    expect(readMapBrightness('60')).toBe(60);
    expect(readMapBrightness('45')).toBe(45);
    expect(readMapBrightness('90')).toBe(90);
    expect(readMapBrightness('10')).toBe(45);
    expect(readMapBrightness('150')).toBe(90);
    expect(readMapBrightness('62.4')).toBe(62);
  });
  it('a missing or damaged value gives 68 %', () => {
    expect(MAP_BRIGHTNESS_DEFAULT).toBe(68);
    for (const raw of [null, '', 'abc', 'NaN', 'Infinity', '60%', '{}']) expect(readMapBrightness(raw)).toBe(68);
  });
  it('turns into the filter of the map\'s canvas: brightness, more saturation, a little more contrast', () => {
    expect(brightnessFilter(68)).toBe('brightness(0.68) saturate(1.5) contrast(1.08)');
    expect(brightnessFilter(500)).toBe('brightness(0.9) saturate(1.5) contrast(1.08)');
  });
});

describe('when the map is loaded', () => {
  const base = { stylesInBuild: true, routeChosen: true, loadMode: 'start', walking: false } as const;
  it('with a route chosen it is loaded at app start by default, also before Start', () => {
    expect(readMapLoad(null)).toBe('start');
    expect(mapWanted(base)).toBe(true);
  });
  it('"when walking starts" waits for Start', () => {
    expect(readMapLoad('walk')).toBe('walk');
    expect(mapWanted({ ...base, loadMode: 'walk' })).toBe(false);
    expect(mapWanted({ ...base, loadMode: 'walk', walking: true })).toBe(true);
  });
  it('nothing is requested without a route, in either mode, and nothing in a build without a map', () => {
    for (const loadMode of ['start', 'walk'] as const) for (const walking of [false, true]) {
      expect(mapWanted({ ...base, routeChosen: false, loadMode, walking })).toBe(false);
    }
    expect(mapWanted({ ...base, stylesInBuild: false })).toBe(false);
  });
  it('a damaged stored mode gives the default', () => {
    for (const raw of ['', 'always', '1', 'WALK', '{}']) expect(readMapLoad(raw)).toBe('start');
  });
});
