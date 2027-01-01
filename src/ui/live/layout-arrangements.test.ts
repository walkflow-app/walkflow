import { describe, expect, it } from 'vitest';
import indexHtml from '../../../index.html?raw';
import styleCss from '../../style.css?raw';
import layoutCss from './training-layout.css?raw';
import { checkArrangements, LARGE, mediaApplies, NARROW, SIZES, specificity } from './layout-arrangements';
import { findAll, parseHtml, type Node } from './layout-contract';

// The contract at fixed window sizes (spec 0021 → Safety): in every arrangement Start, Pause and Stop can be reached, a small
// window has its bar at the bottom edge also after a lost connection, one safety notice shows and the stop bar of the other
// views stays. Each rule has a failing example.

describe('which media query applies at a size', () => {
  const at = (q: string, width: number, height: number) => mediaApplies(q, { width, height });
  it('knows widths and heights, "and", lists and "not"', () => {
    expect(at(LARGE, 1024, 600)).toBe(true);
    expect(at(LARGE, 1024, 599)).toBe(false);
    expect(at(LARGE, 1023.5, 900)).toBe(false);
    expect(at(NARROW, 1280, 560)).toBe(true);
    expect(at(NARROW, 1280, 800)).toBe(false);
    expect(at('(max-width: 719px), (max-height: 500px)', 800, 480)).toBe(true);
    expect(at('screen and (max-width: 1023px)', 800, 600)).toBe(true);
    expect(at('print', 800, 600)).toBe(false);
  });
  it('says "unknown" for a feature it does not know, unless another part settles it', () => {
    expect(at('(prefers-reduced-motion: reduce)', 800, 600)).toBeNull();
    expect(at('not all and (orientation: portrait)', 800, 600)).toBeNull();
    expect(at('(orientation: portrait) and (min-width: 900px)', 800, 600)).toBe(false);
    expect(at('(orientation: portrait), (min-width: 700px)', 800, 600)).toBe(true);
  });
  it('orders selectors as the browser does', () => {
    expect(specificity('.side')).toBeLessThan(specificity('html .side'));
    expect(specificity('html[data-view="training"] .module-notice')).toBeGreaterThan(specificity('.module-notice'));
    expect(specificity('html:not([data-conn="fresh"]) .dock')).toBeGreaterThan(specificity('.connected .dock'));
    expect(specificity('#stop')).toBeGreaterThan(specificity('html[data-view="training"] .side .stop'));
  });
  it('the sizes checked are those of the spec, with the edges of the large size', () => {
    const names = SIZES.map(s => `${s.width}x${s.height}`);
    for (const n of ['360x640', '390x844', '667x375', '844x390', '768x1024', '1024x600', '1100x480', '1280x560', '1280x800', '1440x700', '1440x900', '2000x1040', '2560x1440', '1023x800', '1024x599']) expect(names).toContain(n);
  });
});

const HTML = `<body><div class="app"><div id="stopBar" class="stopbar"><button id="sbStop" class="stop"></button></div>
  <div class="layout"><div class="main-col"><div class="notice safety-notice" id="safetyNotice"></div></div>
  <div class="side" id="controlModule"><div class="module-box"><div class="card control"><div class="dock">
  <div class="adjust"><button id="minus"></button><button id="plus"></button></div>
  <div class="dock-foot"><button id="start" class="primary"></button><button id="pause"></button><button id="stop" class="stop"></button>
  <div class="notice safety-notice module-notice"></div></div></div></div></div></div></div></div></body>`;
const CSS = `
.stopbar { display: none; position: sticky; top: 12px; }
html[data-stop="bar"] .stopbar { display: flex; }
html:not([data-stop="controls"]) .side { display: none; }
.side { position: sticky; }
.menu { z-index: 30; }
.module-notice { display: none; }
html[data-quiet="1"] #safetyNotice { display: none; }
@media ${LARGE} {
  html[data-view="training"] .main-col > #safetyNotice { display: none; }
  html[data-view="training"] .module-notice { display: flex; }
  html[data-view="training"][data-conn="fresh"] #controlModule { display: none; }
}
@media ${NARROW} {
  html .side { position: static; }
  html[data-view="training"]:not([data-conn="fresh"]) .app { padding-bottom: 150px; }
  html[data-view="training"]:not([data-conn="fresh"]) .dock { position: fixed; left: 0; right: 0; bottom: 0; z-index: 40; }
}`;

const check = (css = CSS, html = HTML) => checkArrangements({ html, css: [{ name: 'style.css', text: css }] });
const found = (extra: string) => check(CSS + extra).join('\n');

describe('the check at fixed sizes finds', () => {
  it('nothing in the small good example', () => { expect(check()).toEqual([]); });

  it('a control that one size hides', () => {
    expect(found('@media (max-height: 400px) { #stop { display: none; } }')).toMatch(/667x375.*#stop is not shown/);
    expect(found('@media (min-width: 2500px) { .dock-foot { visibility: hidden; } }')).toMatch(/2560x1440.*#start is not shown/);
    expect(found(`@media ${NARROW} { html[data-conn="lost"] .side { display: none; } }`)).toMatch(/lost.*#stop is not shown/);
    expect(found('@media (max-width: 400px) { .adjust { opacity: 0; } }')).toMatch(/360x640.*#minus is not shown/);
  });

  it('a small window without the bar at its bottom edge, connected or after a lost connection', () => {
    expect(check(CSS.replace('.dock { position: fixed;', '.dock { position: static;')).join('\n')).toMatch(/1280x560.*bar.*not fixed/);
    expect(check(CSS.replaceAll(':not([data-conn="fresh"]) .dock', '[data-conn="connected"] .dock')).join('\n')).toMatch(/lost.*bar.*not fixed/);
    expect(check(CSS.replace('html[data-view="training"]:not([data-conn="fresh"]) .dock', '.connected .dock')).join('\n')).toMatch(/lost.*not fixed/);
    expect(check(CSS.replace('bottom: 0; z-index: 40', 'top: 0; z-index: 40')).join('\n')).toMatch(/not fixed to the bottom edge/);
    // a condition the checker does not know cannot put it there
    expect(check(CSS.replace(`@media ${NARROW} {`, '@media (orientation: portrait) {')).join('\n')).toMatch(/not fixed/);
  });

  it('a bar that something else lies over, or that an ancestor keeps below', () => {
    expect(check(CSS.replace('z-index: 40;', 'z-index: 20;')).join('\n')).toMatch(/something lies over the bar/);
    expect(found('.toast { z-index: 60; }')).toMatch(/something lies over the bar/);
    expect(check(CSS.replace('html .side { position: static; }', '')).join('\n')).toMatch(/1280x560.*keeps the bar below/);
    expect(found('.control { transform: scale(1); }')).toMatch(/traps or clips the bar/);
    expect(found('.layout { position: relative; z-index: 1; }')).toMatch(/keeps the bar below/);
    expect(found('.app { overflow: hidden; }')).not.toMatch(/keeps the bar below/);
    // a part without a box of its own cannot hold the bar down
    expect(check(CSS.replace('html .side { position: static; }', 'html .side { display: contents; }'))).toEqual([]);
  });

  it('a layer over the bar that the script shows later (an alarm starts hidden)', () => {
    const html = HTML.replace('<div class="layout">', '<div id="stopAlarm" hidden></div><div class="layout">');
    expect(check(CSS + '#stopAlarm { position: fixed; z-index: 45; }', html).join('\n')).toMatch(/something lies over the bar/);
    // what CSS hides in that state is no layer
    expect(check(CSS + '#stopAlarm { display: none; position: fixed; z-index: 45; }', html)).toEqual([]);
  });

  it('a bar that is moved away from the edge', () => {
    for (const move of ['transform: translateY(150%)', 'translate: 0 100%', 'margin-bottom: -200px', 'scale: 0']) {
      expect(found(`@media ${NARROW} { html[data-view="training"] .dock { ${move}; } }`), move).toMatch(/moves the bar/);
    }
    expect(found(`@media ${NARROW} { html[data-view="training"] .dock { transform: none; margin-bottom: 0; } }`)).not.toMatch(/moves the bar/);
  });

  it('an !important that would win over the rules that fix the bar', () => {
    expect(found(`@media ${NARROW} { .dock { position: static !important; } }`)).toMatch(/!important/);
    expect(found('.control { z-index: 1 !important; }')).toMatch(/!important/);
    expect(found('.dock { color: red !important; }')).not.toMatch(/!important/);
  });

  it('what quiet mode or developer mode would change', () => {
    expect(found(`@media ${NARROW} { html[data-view="training"][data-quiet="1"]:not([data-conn="fresh"]) .dock { position: static; } }`)).toMatch(/quiet.*not fixed/);
    expect(found('html[data-devtools="1"] #stop { display: none; }')).toMatch(/developer.*#stop is not shown/);
    expect(found('html[data-dev="1"] .dock-foot { visibility: hidden; }')).toMatch(/developer.*#start is not shown/);
  });

  it('a stop bar that one of the other views hides', () => {
    for (const view of ['history', 'workouts', 'routes', 'community']) {
      expect(found(`html[data-view="${view}"] .stopbar { display: none; }`), view).toMatch(new RegExp(`${view}.*stop bar`));
    }
  });

  it('a page whose end the bar would cover', () => {
    expect(check(CSS.replace('.app { padding-bottom: 150px; }', '.app { padding-bottom: 0; }')).join('\n')).toMatch(/room under the page/);
    // the measured height of the bar is room too, anything else that is no length is not
    expect(check(CSS.replace('padding-bottom: 150px', 'padding-bottom: calc(var(--bar-h, 220px) + 12px)'))).toEqual([]);
    expect(check(CSS.replace('padding-bottom: 150px', 'padding-bottom: var(--gap)')).join('\n')).toMatch(/room under the page/);
    // without a height to start from the page could end under the bar before it is measured
    expect(check(CSS.replace('padding-bottom: 150px', 'padding-bottom: calc(var(--bar-h) - 500px)')).join('\n')).toMatch(/room under the page/);
  });

  it('a module that is hidden before the first connection at every size is no lost control; after one it is', () => {
    expect(found(`@media ${NARROW} { html[data-view="training"][data-conn="fresh"] #controlModule { display: none; } }`)).toBe('');
    expect(found(`@media ${NARROW} { html[data-view="training"][data-conn="connected"] #controlModule { display: none; } }`)).toMatch(/#stop is not shown/);
  });

  it('no safety notice, or two of them', () => {
    expect(found('@media (max-width: 400px) { #safetyNotice { display: none; } }')).toMatch(/360x640.*0 safety notices/);
    expect(found(`@media ${NARROW} { html[data-view="training"] .module-notice { display: flex; } }`)).toMatch(/2 safety notices/);
  });

  it('a stop bar of the other views that is gone or scrolls away', () => {
    expect(found('@media (max-height: 400px) { .stopbar .stop { display: none; } }')).toMatch(/667x375.*stop bar/);
    expect(found(`@media ${NARROW} { html[data-stop="bar"] .stopbar { position: static; } }`)).toMatch(/stop bar.*scrolls away/);
  });

  it('a missing bar or stop bar', () => {
    expect(check(CSS, HTML.replace('class="dock"', 'class="deck"')).join('\n')).toMatch(/\.dock must exist once/);
    expect(check(CSS, HTML.replace('id="sbStop"', 'id="sbHalt"')).join('\n')).toMatch(/#sbStop must exist once/);
  });
});

describe('the real layout at every size', () => {
  it('keeps the controls, the bar, one safety notice and the stop bar', () => {
    expect(checkArrangements({ html: indexHtml, css: [{ name: 'style.css', text: styleCss }, { name: 'training-layout.css', text: layoutCss }] })).toEqual([]);
  });
});

const page = parseHtml(indexHtml);
const byIdIn = (id: string) => findAll(page, n => n.id === id);
const byClass = (c: string) => findAll(page, n => n.classes.includes(c));

describe('one view', () => {
  it('has no element for one size only', () => {
    for (const id of ['routeWaypoint', 'demoBanner', 'simLoss', 'simKey', 'shTotal', 'shClear', 'ivBar', 'ivSpeed', 'ivLeft', 'ivLeftLabel', 'ivNext', 'routeText', 'routeEstimate']) {
      expect(byIdIn(id), id).toHaveLength(0);
    }
    for (const c of ['iv-now', 'iv-next', 't-5min', 't-walk']) expect(byClass(c), c).toHaveLength(0);
  });

  it('keeps the speed buttons in the dock, between − + and Start / Pause / Stop', () => {
    const dock = byClass('dock')[0]!;
    const parts = dock.parent ? findAll(page, n => n.parent === dock).map((n: Node) => n.classes.join(' ')) : [];
    expect(parts).toEqual(['adjust', 'row presets', 'dock-foot']);
  });

  it('asks no TypeScript about the size of the window', () => {
    const files = import.meta.glob<string>(['/src/ui/live/**/*.ts', '/src/ui/workouts/**/*.ts', '!/src/ui/**/*.test.ts'], { query: '?raw', import: 'default', eager: true });
    expect(Object.keys(files).length).toBeGreaterThan(20);
    for (const [path, text] of Object.entries(files)) {
      // the arrangement check reads the queries of the CSS: it is the one place that knows them
      if (path.endsWith('layout-arrangements.ts') || path.endsWith('layout-contract.ts')) continue;
      expect(text, path).not.toMatch(/(min|max)-(width|height)/);
    }
  });

  const block = (query: string) => {
    const at = layoutCss.indexOf(`@media ${query} {`);
    expect(at, query).toBeGreaterThan(0);
    return layoutCss.slice(at, layoutCss.indexOf('\n}', at));
  };

  it('in a small window the bar holds speed buttons, − +, Start / Pause / Stop from top to bottom, and the page has room under it', () => {
    const narrow = block('not all and (min-width: 1024px) and (min-height: 600px)');
    expect(narrow).toMatch(/\.dock \.presets \{[^}]*order:-1/);
    // nothing else is moved, so the speed buttons are on top and Start / Pause / Stop at the bottom, as in the page's order
    expect(`${styleCss}${narrow}`).not.toMatch(/\.actions[^{},]*\{[^}]*\border:/);
    expect(narrow).toMatch(/\.app \{[^}]*padding-bottom:calc\(var\(--bar-h, ?\d+px\)/);
    expect(narrow).toMatch(/scroll-padding-bottom:calc\(var\(--bar-h/);
    // no text field in the training view of a small window: a phone's keyboard would lie over Stop
    expect(narrow).toMatch(/#consoleCard \{[^}]*display:none/);
  });

  it('under 500 px of height the speed buttons leave the bar', () => {
    expect(block('(max-height: 499px)')).toMatch(/\.dock \.presets \{ display:none; \}/);
  });
});

describe('the map credit and the log drawer', () => {
  it('in a large window the credit at the bottom right of the map stays above the log drawer (#212)', () => {
    expect(layoutCss).toMatch(/html\[data-view="training"\] \.stage \.maplibregl-ctrl-bottom-right \{ bottom:var\(--dev-gap\); \}/);
  });
});
