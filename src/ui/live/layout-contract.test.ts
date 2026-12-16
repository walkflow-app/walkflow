import { describe, expect, it } from 'vitest';
import indexHtml from '../../../index.html?raw';
import styleCss from '../../style.css?raw';
import layoutCss from './training-layout.css?raw';
// @ts-expect-error plain script without types, also run by node in CI: the one list of belt code
import { SAFETY } from '../../../scripts/paths.mjs';
import { checkLayoutContract, expandIs, matches, parseCss, parseHtml, findAll, ruleApplies, type ContractInput } from './layout-contract';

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
  it('reads the rules inside @container, @supports and @layer, each with its condition, and the rule after a statement', () => {
    const rules = parseCss('@media (min-width: 1px) { @container (max-height: 2px) { .a { color: red; } } } @supports (display: grid) { .b { color: red; } } @layer x { .c { color: red; } } @layer y, z; .d { color: red; }');
    expect(rules.map(r => [r.selector, r.media, r.condition])).toEqual([
      ['.a', '(min-width: 1px)', '@container (max-height: 2px)'], ['.b', null, '@supports (display: grid)'], ['.c', null, '@layer x'], ['.d', null, null],
    ]);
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
  it('a rule of the layout file outside the arrangements that could place something, or one that touches the stop bar', () => {
    const with_ = (rule: string) => checkLayoutContract(input({ css: GOOD + rule })).join();
    // Outside every query a rule holds at every size: it says how a part of the training view looks, not where it stands
    expect(with_('html[data-view="training"] .live { color: red; position: relative; }')).toBe('');
    expect(with_('.live { color: red; }')).toMatch(/must be scoped to the training view/);
    expect(with_('html[data-view="training"] .live, .dock { color: red; }')).toMatch(/must be scoped to the training view/);
    expect(with_('html[data-view="training"] .live { position: fixed; }')).toMatch(/must not place/);
    expect(with_('html[data-view="training"] .live { position: sticky; }')).toMatch(/must not place/);
    expect(with_('html[data-view="training"] .live { z-index: 3; }')).toMatch(/must not place/);
    expect(with_('@media (max-width: 1023px) { .live { position: fixed; } }')).toMatch(/outside the arrangements/);
    expect(with_('@media not all and (min-width: 1024px) and (min-height: 600px) { .live { position: fixed; } }')).toBe('');
    expect(with_('@media (max-height: 499px) { .live { color: red; } }')).toBe('');
    expect(checkLayoutContract(input({ css: GOOD.replace(/\}$/, '.stopbar { top: 0; } }') })).join()).toMatch(/stop bar/);
  });
  // The checks of the large layout read the rules of its media query. A shared rule can be more specific and win there, so it
  // must not decide anything about where the module, the messages or the belt banner stand
  it('a rule for every size that moves the module, what holds or fills it, the messages or the belt banner', () => {
    const shared = (rule: string) => checkLayoutContract(input({ css: GOOD + rule })).join();
    const scope = 'html[data-view="training"][data-stage="free"]';
    for (const [target, decl] of [
      ['#controlModule', 'position: static'], ['#controlModule', 'right: auto'], ['#messages', 'right: 0'], ['#messages', 'position: absolute; top: -9999px'],
      ['#beltBanner', 'right: 0'], ['#start', 'margin-top: -999px'], ['.module-box', 'max-height: 1px'], ['.side', 'transform: translateX(100%)'], ['.layout', 'filter: blur(0.1px)'],
    ] as const) expect(shared(`${scope} ${target} { ${decl}; }`), `${target} { ${decl} }`).toMatch(/must not move or size/);
    // a class that the script adds could be on any holder; one that stands elsewhere in the page is not this part
    expect(shared(`${scope} .bb-offline #start { margin: 0; }`)).toMatch(/must not move or size/);
    expect(shared(`${scope} .adjust #start { margin: 0; }`)).toBe('');
    // how they look is not their place
    expect(shared(`${scope} #controlModule { color: red; }`)).toBe('');
  });
  it('a source outside the belt code that reaches a control, and a CSS import nobody checked', () => {
    const touching = [{ path: 'src/ui/other.ts', text: "$button('stop').click();" }, { path: 'src/ui/live/ok.ts', text: "$button('stop').click();" }];
    expect(checkLayoutContract(input({ sources: touching })).join()).toMatch(/src\/ui\/other\.ts refers to a control/);
    expect(checkLayoutContract(input({ sources: touching })).join()).not.toMatch(/ui\/live\/ok/);
    expect(checkLayoutContract(input({ sources: [{ path: 'src/x.ts', text: "import './ui/new-layout.css';" }] })).join()).toMatch(/new-layout\.css/);
  });
});

// The middle column of free training and the workout (spec 0020): one fixed column made of `.main-col` with `.live`, `.hero` and
// `.stage` as `display: contents`. The checks know which screen a rule is for (`html[data-stage]`), which layer a part really lies
// in, and that nothing that warns is hidden, trapped or covered. Each point has a negative example.
describe('the stage layout (spec 0020)', () => {
  const SHTML = `<body><div class="app"><div id="messages" class="messages"><div id="alarm"><p class="alarm-text"></p></div><div id="stopAlarm"></div><div id="unsupported"></div><div id="hiddenBanner"></div></div>
  <div class="layout"><div class="main-col"><section class="live"><div class="belt-banner" id="beltBanner"><span class="bb-text"></span></div><div class="hero"><div class="hero-speed"><p class="hint status-line" id="progStatus"></p></div></div></section>
  <section class="stage" id="stage"><div id="stageChart"></div></section><div class="more"></div></div><div class="side" id="controlModule"><div class="module-box">
  <div class="adjust"><button id="minus"></button><button id="plus"></button></div><input id="slider">
  <div class="dock-foot"><button id="start"></button><button id="pause"></button><button id="stop"></button></div></div></div></div></div></body>`;
  const SROOT = ':root { --col-w: min(720px, calc(100vw - var(--module-w) - 32px)); --col-left: min(calc((100vw - var(--col-w)) / 2), calc(100vw - var(--module-w) - 16px - var(--col-w))); }\n';
  const FREE = 'html[data-view="training"][data-stage="free"]';
  const SGOOD = SROOT + GOOD.replace(/\n}$/, `
  html[data-view="training"] #messages { position: fixed; }
  html[data-view="training"] .more { position: fixed; z-index: 12; }
  ${FREE} .main-col { position: fixed; z-index: 13; top: var(--hdr); left: var(--col-left); width: var(--col-w); bottom: calc(var(--dev-gap) + 24px); display: grid; overflow-y: auto; }
  ${FREE} :is(.live, .hero, .hero-speed, .stage) { display: contents; }
  ${FREE} .belt-banner { position: relative; grid-row: 3; }
  html[data-view="training"][data-stage="free"][data-conn="fresh"] .belt-banner { grid-row: 1 / 7; }
  ${FREE} .status-line { flex-shrink: 0; grid-row: 2; }
  ${FREE} #stageChart { grid-row: 5; }
}`);
  const SSTYLE = STYLE + '\n.live { position: fixed; z-index: 5; }\n';
  const run = (over: { css?: string; style?: string; html?: string } = {}) => checkLayoutContract(input({ html: over.html ?? SHTML, css: over.css ?? SGOOD, style: over.style ?? SSTYLE })).join('\n');
  const add = (rule: string) => run({ css: SGOOD.replace(/\n}$/, `\n  ${rule}\n}`) });

  it('accepts the small good example', () => { expect(run()).toBe(''); });

  it('(a) knows which screen a rule is for: a rule of another screen changes nothing for this one', () => {
    expect(ruleApplies('html[data-view="training"][data-stage="free"] .main-col', { stage: 'free' })).toBe(true);
    expect(ruleApplies('html[data-view="training"][data-stage="free"] .main-col', { stage: 'workout' })).toBe(false);
    expect(ruleApplies('html[data-view="training"][data-stage="free"] .main-col', {})).toBe(false);
    expect(ruleApplies('html[data-view="training"] .main-col', { stage: 'free' })).toBe(true);
    expect(ruleApplies('html[data-view="training"]:not([data-devtools="1"]) .more', { devtools: true })).toBe(false);
    expect(ruleApplies('html[data-view="training"]:not([data-devtools="1"]) .more', { devtools: false })).toBe(true);
    expect(ruleApplies('html[data-conn="fresh"] .belt-banner', { conn: 'connected' })).toBe(false);
    expect(ruleApplies('html[data-conn="fresh"] .belt-banner', { conn: 'fresh' })).toBe(true);
    expect(ruleApplies('html:not([data-conn="fresh"]) #todayPlan', { conn: 'fresh' })).toBe(false);
    expect(ruleApplies('html[data-conn="fresh"] .belt-banner', {})).toBe(true);
    expect(run({ css: SGOOD.replace(/\n}$/, '\n  html[data-view="training"][data-stage="route"] .belt-banner { z-index: 1; }\n}') })).toBe('');
  });

  it('(b) the banner lies above the drawer, the messages and the module above the column: the layer of the column is the layer of everything in it', () => {
    // the drawer lies in the column (index.html), so the column scrolls instead of letting its rows sink under it
    expect(run({ css: SGOOD.replace(' overflow-y: auto; }\n  ' + FREE + ' :is', ' }\n  ' + FREE + ' :is') })).toMatch(/column.*scroll.*drawer/);
    expect(run({ css: SGOOD.replace('overflow-y: auto; }\n  ' + FREE + ' :is', 'overflow: hidden; }\n  ' + FREE + ' :is') })).toMatch(/clip|scroll/);
    expect(add(`${FREE} .main-col { z-index: 20; }`)).toMatch(/banner.*below the messages/);
    expect(add(`${FREE} .main-col { z-index: 60; }`)).toMatch(/banner.*below the messages/);
  });

  it('(c) nothing traps or clips what lies in the column: the banner, the drawer, the messages', () => {
    for (const rule of [`${FREE} .main-col { container-type: inline-size; }`, `${FREE} .main-col { filter: blur(1px); }`, `${FREE} .main-col { overflow: hidden; }`, '.layout { transform: translateZ(0); }'])
      expect(add(rule), rule).toMatch(/trap|clip/);
    // the document and the body may clip to the window
    expect(add('html[data-view="training"], html[data-view="training"] body { overflow: hidden; }')).toBe('');
  });

  it('(d) nothing that warns is hidden, with what holds it, in any file, and the status line cannot shrink away', () => {
    for (const sel of ['#progStatus', '.hero-speed', '.hero', '.live', '.main-col', '#messages', '#alarm', '#stopAlarm', '#unsupported', '#hiddenBanner', '.belt-banner'])
      expect(add(`html[data-view="training"][data-conn="fresh"] ${sel} { display: none; }`), sel).toMatch(/hides/);
    expect(run({ style: SSTYLE + '#progStatus { visibility: hidden; }' })).toMatch(/hides/);
    // what is inside them, the texts of the banner and of an alarm
    for (const sel of ['.bb-text', '.alarm-text']) expect(add(`${FREE} ${sel} { display: none; }`), sel).toMatch(/hides/);
    // a rule for the generic class of the status line that can reach it, and one that cannot
    expect(add(`${FREE} .hero-speed .hint { display: none; }`)).toMatch(/hides/);
    expect(add(`${FREE} .more #consoleCard .hint { display: none; }`)).toBe('');
    // the banner or an alarm made nothing by size or clipping
    for (const rule of [`${FREE} .belt-banner { height: 0; }`, `${FREE} #alarm { max-height: 0; }`, `${FREE} .belt-banner { clip-path: inset(50%); }`]) expect(add(rule), rule).toMatch(/hides/);
    // the connect panel replaces the line of text before a connection: that is not hiding
    expect(add(`${FREE} .belt-banner.bb-offline .bb-text { display: none; }`)).toBe('');
    expect(add(`${FREE} .status-line { max-height: 0; }`)).toMatch(/status line/);
    expect(add(`${FREE} .status-line { overflow: hidden; }`)).toMatch(/status line/);
    // allowed: nothing to say, and the other views
    expect(run({ style: SSTYLE + '.status-line:empty { display: none; }\nhtml:is([data-view="history"], [data-view="routes"]) :is(.live, .stage) { display: none; }' })).toBe('');
  });

  it('(g) the banner and the status line lie in the column\'s rows below the first (the message column covers the first) and above the drawing, which gives way first', () => {
    expect(add(`${FREE} .belt-banner { grid-row: 1; }`)).toMatch(/banner.*not be in the first row/);
    expect(run({ css: SGOOD.replace('position: relative; grid-row: 3;', 'position: relative;') })).toMatch(/banner.*grid-row/);
    expect(add(`${FREE} .belt-banner { grid-row: 7; }`)).toMatch(/banner.*above the drawing/);
    expect(add(`${FREE} .status-line { grid-row: 1; }`)).toMatch(/status line.*not be in the first row/);
    expect(add(`${FREE} .status-line { grid-row: 7; }`)).toMatch(/status line.*above the drawing/);
    // before a connection the banner is the connect panel over the whole column: not a row of text, so not this rule
    expect(run()).toBe('');
  });

  it('(i) two columns: a drawing beside the ring needs no row order with the banner and the status line; in the same column it does', () => {
    const two = (rules: string) => run({ css: `${SGOOD}\n@media (min-width: 1440px) and (min-height: 700px) {\n${rules}\n}` });
    const rows = `${FREE} .belt-banner { grid-column: 1; grid-row: 4; } ${FREE} .status-line { grid-column: 1; grid-row: 3; }`;
    expect(two(`${rows} ${FREE} #stageChart { grid-column: 2; grid-row: 1 / 7; }`)).toBe('');
    expect(two(`${rows} ${FREE} #stageChart { grid-column: 1; grid-row: 2; }`)).toMatch(/banner.*above the drawing/);
    expect(two(`${rows} ${FREE} #stageChart { grid-column: 2; grid-row: 1 / 7; } ${FREE} .belt-banner { grid-row: 1; }`)).toMatch(/banner.*not be in the first row/);
    // a drawing over both columns is one more row above them
    expect(two(`${rows} ${FREE} #stageChart { grid-column: 1 / -1; grid-row: 1; }`)).toMatch(/above the drawing/);
    expect(two(`${FREE} .main-col { position: static; }`)).toMatch(/position: fixed/);
    expect(two(`${FREE} .main-col { bottom: 0; }`)).toMatch(/room for the developer drawer/);
  });

  it('(j) the two-column rules keep what the large layout needs of the module, the messages and the banner', () => {
    const two = (rules: string) => run({ css: `${SGOOD}\n@media (min-width: 1440px) and (min-height: 700px) {\n${rules}\n}` });
    const LIVE = 'html[data-view="training"]';
    for (const [rule, says] of [
      ['.dock-foot { position: static; }', /dock-foot must be position: sticky/],
      ['.adjust { position: static; }', /adjust must be position: sticky/],
      ['.module-box { overflow-y: visible; }', /module-box must scroll/],
      ['#controlModule { position: absolute; }', /module must be position: fixed/],
      ['#controlModule { left: 0; }', /module must not set left/],
      ['#controlModule { width: 200px; }', /var\(--module-w\) wide/],
      ['#messages { right: 0; }', /message column must keep right/],
      ['#messages { overflow-y: visible; }', /message column needs a max-height/],
      ['.belt-banner { position: fixed; right: 0; }', /banner must keep right/],
    ] as const) expect(two(`${LIVE} ${rule}`), rule).toMatch(says);
  });

  it('(k) a drawing is beside the banner only when their columns do not overlap, however the span is written', () => {
    const two = (rules: string) => run({ css: `${SGOOD}\n@media (min-width: 1440px) and (min-height: 700px) {\n${rules}\n}` });
    const text = (column: string) => `${FREE} .belt-banner { grid-column: ${column}; grid-row: 4; } ${FREE} .status-line { grid-column: ${column}; grid-row: 3; }`;
    const chart = (column: string, row: string) => ` ${FREE} #stageChart { grid-column: ${column}; grid-row: ${row}; }`;
    expect(two(text('2') + chart('1 / 3', '2'))).toMatch(/above the drawing/);
    expect(two(text('2') + chart('1 / span 2', '2'))).toMatch(/above the drawing/);
    expect(two(text('1 / span 2') + chart('2', '1 / 7'))).toMatch(/above the drawing/);
    expect(two(text('1') + chart('2 / auto', '1 / 7'))).toMatch(/above the drawing/);
    expect(two(text('1 / 2') + chart('2 / span 1', '1 / 7'))).toBe('');
  });

  it('(h) a rule in @container, @supports or @layer holds only sometimes: it can break the contract, it cannot fulfil it', () => {
    const inside = (at: string, rule: string) => add(`${at} { ${rule} }`);
    for (const at of ['@container (max-height: 44px)', '@supports (display: grid)', '@layer late']) {
      expect(inside(at, `${FREE} .status-line { display: none; }`), at).toMatch(/hides what warns/);
      expect(inside(at, `${FREE} .belt-banner { display: none; }`), at).toMatch(/hides what warns/);
      expect(inside(at, '#stop { display: none; }'), at).toMatch(/display: none on the module or a control/);
      expect(inside(at, `${FREE} .belt-banner { grid-row: 1; }`), at).toMatch(/not be in the first row/);
    }
    // what is required has to hold without the condition
    const only = SGOOD.replace('grid-row: 2; }', '}').replace(/\n}$/, `\n  @container (min-width: 1px) { ${FREE} .status-line { grid-row: 2; } }\n}`);
    expect(run({ css: only })).toMatch(/status line.*grid-row/);
    // two conditions: a good rule in one does not make up for a bad one in another
    expect(add(`@container (max-height: 44px) { ${FREE} .belt-banner { grid-row: 1; } }\n  @container (min-height: 1px) { ${FREE} .belt-banner { grid-row: 3; } }`)).toMatch(/first row/);
    // two conditions that break it only together
    expect(add(`@container (max-height: 44px) { ${FREE} .belt-banner { position: absolute; } }\n  @container (min-width: 1px) { ${FREE} .belt-banner { right: 0; } }`)).toMatch(/belt banner must keep right/);
    // every other at-rule with a block counts as a condition too, and nested rules, which are not read, are reported
    for (const at of ['@scope (.side)', '@starting-style']) expect(inside(at, '#stop { display: none; }'), at).toMatch(/display: none on the module or a control/);
    expect(add('.side { & #stop { display: none; } }')).toMatch(/nested rules/);
    expect(add('@keyframes k { 50% { opacity: 0; } }\n  @font-face { font-family: x; }')).toBe('');
    // a rule that hides only the drawing is fine
    expect(inside('@container (max-height: 44px)', `${FREE} #stageChart { display: none; }`)).toBe('');
  });

  // The workout is a screen of its own in the same column: its drawing is the blocks, its rows are its own
  describe('the workout screen', () => {
    const WO = 'html[data-view="training"][data-stage="workout"]';
    const WHTML = SHTML.replace('<div id="stageChart"></div>', '<div id="stageChart"></div><div class="iv-blocks"></div>');
    const WGOOD = SGOOD.replace(/\n}$/, `
  ${WO} .main-col { position: fixed; z-index: 13; top: var(--hdr); left: var(--col-left); width: var(--col-w); bottom: calc(var(--dev-gap) + 24px); display: grid; overflow-y: auto; }
  ${WO} .belt-banner { position: relative; grid-row: 4; }
  ${WO} .status-line { flex-shrink: 0; grid-row: 3; }
  ${WO} .iv-blocks { grid-row: 6; }
}`);
    const wrun = (css: string) => checkLayoutContract(input({ html: WHTML, css, style: SSTYLE })).join('\n');
    const wadd = (rule: string) => wrun(WGOOD.replace(/\n}$/, `\n  ${rule}\n}`));

    it('accepts rows of its own', () => { expect(wrun(WGOOD)).toBe(''); });

    it('the banner and the status line are not in the first row and lie above the blocks, which give way first', () => {
      expect(wadd(`${WO} .belt-banner { grid-row: 1; }`)).toMatch(/banner.*not be in the first row/);
      expect(wadd(`${WO} .belt-banner { grid-row: 6; }`)).toMatch(/banner.*above the drawing/);
      expect(wadd(`${WO} .status-line { grid-row: 8; }`)).toMatch(/status line.*above the drawing/);
      expect(wrun(WGOOD.replace('position: relative; grid-row: 4;', 'position: relative;'))).toMatch(/banner.*grid-row/);
    });

    it('the column of the workout is held to the same rules as the free one', () => {
      expect(wrun(WGOOD.replace(`${WO} .main-col { position: fixed; z-index: 13;`, `${WO} .main-col { position: fixed; z-index: 60;`))).toMatch(/workout training.*below the messages/);
      expect(wrun(WGOOD.replace('display: grid; overflow-y: auto; }\n  ' + WO + ' .belt-banner', 'display: grid; }\n  ' + WO + ' .belt-banner'))).toMatch(/workout training.*scroll/);
      expect(wadd(`${WO} .status-line { display: none; }`)).toMatch(/hides what warns/);
    });
  });

  it('(e) the column keeps room for the module and the drawer: its width, its left edge and its bottom name them', () => {
    expect(run({ css: SGOOD.replace('--col-w: min(720px, calc(100vw - var(--module-w) - 32px))', '--col-w: 720px') })).toMatch(/column.*--module-w/);
    expect(run({ css: SGOOD.replace('left: var(--col-left)', 'left: 0') })).toMatch(/column.*--module-w/);
    expect(run({ css: SGOOD.replace('bottom: calc(var(--dev-gap) + 24px)', 'bottom: 24px') })).toMatch(/column.*--dev-gap/);
  });

  it('(f) a banner that is not fixed must lie in the fixed column; every rule of a screen also names the training view', () => {
    expect(run({ css: SGOOD.replace('position: fixed; z-index: 13; top', 'position: absolute; z-index: 13; top') })).toMatch(/column|fixed/);
    expect(add(`${FREE} .belt-banner { position: fixed; right: 0; }`)).toMatch(/belt banner must keep right/);
    expect(add('html[data-stage="free"] .stage { padding: 0; }')).toMatch(/data-view="training"/);
    // a rule for the column that names no screen, or all but one, is looked at for every screen it applies to
    expect(add('html[data-view="training"]:not([data-stage="free"]) .main-col { position: fixed; z-index: 60; top: var(--hdr); left: 0; width: 100%; bottom: 0; }')).toMatch(/workout training.*(layer|room)/);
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
  it('one column: the drawing and the blocks are no higher than half their width; from 1440 × 700 free training and the workout have two columns', () => {
    const at = layoutCss.indexOf('@media (min-width: 1440px) and (min-height: 700px)');
    expect(at).toBeGreaterThan(0);
    const one = layoutCss.slice(0, at), two = layoutCss.slice(at, layoutCss.indexOf('\n}', at));
    expect(one).toMatch(/#stageChart \{[^}]*max-height:calc\(var\(--col-w\) \/ 2\)/);
    expect(one).toMatch(/\.iv-blocks \{[^}]*max-height:calc\(var\(--col-w\) \/ 2\)/);
    expect(two).toMatch(/\.main-col \{[^}]*grid-template-columns:minmax\(440px, 2fr\) minmax\(0, 3fr\)/);
    expect(two).toMatch(/:is\(#stageChart, \.iv-blocks\)[^{]*\{[^}]*max-height:none/);
    // the ring gives way as in one column: with the developer drawer open a higher minimum pushes the banner out of view
    expect([...two.matchAll(/--ring: ?clamp\((\d+)px/g)].map(m => m[1])).toEqual(['140', '140']);
  });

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
