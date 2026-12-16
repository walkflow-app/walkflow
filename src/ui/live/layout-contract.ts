// The contract of the training layout (spec 0017, contracts/layout-contract.md): the layout may be changed freely as long as
// the controls stay reachable. The checks are pure functions over the text of index.html, of every CSS file and of the sources;
// layout-contract.test.ts reads the files and fails when a rule would hide, trap, cover or move out of reach Start, Pause, Stop,
// the speed slider and the − and + buttons. Selectors are matched by their last compound only (a rule that names a control or
// one of its containers is judged; `*` or `:nth-child` rules that reach it by position are not: those show only when the app is used).
// A rule in any other at-rule block (`@container`, `@supports`, `@layer`, `@scope`) may or may not win: the contract is checked
// without any of them, with each block's rules added and with all of them, so such a rule can break it but cannot fulfil it.
// It is a heuristic and does not catch what nobody writes by mistake: `font-size: 0` or `color: transparent` on the status line or a
// banner text, `height: 0` on a text inside the banner, a `:not(...)` in front of the generic `.hint`, `!important` (which changes
// which rule wins).

/** `condition`: the at-rule blocks around the rule other than `@media`; null when there are none. `nested`: the rule holds rules of its
 *  own, which are not read */
export interface Rule { important?: string[]; nested?: true; media: string | null; condition: string | null; selector: string; decls: Record<string, string>; file: string }
export interface Node { tag: string; id: string; classes: string[]; hidden: boolean; parent: Node | null; children: Node[] }

/** The controls and what contains them in the module */
const CONTROL_IDS = ['start', 'pause', 'stop', 'slider', 'minus', 'plus'] as const;
const LARGE_MEDIA = '(min-width: 1024px) and (min-height: 600px)';
/** Inside the large size: free training and the workout in two columns (spec 0021) */
const TWO_COLUMN_MEDIA = '(min-width: 1440px) and (min-height: 700px)';
/** A window too low for the speed buttons in the bar (spec 0021) */
const LOW_MEDIA = '(max-height: 499px)';
/** What decides where a box stands or how large it is */
const PLACING = /^(position|top|right|bottom|left|inset(-.*)?|(min-|max-)?(width|height)|margin(-.*)?|overflow(-.*)?|transform|translate|rotate|scale|float|order|contain|container(-.*)?|filter|backdrop-filter|perspective|will-change)$/;
/** The rules that may hide the module's container: the view gating (the controls exist in the training view only) */
const ALLOWED_HIDING = [/^html:not\(\[data-stop="controls"\]\) \.side$/];
/** The one rule that hides an ancestor: the page stays invisible until the texts are loaded (no flash of untranslated text) */
const ALLOWED_ANCESTOR_HIDING = /^html:not\(\.i18n-ready\) body$/;
/** Before any connection (conn-state.ts: fresh) there is no belt to run or to stop, and the connect panel is all the stage shows: the
 *  whole module container may be hidden then, and only it, and only in that state. Not for a lost connection, where its safety notice stays. */
const HIDDEN_BEFORE_CONNECTION = /^html\[data-view="training"\]\[data-conn="fresh"\] #controlModule$/;
/** Properties that make an element the containing block of its fixed descendants, and so trap the module */
export const TRAPPING: Record<string, (v: string) => boolean> = {
  transform: v => v !== 'none', translate: v => v !== 'none', rotate: v => v !== 'none', scale: v => v !== 'none',
  filter: v => v !== 'none', 'backdrop-filter': v => v !== 'none', perspective: v => v !== 'none',
  contain: v => /\b(layout|paint|strict|content)\b/.test(v), 'content-visibility': v => v !== 'visible',
  'container-type': v => v !== 'normal', 'will-change': v => /\b(transform|filter|perspective|contain|translate|rotate|scale)\b/.test(v),
};

// ---------- CSS ----------

function stripComments(s: string) { return s.replace(/\/\*[\s\S]*?\*\//g, ''); }

/** One level of :is() / :where() expanded, so `a :is(b, c)` becomes `a b` and `a c`. Nested groups are expanded repeatedly. */
export function expandIs(sel: string): string[] {
  const m = /:(?:is|where)\(/.exec(sel);
  if (!m) return [sel];
  let depth = 1;
  let i = m.index + m[0].length;
  const start = i;
  for (; i < sel.length && depth > 0; i++) { if (sel[i] === '(') depth++; else if (sel[i] === ')') depth--; }
  const inner = sel.slice(start, i - 1);
  const parts: string[] = [];
  let d = 0;
  let cur = '';
  for (const ch of inner) {
    if (ch === '(') d++;
    if (ch === ')') d--;
    if (ch === ',' && d === 0) { parts.push(cur); cur = ''; } else cur += ch;
  }
  parts.push(cur);
  const head = sel.slice(0, m.index);
  const tail = sel.slice(i);
  return parts.flatMap(p => expandIs(head + p.trim() + tail));
}

function splitTop(s: string, sep: string): string[] {
  const out: string[] = [];
  let d = 0;
  let cur = '';
  for (const ch of s) {
    if (ch === '(' || ch === '[') d++;
    if (ch === ')' || ch === ']') d--;
    if (ch === sep && d === 0) { out.push(cur); cur = ''; } else cur += ch;
  }
  out.push(cur);
  return out.map(x => x.trim()).filter(Boolean);
}

function parseDecls(body: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const d of splitTop(body, ';')) {
    const i = d.indexOf(':');
    if (i > 0) out[d.slice(0, i).trim().toLowerCase()] = d.slice(i + 1).replace(/!important/i, '').trim().toLowerCase();
  }
  return out;
}

/** The properties a block declares with !important */
function importantOf(body: string): { important?: string[] } {
  const names = splitTop(body, ';').filter(d => /!important/i.test(d)).map(d => d.slice(0, d.indexOf(':')).trim().toLowerCase());
  return names.length ? { important: names } : {};
}

/** The rules of a CSS text, with the `@media` query and the other conditions they sit in. At-rules without style rules (keyframes,
 *  font-face and the like) are left out. */
export function parseCss(text: string, file = ''): Rule[] {
  const src = stripComments(text);
  const rules: Rule[] = [];
  const walk = (s: string, media: string | null, condition: string | null) => {
    let i = 0;
    while (i < s.length) {
      const open = s.indexOf('{', i);
      if (open < 0) break;
      // A statement in front of the block (`@layer a, b;`) is no part of its head: left there it would take the block with it
      const head = s.slice(i, open).trim().replace(/^(?:@[\w-]+[^;]*;\s*)+/, '');
      let depth = 1;
      let j = open + 1;
      for (; j < s.length && depth > 0; j++) { if (s[j] === '{') depth++; else if (s[j] === '}') depth--; }
      const body = s.slice(open + 1, j - 1);
      i = j;
      // A query inside a query: both have to hold
      if (head.startsWith('@media')) walk(body, media === null ? head.slice(6).trim() : `${media} >> ${head.slice(6).trim()}`, condition);
      else if (/^@(?:-\w+-)?(keyframes|font-face|page|property|counter-style)\b/.test(head)) continue;
      else if (head.startsWith('@')) walk(body, media, condition === null ? head : `${condition} ${head}`);
      else for (const sel of splitTop(head, ',').flatMap(expandIs)) rules.push({ media, condition, selector: sel.replace(/\s+/g, ' '), decls: parseDecls(body), file, ...importantOf(body), ...(body.includes('{') && { nested: true as const }) });
    }
  };
  walk(src, null, null);
  return rules;
}

// ---------- HTML ----------

const VOID = new Set(['meta', 'link', 'img', 'input', 'br', 'hr', 'source', 'area', 'base', 'col', 'embed', 'wbr']);

/** A minimal tree of the elements of index.html (ids, classes, nesting); enough for this one document */
export function parseHtml(html: string): Node {
  const root: Node = { tag: '#root', id: '', classes: [], hidden: false, parent: null, children: [] };
  let cur = root;
  const re = /<!--[\s\S]*?-->|<(script|style)\b[\s\S]*?<\/\1>|<(\/?)([a-zA-Z][\w-]*)([^>]*?)(\/?)>/g;
  for (let m = re.exec(html); m; m = re.exec(html)) {
    if (!m[3]) continue;
    const tag = m[3].toLowerCase();
    if (m[2]) {
      for (let n: Node | null = cur; n; n = n.parent) if (n.tag === tag) { cur = n.parent ?? root; break; }
      continue;
    }
    const attrs = m[4] ?? '';
    const node: Node = {
      tag, parent: cur, children: [], hidden: /(^|\s)hidden(\s|=|$)/.test(attrs),
      id: /\bid="([^"]*)"/.exec(attrs)?.[1] ?? '',
      classes: (/\bclass="([^"]*)"/.exec(attrs)?.[1] ?? '').split(/\s+/).filter(Boolean),
    };
    cur.children.push(node);
    if (!m[5] && !VOID.has(tag)) cur = node;
  }
  return root;
}

export function findAll(root: Node, test: (n: Node) => boolean): Node[] {
  const out: Node[] = [];
  const walk = (n: Node) => { if (test(n)) out.push(n); n.children.forEach(walk); };
  walk(root);
  return out;
}

const ancestors = (n: Node): Node[] => { const out: Node[] = []; for (let p = n.parent; p && p.tag !== '#root'; p = p.parent) out.push(p); return out; };

// ---------- matching ----------

/** The last compound of a selector, without pseudo-elements; null when the rule styles a pseudo-element (not the element itself) */
function lastCompound(sel: string): string | null {
  const parts = sel.split(/\s*[>+~]\s*|\s+(?![^(]*\))(?![^[]*\])/).filter(Boolean);
  const last = parts.at(-1) ?? '';
  return /::/.test(last) || /:(before|after)\b/.test(last) ? null : last;
}

const clean = (x: string) => x.replace(/:not\((?:[^()]|\([^)]*\))*\)/g, '').replace(/\[[^\]]*\]/g, '').replace(/:[\w-]+(\([^)]*\))?/g, '');

/** Narrows `matches` where its loose match would be a false alarm: an id or class that the selector asks of an ancestor, and that
 *  stands somewhere in the page, has to be on one of the node's ancestors (one that the script adds could be anywhere) */
function under(n: Node, sel: string, all: Node[]): boolean {
  const last = lastCompound(sel);
  if (last === null || /[+~]/.test(clean(sel))) return true;
  const up = ancestors(n);
  return [...clean(sel.slice(0, sel.lastIndexOf(last))).matchAll(/([#.])([\w-]+)/g)].every(([, kind, name]) => {
    const has = (x: Node) => (kind === '#' ? x.id === name : x.classes.includes(name!));
    return up.some(has) || !all.some(has);
  });
}

/** Whether a node can match the rule's selector: tag, #id and .classes of the last compound must agree, attribute and pseudo-class
 *  conditions are assumed true. A last compound that names no id or class (`button`, `[hidden]`, `:not(...)`) is judged only for
 *  html and body, or when an id or class earlier in the selector belongs to one of the node's ancestors (`.side button`). */
export function matches(n: Node, sel: string): boolean {
  const c = lastCompound(sel);
  if (c === null) return false;
  const base = clean(c);
  const tag = /^[a-zA-Z][\w-]*/.exec(base)?.[0];
  if (tag && tag.toLowerCase() !== n.tag) return false;
  const ids = [...base.matchAll(/#([\w-]+)/g)].map(m => m[1]!);
  const classes = [...base.matchAll(/\.([\w-]+)/g)].map(m => m[1]!);
  if (ids.some(i => n.id !== i) || classes.some(k => !n.classes.includes(k))) return false;
  if (ids.length + classes.length > 0) return true;
  if (tag === 'html' || tag === 'body') return true;
  if (!tag) return false;
  const before = clean(sel.slice(0, Math.max(0, sel.lastIndexOf(c))));
  const up = ancestors(n);
  return [...before.matchAll(/[#.]([\w-]+)/g)].some(m => up.some(a => a.id === m[1] || a.classes.includes(m[1]!)));
}

const rulesFor = (rules: Rule[], n: Node) => rules.filter(r => matches(n, r.selector));

/** Which screen (`html[data-stage]`: free, workout, route) and which mode a rule is looked at in */
export interface Context { stage?: string; devtools?: boolean; conn?: string }

/** Whether a rule's selector can apply in a context: a `[data-stage="x"]` of another screen, or a developer-mode condition that
 *  does not hold, makes it not apply. Conditions the checker cannot know are assumed true. */
export function ruleApplies(selector: string, ctx: Context): boolean {
  for (const m of selector.matchAll(/(:not\()?\[data-stage="([\w-]+)"\]/g)) {
    const same = ctx.stage === m[2];
    if (m[1] ? same : !same) return false;
  }
  for (const m of selector.matchAll(/(:not\()?\[data-conn="([\w-]+)"\]/g)) {
    if (ctx.conn === undefined) continue;
    const same = ctx.conn === m[2];
    if (m[1] ? same : !same) return false;
  }
  for (const m of selector.matchAll(/(:not\()?\[data-devtools="1"\]/g)) {
    if (ctx.devtools === undefined) continue;
    if (m[1] ? ctx.devtools : !ctx.devtools) return false;
  }
  return true;
}
const isMedia = (r: Rule, query: string) => r.media !== null && r.media.replace(/\s+/g, ' ') === query;
const isLarge = (r: Rule) => isMedia(r, LARGE_MEDIA);

// ---------- the contract ----------

const STAGES = ['free', 'workout', 'route'];
/** What the column's size must name, so it leaves room for the module and the developer drawer */
const KEEP_VARS = new Set(['--module-w', '--dev-gap']);

/** The decls that apply to a node in a screen: rules without a media query and the large ones (with `two`, those of the two columns
 *  too), in source order */
function appliedIn(rules: Rule[], n: Node, ctx: Context, two = false): Record<string, string> {
  const m: Record<string, string> = {};
  for (const r of rulesFor(rules, n).filter(x => (x.media === null || isLarge(x) || (two && isMedia(x, TWO_COLUMN_MEDIA))) && ruleApplies(x.selector, ctx))) Object.assign(m, r.decls);
  return m;
}

function checkColumn(root: Node, rules: Rule[], bad: string[], moduleDecls: Record<string, string>) {
  const col = findAll(root, n => n.classes.includes('main-col'))[0];
  if (!col) return;
  const vars: Record<string, string> = {};
  for (const r of rules.filter(x => x.selector === ':root' && (x.media === null || isLarge(x) || isMedia(x, TWO_COLUMN_MEDIA)))) for (const [k, v] of Object.entries(r.decls)) if (k.startsWith('--')) vars[k] = v;
  const resolve = (v: string) => { let out = v; for (let i = 0; i < 5; i++) out = out.replace(/var\((--[\w-]+)\)/g, (all, name: string) => (KEEP_VARS.has(name) || vars[name] === undefined ? all : vars[name])); return out; };
  const one = (cls: string) => findAll(root, n => n.classes.includes(cls))[0];
  const drawer = one('more');
  const messages = findAll(root, n => n.id === 'messages')[0];
  const banner = findAll(root, n => n.id === 'beltBanner')[0];
  const status = one('status-line');

  // What holds the banner or the status line, up to the column
  const holders = new Set<Node>([col]);
  for (const part of [banner, status]) if (part) for (const a of ancestors(part)) if (a === col || ancestors(a).includes(col)) holders.add(a);
  // What must stay visible: the status line, the banner, the alarms, what holds them and the texts in them
  const warners = new Set<Node>();
  const ownWarners = new Set<Node>();
  for (const w of [status, banner, ...['alarm', 'stopAlarm', 'unsupported', 'hiddenBanner'].map(id => findAll(root, n => n.id === id)[0])]) if (w) { ownWarners.add(w); warners.add(w); for (const d of findAll(w, x => ['strong', 'p', 'span'].includes(x.tag) || x.classes.includes('bb-text'))) warners.add(d); for (const a of ancestors(w)) warners.add(a); }

  // One column, and two in a window large enough for them
  for (const two of [false, true]) for (const stage of STAGES) {
    // Looked at with a live connection: before one the banner is the connect panel over the whole column
    const ctx: Context = { stage, devtools: false, conn: 'connected' };
    const applied = (n: Node) => appliedIn(rules, n, ctx, two);
    const mine = applied(col);
    const forThisScreen = rulesFor(rules, col).some(r => ruleApplies(r.selector, ctx) && r.selector.includes(`[data-stage="${stage}"]`));
    if (!forThisScreen && mine.position !== 'fixed') continue;
    const where = `the column (.main-col) in ${stage} training${two ? ' (two columns)' : ''}`;
    if (mine.position !== 'fixed') bad.push(`${where} must be position: fixed in the large layout (the banner and the status line lie in it)`);
    // The layer of the column is the layer of the banner in it
    const z = Number(mine['z-index']);
    const drawerZ = drawer ? Number(applied(drawer)['z-index'] ?? 0) : 0;
    const messagesZ = messages ? Number(applied(messages)['z-index'] ?? 0) : 0;
    const moduleZ = Number(moduleDecls['z-index']);
    // The drawer is a child of the column (index.html): its layer is inside the column's, above the rows. So the column scrolls, and its
    // rows never sink under the drawer; a drawer outside the column has to lie below the column's layer instead.
    if (drawer && (drawer === col || ancestors(drawer).includes(col))) {
      if (!/^(auto|scroll)$/.test(mine['overflow-y'] ?? '')) bad.push(`${where} must scroll (overflow-y: auto): the developer drawer lies in it, above its rows, so a row that does not fit would sink under the drawer`);
    } else if (!(z > drawerZ)) bad.push(`the belt banner lies in ${where}, whose layer (${mine['z-index']}) must be above the developer drawer (${drawerZ})`);
    if (!(z < messagesZ && z < moduleZ)) bad.push(`the belt banner lies in ${where}, whose layer (${mine['z-index']}) must be below the messages and the module (${messagesZ}, ${moduleZ})`);
    // The banner and the status line are rows of their own, not the first (the message column lies over it, with its notices) and
    // before the drawing, which is the row that gives way and scrolls first: they never are
    const rowOf = (n: Node | undefined) => { const v = n ? /^(\d+)/.exec(applied(n)['grid-row'] ?? '') : null; return v ? Number(v[1]) : null; };
    // The columns of the grid it lies in, as [first line, last line]; all of them when it names none, ends at -1 or is written in a way
    // that is not read here
    const columnsOf = (n: Node): [number, number] => {
      const m = /^(\d+)(?:\s*\/\s*(?:(\d+)|span\s+(\d+)))?$/.exec((applied(n)['grid-column'] ?? '').trim());
      if (!m) return [1, Infinity];
      const from = Number(m[1]);
      return [from, m[2] ? Number(m[2]) : from + Number(m[3] ?? 1)];
    };
    // The drawing: the walk's chart in free training, the blocks in a workout
    const drawings = [findAll(root, n => n.id === 'stageChart')[0], one('iv-blocks')].filter((n): n is Node => n !== undefined);
    for (const [part, name] of [[banner, 'the belt banner'], [status, 'the status line']] as const) {
      if (!part) continue;
      const row = rowOf(part);
      // A drawing beside it, in other columns, is not above or below it
      const [from, to] = columnsOf(part);
      const drawingRows = drawings.filter(d => { const [start, end] = columnsOf(d); return start < to && from < end; }).map(rowOf).filter((v): v is number => v !== null);
      const chartRow = drawingRows.length ? Math.min(...drawingRows) : null;
      if (row === null) bad.push(`${name} in ${where} needs its own grid-row`);
      else if (row < 2) bad.push(`${name} in ${where} must not be in the first row: the message column starts there, over the column, and would cover it`);
      else if (chartRow !== null && row >= chartRow) bad.push(`${name} in ${where} must lie above the drawing: it is the row that gives way and scrolls first`);
    }
    // Room for the module and the developer drawer
    for (const p of ['width', 'left']) if (!/var\(--module-w\)/.test(resolve(mine[p] ?? ''))) bad.push(`${where} must keep room for the module: its ${p} must name var(--module-w)`);
    if (!/var\(--dev-gap\)/.test(resolve(mine.bottom ?? ''))) bad.push(`${where} must keep room for the developer drawer: its bottom must name var(--dev-gap)`);
  }

  // Nothing traps or clips the column or what holds the banner and the status line (the document and the body may clip to the window)
  for (const n of holders) for (const r of rulesFor(rules, n)) {
    for (const [p, test] of Object.entries(TRAPPING)) if (p !== 'will-change' || n !== col) { const v = r.decls[p]; if (v !== undefined && test(v)) bad.push(`${r.file}: "${r.selector}" sets ${p}: ${v} on the column or what holds the banner (it traps or clips what warns)`); }
    for (const p of ['overflow', 'overflow-x', 'overflow-y']) if (/\b(hidden|clip)\b/.test(r.decls[p] ?? '')) bad.push(`${r.file}: "${r.selector}" sets ${p}: ${r.decls[p]} on the column or what holds the banner or the status line (it clips what warns)`);
  }
  // The status line cannot shrink away
  if (status) for (const r of rulesFor(rules, status)) {
    for (const p of ['height', 'max-height']) if (/^0(px|%|em|rem)?$/.test(r.decls[p] ?? '')) bad.push(`${r.file}: "${r.selector}" sets ${p}: ${r.decls[p]} on the status line`);
    for (const p of ['overflow', 'overflow-x', 'overflow-y']) if (/\b(hidden|clip)\b/.test(r.decls[p] ?? '')) bad.push(`${r.file}: "${r.selector}" sets ${p}: ${r.decls[p]} on the status line, so it can be cut off`);
  }
  // Nothing that warns is hidden: not the status line, the banner, the alarms, what holds them or what is in them. Allowed: another view
  // than training, an empty line (nothing to say), what the hidden attribute does anyway, and the connect panel taking the place of the
  // banner's line of text before a connection (`.bb-offline`)
  // `.hint` is a class of many small texts: a rule that ends in a plain `.hint` counts only where its own ancestors can reach the node
  const reaches = (n: Node, sel: string) => {
    const last = lastCompound(sel) ?? '';
    if (last.replace(/\[[^\]]*\]|:[\w-]+(\([^)]*\))?/g, '') !== '.hint') return true;
    const tokens = [...sel.slice(0, sel.lastIndexOf(last)).replace(/\[[^\]]*\]/g, '').matchAll(/[#.]([\w-]+)/g)].map(m => m[1]!);
    return tokens.length === 0 || tokens.some(k => ancestors(n).some(a => a.id === k || a.classes.includes(k)));
  };
  for (const n of warners) for (const r of rulesFor(rules, n)) {
    if (ALLOWED_ANCESTOR_HIDING.test(r.selector) || /\[data-view="(?!training")/.test(r.selector) || /:empty\b/.test(r.selector) || /\[hidden\]/.test(r.selector) || /\.bb-offline/.test(r.selector) || !reaches(n, r.selector)) continue;
    const nothing = r.decls.display === 'none' || r.decls.visibility === 'hidden' || (r.decls.opacity !== undefined && Number(r.decls.opacity) === 0)
      || (ownWarners.has(n) && (/^0(px|%|em|rem)?$/.test(r.decls.height ?? '') || /^0(px|%|em|rem)?$/.test(r.decls['max-height'] ?? '') || (r.decls['clip-path'] !== undefined && r.decls['clip-path'] !== 'none')));
    if (nothing) bad.push(`${r.file}: "${r.selector}" hides what warns (the status line, the banner or an alarm, what holds them or what is in them)`);
  }
  // A rule of a screen names the training view too, so it cannot leak into another view
  for (const r of rules) if (/\[data-stage=/.test(r.selector) && !/\[data-view="training"\]/.test(r.selector)) bad.push(`${r.file}: "${r.selector}" names data-stage without [data-view="training"]`);
}

export interface ContractInput {
  html: string;
  css: { name: string; text: string }[];
  /** Non-test sources: path and text */
  sources: { path: string; text: string }[];
  /** Files that may touch the controls (the belt code list of scripts/paths.mjs) */
  isSafetyPath: (path: string) => boolean;
  knownCssImports: string[];
  layoutFile: string;
}

/** The violations of the contract; empty when it holds. What is required must hold without the conditional rules, and nothing may
 *  break when the rules of one condition, or of all of them, are added. */
export function checkLayoutContract(input: ContractInput): string[] {
  const all = input.css.flatMap(f => parseCss(f.text, f.name));
  const sets = [...new Set([null, ...all.map(r => r.condition)])].map(c => all.filter(r => r.condition === null || r.condition === c));
  return [...new Set([...sets, all].flatMap(rules => checkRules(input, rules)))];
}

function checkRules(input: ContractInput, rules: Rule[]): string[] {
  const bad: string[] = [];
  const root = parseHtml(input.html);
  for (const r of rules) if (r.nested) bad.push(`${r.file}: "${r.selector}" has nested rules, which the contract does not read: write them out`);
  const module = findAll(root, n => n.id === 'controlModule');

  // 1. The controls exist once and lie inside the module
  if (module.length !== 1) bad.push(`#controlModule must exist once (found ${module.length})`);
  const mod = module[0];
  const controls: Node[] = [];
  for (const id of CONTROL_IDS) {
    const found = findAll(root, n => n.id === id);
    if (found.length !== 1) { bad.push(`#${id} must exist once (found ${found.length})`); continue; }
    controls.push(found[0]!);
    if (mod && !ancestors(found[0]!).includes(mod)) bad.push(`#${id} must lie inside #controlModule`);
  }
  if (!mod) return bad;

  // 2. Nothing between the module and the viewport traps a fixed element, and nothing hides the controls or their containers
  for (const a of ancestors(mod)) {
    for (const r of rulesFor(rules, a)) for (const [p, test] of Object.entries(TRAPPING)) {
      const v = r.decls[p];
      if (v !== undefined && test(v)) bad.push(`${r.file}: "${r.selector}" sets ${p}: ${v} on an ancestor of the module (it would trap the fixed module)`);
    }
    // Hiding an ancestor hides the module without naming it
    for (const r of rulesFor(rules, a).filter(x => !ALLOWED_ANCESTOR_HIDING.test(x.selector))) if (r.decls.display === 'none' || r.decls.visibility === 'hidden') bad.push(`${r.file}: "${r.selector}" sets ${r.decls.display === 'none' ? 'display: none' : 'visibility: hidden'} on an ancestor of the module`);
  }
  const guarded = [mod, ...controls, ...controls.flatMap(ancestors).filter(n => n !== mod && ancestors(n).includes(mod) || n === mod)];
  const uniq = [...new Set(guarded)];
  for (const n of uniq) {
    for (const r of rulesFor(rules, n)) {
      const d = r.decls;
      const named = `${r.file}: "${r.selector}"`;
      if (d.display === 'none' && !ALLOWED_HIDING.some(re => re.test(r.selector)) && !(n === mod && HIDDEN_BEFORE_CONNECTION.test(r.selector))) bad.push(`${named} sets display: none on the module or a control`);
      if (d.visibility === 'hidden' || d.visibility === 'collapse') bad.push(`${named} sets visibility: ${d.visibility} on the module or a control`);
      if (d.opacity !== undefined && Number(d.opacity) === 0) bad.push(`${named} sets opacity: 0 on the module or a control`);
      if (d['pointer-events'] === 'none' && n !== mod) bad.push(`${named} sets pointer-events: none on a control or its box`);
      if (d['clip-path'] && d['clip-path'] !== 'none') bad.push(`${named} sets clip-path on the module or a control`);
      for (const p of ['width', 'height', 'max-height', 'max-width']) if (/^0(px|%|em|rem)?$/.test(d[p] ?? '')) bad.push(`${named} sets ${p}: ${d[p]} on the module or a control`);
      for (const [p, test] of Object.entries(TRAPPING)) if (n === mod && d[p] !== undefined && test(d[p]) && p !== 'will-change') bad.push(`${named} sets ${p} on the module itself`);
    }
  }
  // Nothing in index.html hides the module or a control from the start
  for (const n of uniq) if (n.hidden) bad.push(`index.html: <${n.tag}${n.id ? ` id="${n.id}"` : ''}> carries the hidden attribute`);
  // The module's own box: only the middle part scrolls, never the module's container; no inline style on the module
  if (/\bstyle=/.test(/<[^>]*id="controlModule"[^>]*>/.exec(input.html)?.[0] ?? '')) bad.push('#controlModule must not carry a style attribute in index.html');

  // 2b to 4 hold in the large layout and again with the rules of the two columns added, which win where they apply (spec 0021).
  // `merged` is what applies to the module
  let merged: Record<string, string> = {};
  for (const two of [false, true]) {
    const large = (r: Rule) => isLarge(r) || (two && isMedia(r, TWO_COLUMN_MEDIA));
    // 2b. Only the middle of the module scrolls: the box scrolls, − + stick to its top, Start / Pause / Stop with the notice to its bottom,
    // and nothing inside the module clips what it holds
    const inLarge = (n: Node) => { const m: Record<string, string> = {}; for (const r of rulesFor(rules, n).filter(large)) Object.assign(m, r.decls); return m; };
    const box = findAll(root, n => n.classes.includes('module-box') && ancestors(n).includes(mod))[0];
    if (!box) bad.push('the module needs its .module-box');
    else if (!/^(auto|scroll)$/.test(inLarge(box)['overflow-y'] ?? '')) bad.push('.module-box must scroll (overflow-y: auto) in the large layout: it is the only part of the module that does');
    // What applies to a part in the large layout: the rules without a media query and the large ones, in source order
    const applied = (n: Node) => { const m: Record<string, string> = {}; for (const r of rulesFor(rules, n).filter(x => x.media === null || large(x))) Object.assign(m, r.decls); return m; };
    const sticky = (cls: string, edge: 'top' | 'bottom') => {
      const n = findAll(root, x => x.classes.includes(cls) && ancestors(x).includes(mod))[0];
      const m = n ? applied(n) : {};
      if (!n || m.position !== 'sticky' || m[edge] === undefined) bad.push(`.${cls} must be position: sticky with ${edge} set in the large layout, so it never scrolls out of the module`);
      // Sticky does nothing on a box that is not drawn (display: contents), and a rule outside the media query could undo it
      if (n && (m.display === 'contents' || m.display === 'none')) bad.push(`.${cls} must draw its own box in the large layout (display: ${m.display} makes sticky do nothing)`);
      if (n) for (const r of rulesFor(rules, n).filter(x => x.media === null)) for (const p of ['position', 'overflow', 'overflow-x', 'overflow-y']) if (r.decls[p] !== undefined) bad.push(`${r.file}: "${r.selector}" sets ${p} on .${cls} outside the large layout's media query, where it can undo the sticky part`);
    };
    sticky('adjust', 'top');
    sticky('dock-foot', 'bottom');
    const foot = findAll(root, n => n.classes.includes('dock-foot'))[0];
    for (const id of ['start', 'pause', 'stop']) {
      const c = controls.find(n => n.id === id);
      if (foot && c && !ancestors(c).includes(foot)) bad.push(`#${id} must lie inside .dock-foot (the part of the module that stays in view)`);
    }
    for (const n of uniq) for (const r of rulesFor(rules, n)) {
      for (const p of ['overflow', 'overflow-x', 'overflow-y']) if (/\b(hidden|clip)\b/.test(r.decls[p] ?? '')) bad.push(`${r.file}: "${r.selector}" sets ${p}: ${r.decls[p]} on the module or what holds a control (it would clip)`);
    }

    // 3. The module is fixed at the right edge, above every other layer, below the header, and never moved sideways
    const modRules = rulesFor(rules, mod).filter(large);
    merged = {};
    for (const r of modRules) Object.assign(merged, r.decls);
    if (merged.position !== 'fixed') bad.push('the module must be position: fixed in the large layout');
    if (merged.right !== '0') bad.push('the module must be at right: 0');
    if (merged.left !== undefined && merged.left !== 'auto') bad.push('the module must not set left');
    if (!/^var\(--module-w\)$/.test(merged.width ?? '')) bad.push('the module must be var(--module-w) wide');
    if (!/var\(--hdr\)/.test(merged.top ?? '')) bad.push('the module must start below the header (top: var(--hdr))');
    const z = Number(merged['z-index']);
    const others = rules.filter(r => !uniq.some(n => matches(n, r.selector))).map(r => Number(r.decls['z-index'])).filter(Number.isFinite);
    if (!(z > Math.max(0, ...others))) bad.push(`the module's z-index (${merged['z-index']}) must be above every other layer (highest other: ${Math.max(0, ...others)})`);

    // 4. The message column and the belt banner stay left of the module
    const column = findAll(root, n => n.id === 'messages');
    if (column.length !== 1) bad.push('#messages must exist once');
    else {
      const m: Record<string, string> = {};
      for (const r of rulesFor(rules, column[0]!).filter(large)) Object.assign(m, r.decls);
      if (!/var\(--module-w\)/.test(m.right ?? '')) bad.push('the message column must keep right: var(--module-w)');
      if (!m['max-height'] || !/^(auto|scroll)$/.test(m['overflow-y'] ?? '')) bad.push('the message column needs a max-height and overflow-y: auto');
      // A column that takes no clicks (its room around the cards) must give them back to its children: the alarms' buttons
      if (m['pointer-events'] === 'none' && !rules.some(r => large(r) && /(#messages|\.messages)\s*>\s*\*/.test(r.selector) && r.decls['pointer-events'] === 'auto')) bad.push('the message column takes no clicks, so `.messages > *` must restore pointer-events: auto (the alarms\' buttons)');
    }
    const banner = findAll(root, n => n.id === 'beltBanner')[0];
    if (banner) {
      // A banner that lies in the column (position: relative) takes its width from it; any other must keep clear of the module itself
      const keepsClear = STAGES.every(stage => {
        const ctx = { stage, devtools: false };
        const mine = rulesFor(rules, banner).filter(r => ruleApplies(r.selector, ctx));
        const own: Record<string, string> = {}, all: Record<string, string> = {};
        for (const r of mine.filter(large)) Object.assign(own, r.decls);
        for (const r of mine.filter(x => x.media === null || large(x))) Object.assign(all, r.decls);
        return /var\(--module-w\)/.test(own.right ?? '') || /^(relative|static)$/.test(all.position ?? '');
      });
      if (!keepsClear) bad.push('the belt banner must keep right: var(--module-w)');
    }
  }

  // 4b. The one column of free training and the workout (spec 0020): `.main-col` is fixed, `.live`, `.hero` and `.stage` are
  // `display: contents` in it. Looked at per screen (`data-stage`): what the banner and the status line need, they get in each.
  checkColumn(root, rules, bad, merged);

  // 5. Quiet mode hides only the safety notice, developer mode only the console and the log
  for (const r of rules) {
    if (/\[data-quiet=/.test(r.selector) && r.decls.display === 'none' && !/safety-notice|safetyNotice|module-notice/.test(r.selector)) bad.push(`${r.file}: "${r.selector}" hides more than the safety notice in quiet mode`);
    if (/\[data-dev(tools)?=/.test(r.selector) && r.decls.display === 'none' && !/#consoleCard|#logCard|\.dev-toggle|#devDemo|\.more\b(?![-_])/.test(r.selector)) bad.push(`${r.file}: "${r.selector}" hides more than the console in developer mode`);
  }

  // 6. The layout file touches nothing of the stop bar. A rule of it sits behind one of the arrangement queries, or it is shared by
  // every size: then it is scoped to the training view and only says how a part looks, never where it stands (no fixed or sticky
  // position, no layer, and nothing about where or how large the module, the messages or the belt banner are: the checks above read
  // the large layout's own rules, which a shared, more specific one would beat). What all of them do at which size is checked in
  // layout-arrangements.ts
  const placed = new Set<Node>();
  for (const n of [...module, ...findAll(root, x => x.id === 'messages' || x.id === 'beltBanner')]) for (const x of [n, ...ancestors(n)]) placed.add(x);
  for (const m of module) for (const x of findAll(m, () => true)) placed.add(x);
  const everything = findAll(root, () => true);
  for (const r of rules.filter(x => x.file === input.layoutFile)) {
    if (/stopbar|sbStop|stopBar/.test(r.selector)) bad.push(`${r.file}: "${r.selector}" must not touch the stop bar`);
    if (r.media !== null) {
      if (![LARGE_MEDIA, TWO_COLUMN_MEDIA, `not all and ${LARGE_MEDIA}`, LOW_MEDIA].includes(r.media.replace(/\s+/g, ' '))) bad.push(`${r.file}: "${r.selector}" is outside the arrangements' media queries`);
    } else if (!/^\.(module-(notice|grip)|mode-card|cap-note)$/.test(r.selector) && r.selector !== ':root') {
      if (!r.selector.startsWith('html[data-view="training"]')) bad.push(`${r.file}: "${r.selector}" holds at every size, so it must be scoped to the training view`);
      if (/^(fixed|sticky)$/.test(r.decls.position ?? '') || r.decls['z-index'] !== undefined) bad.push(`${r.file}: "${r.selector}" holds at every size, so it must not place anything (fixed, sticky or a layer)`);
      const moves = Object.keys(r.decls).filter(p => PLACING.test(p));
      if (moves.length && [...placed].some(n => matches(n, r.selector) && under(n, r.selector, everything))) bad.push(`${r.file}: "${r.selector}" holds at every size, so it must not move or size the module, the messages or the belt banner (${moves.join(', ')})`);
    }
  }

  // 7. (the dock's place under the large size is part of layout-arrangements.ts)

  // 8. Only belt code refers to the controls' ids and the dock
  const touch = new RegExp(String.raw`(?:\$\w*|getElementById|querySelector)\(\s*['"](?:#|\.)?(?:${[...CONTROL_IDS, 'controlModule', 'dock'].join('|')})['"]\s*\)`);
  for (const s of input.sources) if (!input.isSafetyPath(s.path) && touch.test(s.text)) bad.push(`${s.path} refers to a control or the dock and is not in the belt code list`);

  // 9. Every CSS import is known
  for (const s of input.sources) for (const m of s.text.matchAll(/import\s+(?:[^'";]*from\s+)?['"]([^'"]+\.css)['"]/g)) {
    const name = m[1]!.split('/').at(-1)!;
    if (!input.knownCssImports.includes(name)) bad.push(`${s.path} imports ${m[1]} which the contract does not know: add it to knownCssImports and check it`);
  }
  return bad;
}
