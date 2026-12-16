// The layout contract at fixed window sizes (spec 0021). The checks of layout-contract.ts read the rules of the large layout;
// these ask, for each size, which rules really apply there and what that leaves of the controls, the bar, the safety notice and
// the stop bar. Pure, over the text of index.html and the CSS files. A heuristic like the contract it belongs to: a rule whose
// condition it cannot know (another media feature, @container, a state it does not follow, a pseudo-class) is looked at with and
// without, so it can break a check and never fulfil one.

import { findAll, matches, parseCss, parseHtml, ruleApplies, TRAPPING, type Node, type Rule } from './layout-contract';

export const LARGE = '(min-width: 1024px) and (min-height: 600px)';
export const NARROW = `not all and ${LARGE}`;

export interface Size { width: number; height: number }

/** The sizes of spec 0021 (SC-001), a wide and low window, and both sides of the large size */
export const SIZES: readonly Size[] = ([
  [360, 640], [390, 844], [667, 375], [844, 390], [768, 1024], [1023, 800], [1024, 599], [1024, 600], [1100, 480],
  [1280, 560], [1280, 800], [1440, 900], [2000, 1040], [2560, 1440],
] as const).map(([width, height]) => ({ width, height }));

function feature(part: string, size: Size): boolean | null {
  if (part === 'all' || part === 'screen') return true;
  if (part === 'print') return false;
  const m = /^\(\s*(min|max)-(width|height)\s*:\s*([\d.]+)px\s*\)$/.exec(part);
  if (!m) return null;
  const value = size[m[2] as 'width' | 'height'];
  return m[1] === 'min' ? value >= Number(m[3]) : value <= Number(m[3]);
}

function query(q: string, size: Size): boolean | null {
  const negated = /^not\s+/.test(q);
  const parts = new Set(q.replace(/^(?:not|only)\s+/, '').split(/\s+and\s+/).map(p => feature(p.trim(), size)));
  if (parts.has(false)) return negated;
  return parts.has(null) ? null : !negated;
}

/** Whether a media query applies at a size; null when it cannot be known. `>>` joins the queries of nested blocks (parseCss). */
export function mediaApplies(media: string, size: Size): boolean | null {
  const blocks = media.split('>>').map(list => {
    const each = new Set(list.split(',').map(q => query(q.trim(), size)));
    return each.has(true) ? true : each.has(null) ? null : false;
  });
  const all = new Set(blocks);
  return all.has(false) ? false : all.has(null) ? null : true;
}

/** A number that orders selectors as the cascade does (ids, then classes, attributes and pseudo-classes, then types) */
export function specificity(selector: string): number {
  const s = selector.replace(/:not\(/g, ' ').replace(/\)/g, ' ');
  const attributes = s.match(/\[[^\]]*\]/g)?.length ?? 0;
  const bare = s.replace(/\[[^\]]*\]/g, ' ').replace(/::[\w-]+/g, ' ');
  const ids = bare.match(/#[\w-]+/g)?.length ?? 0;
  const classes = bare.match(/\.[\w-]+|:[\w-]+/g)?.length ?? 0;
  const types = bare.replace(/[#.:][\w-]+/g, '').match(/(?:^|[\s>+~])[a-zA-Z][\w-]*/g)?.length ?? 0;
  return ids * 10000 + (classes + attributes) * 100 + types;
}

interface State { view: 'training' | 'workouts'; stage: string; conn: 'fresh' | 'connected' | 'lost' }

/** false: the selector cannot apply in this state; true: it does; null: it may */
function selectorApplies(selector: string, s: State): boolean | null {
  if (!ruleApplies(selector, { stage: s.stage, conn: s.conn, devtools: false })) return false;
  const root: Record<string, string> = { view: s.view, stop: s.view === 'training' ? 'controls' : 'bar', quiet: '0', dev: '0' };
  for (const m of selector.matchAll(/(:not\()?\[data-(view|stop|quiet|dev)="([\w-]+)"\]/g)) if ((root[m[2]!] === m[3]) === Boolean(m[1])) return false;
  for (const m of selector.matchAll(/(:not\()?\.connected(?![\w-])/g)) if ((s.conn === 'connected') === Boolean(m[1])) return false;
  // The texts are loaded
  if (selector.includes(':not(.i18n-ready)')) return false;
  // What carries the attribute is hidden anyway
  if (/\[hidden\]/.test(selector.replace(/:not\(\[hidden\]\)/g, ''))) return false;
  const rest = selector
    .replace(/:not\(\[data-(?:view|stage|conn|stop|quiet|dev|devtools)="[\w-]+"\]\)|:not\(\[hidden\]\)|:not\(\.connected\)/g, '')
    .replace(/\[data-(?:view|stage|conn|stop|quiet|dev|devtools)="[\w-]+"\]|\.connected(?![\w-])|:root(?![\w-])/g, '');
  return /\[|(?<!:):(?!:)/.test(rest) ? null : true;
}

export interface ArrangementInput { html: string; css: { name: string; text: string }[] }

const CONTROLS = ['start', 'pause', 'stop', 'minus', 'plus'];
const STAGES = ['free', 'workout', 'route'];
const CONNS = ['fresh', 'connected', 'lost'] as const;

const chain = (n: Node): Node[] => { const out: Node[] = []; for (let p: Node | null = n; p && p.tag !== '#root'; p = p.parent) out.push(p); return out; };

/** The violations at any of the sizes; empty when every arrangement holds */
export function checkArrangements(input: ArrangementInput): string[] {
  const rules = input.css.flatMap(f => parseCss(f.text, f.name));
  const root = parseHtml(input.html);
  const nodes = findAll(root, n => n !== root);
  const byClass = (c: string) => nodes.filter(n => n.classes.includes(c));
  const byId = (id: string) => nodes.filter(n => n.id === id);

  const missing: string[] = [];
  const once = (found: Node[], name: string) => { if (found.length !== 1) missing.push(`${name} must exist once (found ${found.length})`); return found[0]; };
  const dock = once(byClass('dock'), '.dock');
  const app = once(byClass('app'), '.app');
  const stopbar = once(byClass('stopbar'), '.stopbar');
  const barStop = once(byId('sbStop'), '#sbStop');
  const controls = CONTROLS.map(id => [id, byId(id)[0]] as const);
  const notices = byClass('safety-notice');
  if (!dock || !app || !stopbar || !barStop) return missing;
  const inDock = new Set([dock, ...findAll(dock, n => n !== dock)]);

  // Which rules can match which element does not depend on the size or the state
  const cache = new Map<Node, Rule[]>();
  const matching = (n: Node) => {
    let list = cache.get(n);
    if (!list) { list = rules.filter(r => matches(n, r.selector)).sort((a, b) => specificity(a.selector) - specificity(b.selector)); cache.set(n, list); }
    return list;
  };

  const found = new Set<string>(missing);
  for (const size of SIZES) {
    const large = mediaApplies(LARGE, size);
    const media = new Map(rules.map(r => r.media).map(m => [m, m === null ? true : mediaApplies(m, size)]));
    const states: State[] = [
      ...STAGES.flatMap(stage => CONNS.map(conn => ({ view: 'training' as const, stage, conn }))),
      { view: 'workouts', stage: 'free', conn: 'connected' },
    ];
    for (const state of states) for (const maybe of [false, true]) {
      const where = `${size.width}x${size.height} ${state.view === 'training' ? `${state.stage} ${state.conn}` : 'other view'}`;
      const bad = (text: string) => found.add(`${where}: ${text}`);
      const on = (r: Rule) => {
        const m = media.get(r.media);
        const s = selectorApplies(r.selector, state);
        if (m === false || s === false) return false;
        return maybe || (m === true && s === true && r.condition === null);
      };
      const styles = new Map<Node, Record<string, string>>();
      const style = (n: Node) => {
        let d = styles.get(n);
        if (!d) { d = Object.assign({}, ...matching(n).filter(on).map(r => r.decls)) as Record<string, string>; styles.set(n, d); }
        return d;
      };
      const shown = (n: Node) => chain(n).every(a => {
        const d = style(a);
        return !a.hidden && d.display !== 'none' && d.visibility !== 'hidden' && d.visibility !== 'collapse' && !(d.opacity !== undefined && Number(d.opacity) === 0);
      });

      if (state.view !== 'training') {
        if (!shown(barStop)) bad('the stop bar\'s Stop is not shown');
        const d = style(stopbar);
        const held = (v: string | undefined) => v !== undefined && v !== 'auto';
        if (!/^(fixed|sticky)$/.test(d.position ?? '') || !(held(d.top) || held(d.bottom))) bad('the stop bar scrolls away (it must be fixed or sticky at an edge)');
        continue;
      }

      // Before the first connection the large layout shows the connect panel only, without the module
      if (!(large && state.conn === 'fresh')) for (const [id, node] of controls) if (node && !shown(node)) bad(`#${id} is not shown`);

      const count = notices.filter(shown).length;
      if (state.conn === 'fresh' ? count > 1 : count !== 1) bad(`${count} safety notices show (exactly one must)`);

      // The bar of a small window: at the bottom edge while there is, or was, a connection
      if (large || state.conn === 'fresh') continue;
      const bar = style(dock);
      if (bar.position !== 'fixed') bad('the bar (.dock) is not fixed');
      else if (bar.bottom !== '0' || bar.left !== '0' || bar.right !== '0') bad('the bar (.dock) is not fixed to the bottom edge');
      if (bar.display === 'contents') bad('the bar (.dock) draws no box of its own');
      if (!(parseFloat(style(app)['padding-bottom'] ?? '0') > 0)) bad('there is no room under the page for the bar (.app padding-bottom)');
      for (const a of chain(dock).slice(1)) {
        const d = style(a);
        // No box, so nothing of this can trap or layer what it holds
        if (d.display === 'contents') continue;
        const name = a.id ? `#${a.id}` : a.classes.length ? `.${a.classes[0]}` : a.tag;
        for (const [p, test] of Object.entries(TRAPPING)) if (d[p] !== undefined && test(d[p])) bad(`${name} sets ${p}: ${d[p]}, which traps or clips the bar`);
        const layered = d.position === 'sticky' || d.position === 'fixed' || (d.position === 'relative' || d.position === 'absolute') && d['z-index'] !== undefined && d['z-index'] !== 'auto';
        if (layered || d.isolation === 'isolate' || (d.opacity !== undefined && Number(d.opacity) < 1)) bad(`${name} keeps the bar below what comes after it (a layer of its own)`);
      }
      // Above everything that can be on the screen with it (dialogs are in the browser's top layer)
      const z = Number(bar['z-index']);
      for (const r of rules) {
        const other = Number(r.decls['z-index']);
        if (!Number.isFinite(other) || !on(r)) continue;
        const targets = nodes.filter(n => matches(n, r.selector));
        if (targets.some(n => inDock.has(n)) || (targets.length > 0 && !targets.some(shown))) continue;
        if (!(z > other)) bad(`something lies over the bar: "${r.selector}" has z-index ${other}, the bar ${bar['z-index'] ?? 'none'}`);
      }
    }
  }
  return [...found];
}
