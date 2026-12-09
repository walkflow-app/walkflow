import { describe, expect, it } from 'vitest';
import indexHtml from '../../../index.html?raw';
import styleCss from '../../style.css?raw';
import layoutCss from './training-layout.css?raw';
// @ts-expect-error plain script without types, also run by node in CI: the one list of belt code
import { SAFETY } from '../../../scripts/paths.mjs';
import { checkLayoutContract, expandIs, matches, parseCss, parseHtml, findAll, type ContractInput } from './layout-contract';

// The training layout keeps the controls reachable (spec 0017, contracts/layout-contract.md). The first block tests the checker on
// small documents, the second applies it to the real index.html, style.css, training-layout.css and the sources. Each file is read
// on its own (a ?raw import does not follow @import), so a CSS file that is not listed here is not checked: the last test fails for
// an import it does not know.

const BELT_CODE = SAFETY as RegExp[];

describe('the parts of the checker', () => {
  it('reads rules with their media query and expands :is()', () => {
    const rules = parseCss('/* c */ a, .b:is(.c, #d) { color: red; } @media (min-width: 1px) { .x { display: none !important; } } @keyframes k { 50% { opacity: .2; } }', 'f.css');
    expect(rules.map(r => [r.selector, r.media])).toEqual([['a', null], ['.b.c', null], ['.b#d', null], ['.x', '(min-width: 1px)']]);
    expect(rules[3]!.decls.display).toBe('none');
    expect(expandIs('html :is(.a, .b) .c')).toEqual(['html .a .c', 'html .b .c']);
  });
  it('reads the nesting of a document and matches a selector by its last compound', () => {
    const root = parseHtml('<body><div class="app"><div id="m" class="side box"><button id="stop" class="stop">x</button><input id="s"></div></div></body>');
    const stop = findAll(root, n => n.id === 'stop')[0]!;
    expect(stop.parent!.id).toBe('m');
    expect(matches(stop, 'html[data-view="training"] .side .stop')).toBe(true);
    expect(matches(stop, '.side')).toBe(false);
    expect(matches(stop, 'button#stop:hover')).toBe(true);
    expect(matches(stop, '.stop::before')).toBe(false);
  });
});

const HTML = `<body><div class="app"><div id="messages"></div><div class="layout"><div class="side" id="controlModule"><div class="module-box">
  <div class="adjust"><button id="minus"></button><button id="plus"></button></div><input id="slider">
  <div class="dock-foot"><button id="start"></button><button id="pause"></button><button id="stop"></button></div>
  </div></div></div><div id="beltBanner"></div></div></body>`;
const STYLE = `
.dock { display: grid; }
@media (max-width: 1023px) { .connected .dock { position: fixed; bottom: 0; } }
html[data-quiet="1"] #safetyNotice { display: none; }
html:not([data-stop="controls"]) .side { display: none; }
[hidden] { display: none; }`;
const GOOD = `
@media (min-width: 1024px) and (min-height: 600px) {
  html[data-view="training"] #controlModule { position: fixed; z-index: 50; top: var(--hdr); right: 0; width: var(--module-w); }
  html[data-view="training"] .messages, html[data-view="training"] #messages { right: var(--module-w); max-height: 50dvh; overflow-y: auto; z-index: 15; pointer-events: none; }
  html[data-view="training"] .messages > * { pointer-events: auto; }
  html[data-view="training"] .belt-banner, html[data-view="training"] #beltBanner { right: var(--module-w); }
  html[data-view="training"] .module-box { overflow-y: auto; }
  html[data-view="training"] .adjust { position: sticky; top: 28px; }
  html[data-view="training"] .dock-foot { position: sticky; bottom: 0; }
}`;

function input(over: Partial<Omit<ContractInput, 'css'>> & { css?: string; style?: string } = {}): ContractInput {
  return {
    html: over.html ?? HTML, css: [{ name: 'style.css', text: over.style ?? STYLE }, { name: 'training-layout.css', text: over.css ?? GOOD }], sources: over.sources ?? [],
    isSafetyPath: p => BELT_CODE.some(re => re.test(p)), knownCssImports: ['style.css', 'training-layout.css'], layoutFile: 'training-layout.css',
  };
}

describe('the checker finds a layout that breaks the contract', () => {
  it('accepts the small good example', () => { expect(checkLayoutContract(input())).toEqual([]); });
  it('a control that is missing, twice, or outside the module', () => {
    expect(checkLayoutContract(input({ html: HTML.replace('<button id="stop"></button>', '') })).join()).toMatch(/#stop must exist once/);
    expect(checkLayoutContract(input({ html: HTML.replace('<button id="stop"></button>', '<button id="stop"></button><button id="stop"></button>') })).join()).toMatch(/#stop must exist once/);
    const outside = HTML.replace('<button id="stop"></button>', '').replace('<div id="beltBanner">', '<button id="stop"></button><div id="beltBanner">');
    expect(checkLayoutContract(input({ html: outside })).join()).toMatch(/#stop must lie inside/);
    expect(checkLayoutContract(input({ html: HTML.replace('<button id="stop">', '<button id="stop" hidden>') })).join()).toMatch(/hidden attribute/);
  });
  it('hiding rules on the module, a control or its box', () => {
    for (const css of ['#stop { display: none; }', '.module-box { visibility: hidden; }', '.side button { opacity: 0; }', '#slider { pointer-events: none; }', '#start { width: 0; }']) {
      expect(checkLayoutContract(input({ style: STYLE + css })), css).not.toEqual([]);
    }
  });
  it('something that traps the fixed module on an ancestor', () => {
    for (const css of ['.app { transform: translateZ(0); }', '.layout { filter: blur(1px); }', 'body { backdrop-filter: blur(2px); }', '.app { contain: layout; }', '.layout { will-change: transform; }']) {
      expect(checkLayoutContract(input({ style: STYLE + css }))[0], css).toMatch(/trap/);
    }
  });
  it('a module that is not fixed, not at the right edge, below another layer or moved to the left', () => {
    expect(checkLayoutContract(input({ css: GOOD.replace('position: fixed; z-index: 50', 'position: absolute; z-index: 50') })).join()).toMatch(/position: fixed/);
    expect(checkLayoutContract(input({ css: GOOD.replace('right: 0;', 'left: 10px;') })).join()).toMatch(/right: 0|must not set left/);
    expect(checkLayoutContract(input({ css: GOOD.replace('z-index: 50', 'z-index: 5'), style: STYLE + '.stopbar { z-index: 40; }' })).join()).toMatch(/z-index/);
  });
  it('a message column or banner that reaches under the module, or a column that cannot scroll', () => {
    expect(checkLayoutContract(input({ css: GOOD.replace('right: var(--module-w); max-height: 50dvh; overflow-y: auto;', 'right: 0;') })).join()).toMatch(/message column/);
    expect(checkLayoutContract(input({ css: GOOD.replace('#beltBanner { right: var(--module-w); }', '#beltBanner { right: 0; }') })).join()).toMatch(/belt banner/);
  });
  it('the whole module may be hidden before any connection (data-conn="fresh") and nowhere else', () => {
    const hide = (sel: string) => checkLayoutContract(input({ css: GOOD.replace('.dock-foot { position: sticky; bottom: 0; }', `.dock-foot { position: sticky; bottom: 0; }\n  ${sel} { display: none; }`) })).join();
    expect(hide('html[data-view="training"][data-conn="fresh"] #controlModule')).toBe('');
    // not for a lost or a live connection, not without the state, and not for a part of the module
    expect(hide('html[data-view="training"][data-conn="lost"] #controlModule')).toMatch(/display: none on the module or a control/);
    expect(hide('html[data-view="training"][data-conn="connected"] #controlModule')).toMatch(/display: none on the module or a control/);
    expect(hide('html[data-view="training"] #controlModule')).toMatch(/display: none on the module or a control/);
    expect(hide('html[data-view="training"][data-conn="fresh"] #start')).toMatch(/display: none on the module or a control/);
    expect(hide('html[data-view="training"][data-conn="fresh"] .module-box')).toMatch(/display: none on the module or a control/);
    expect(hide('html[data-view="training"][data-conn="fresh"] .dock-foot')).toMatch(/display: none on the module or a control/);
  });
  it('an ancestor of the module may not be hidden either (that would hide the module without naming it)', () => {
    const hide = (sel: string) => checkLayoutContract(input({ css: GOOD.replace('.dock-foot { position: sticky; bottom: 0; }', `.dock-foot { position: sticky; bottom: 0; }\n  ${sel} { display: none; }`) })).join();
    expect(hide('html[data-view="training"][data-conn="fresh"] .layout')).toMatch(/display: none on an ancestor of the module/);
    expect(hide('html[data-view="training"] .app')).toMatch(/display: none on an ancestor of the module/);
  });
  it('a message column that takes no clicks must give them back to the alarms inside it', () => {
    expect(checkLayoutContract(input({ css: GOOD.replace('.messages > * { pointer-events: auto; }', '') })).join()).toMatch(/restore pointer-events: auto/);
    expect(checkLayoutContract(input())).toEqual([]);
  });
  it('a module that scrolls as a whole: the box must scroll, − + and Start / Pause / Stop must stick, nothing may clip', () => {
    expect(checkLayoutContract(input({ css: GOOD.replace('overflow-y: auto; }\n  html[data-view="training"] .adjust', 'overflow-y: visible; }\n  html[data-view="training"] .adjust') })).join()).toMatch(/\.module-box must scroll/);
    expect(checkLayoutContract(input({ css: GOOD.replace('.dock-foot { position: sticky; bottom: 0; }', '.dock-foot { position: static; }') })).join()).toMatch(/\.dock-foot must be position: sticky/);
    expect(checkLayoutContract(input({ css: GOOD.replace('.adjust { position: sticky; top: 28px; }', '') })).join()).toMatch(/\.adjust must be position: sticky/);
    // sticky on a box that is not drawn, and a rule outside the media query that undoes it
    expect(checkLayoutContract(input({ css: GOOD.replace('.dock-foot { position: sticky; bottom: 0; }', '.dock-foot { position: sticky; bottom: 0; display: contents; }') })).join()).toMatch(/must draw its own box/);
    expect(checkLayoutContract(input({ style: STYLE + '.dock-foot { position: static; }' })).join()).toMatch(/outside the large layout/);
    expect(checkLayoutContract(input({ style: STYLE + '.module-box { overflow: hidden; }' })).join()).toMatch(/clip/);
    expect(checkLayoutContract(input({ style: STYLE + '.side { overflow-y: clip; }' })).join()).toMatch(/clip/);
    expect(checkLayoutContract(input({ html: HTML.replace('<div class="dock-foot"><button id="start"></button>', '<button id="start"></button><div class="dock-foot">') })).join()).toMatch(/#start must lie inside \.dock-foot/);
  });
  it('quiet or developer mode that hide more than their own', () => {
    expect(checkLayoutContract(input({ style: STYLE + 'html[data-quiet="1"] .dock { display: none; }' })).join()).toMatch(/quiet mode/);
    expect(checkLayoutContract(input({ style: STYLE + 'html:not([data-dev="1"]) .layout { display: none; }' })).join()).toMatch(/developer mode/);
    expect(checkLayoutContract(input({ style: STYLE + 'html:not([data-devtools="1"]) .layout { display: none; }' })).join()).toMatch(/developer mode/);
    expect(checkLayoutContract(input({ style: STYLE + 'html:not([data-devtools="1"]) :is(#consoleCard, #logCard, .dev-toggle, #devDemo) { display: none; }' })).join()).not.toMatch(/developer mode/);
  });
  it('a rule of the layout file outside its media query, one that touches the stop bar, a dock that is no longer fixed', () => {
    expect(checkLayoutContract(input({ css: GOOD + '.live { position: fixed; }' })).join()).toMatch(/outside the large layout/);
    expect(checkLayoutContract(input({ css: GOOD.replace(/\}$/, '.stopbar { top: 0; } }') })).join()).toMatch(/stop bar/);
    expect(checkLayoutContract(input({ style: STYLE.replace('position: fixed; bottom: 0;', 'position: static;') })).join()).toMatch(/dock must stay/);
  });
  it('a source outside the belt code that reaches a control, and a CSS import nobody checked', () => {
    const touching = [{ path: 'src/ui/other.ts', text: "$button('stop').click();" }, { path: 'src/ui/live/ok.ts', text: "$button('stop').click();" }];
    expect(checkLayoutContract(input({ sources: touching })).join()).toMatch(/src\/ui\/other\.ts refers to a control/);
    expect(checkLayoutContract(input({ sources: touching })).join()).not.toMatch(/ui\/live\/ok/);
    expect(checkLayoutContract(input({ sources: [{ path: 'src/x.ts', text: "import './ui/new-layout.css';" }] })).join()).toMatch(/new-layout\.css/);
  });
});

describe('the figures stay readable in every palette (spec 0017, FR-002)', () => {
  it('are written on a veil and an outline made of the page background, whose contrast with the text theme.test.ts checks (4.5:1)', () => {
    expect(layoutCss).toMatch(/--veil:\s*color-mix\(in srgb, var\(--bg\)/);
    expect(layoutCss).toMatch(/\.live \{[^}]*var\(--veil\)/);
    expect(layoutCss).toMatch(/\.live :is\(\.v, \.l, \.hint\) \{ text-shadow:[^}]*var\(--bg\)/);
    // the figures use the text colours that theme.test.ts checks against --bg
    expect(layoutCss).not.toMatch(/\.live[^{]*\{[^}]*\bcolor:\s*#/);
  });
});

describe('the real layout', () => {
  it('keeps the controls reachable', () => {
    const files = import.meta.glob<string>(['/src/**/*.ts', '!/src/**/*.test.ts'], { query: '?raw', import: 'default', eager: true });
    const sources = Object.entries(files).map(([path, text]) => ({ path: path.slice(1), text }));
    expect(sources.length).toBeGreaterThan(50);
    const found = checkLayoutContract({
      html: indexHtml,
      css: [{ name: 'style.css', text: styleCss }, { name: 'training-layout.css', text: layoutCss }],
      sources, isSafetyPath: p => BELT_CODE.some(re => re.test(p)),
      knownCssImports: ['style.css', 'training-layout.css', 'maplibre-gl.css'], layoutFile: 'training-layout.css',
    });
    expect(found).toEqual([]);
  });
});
