// The release gate (meta decision 0019): the treadmill is checked only for what only a treadmill can show. A release waits for
// the maintainer when a pull request merged since the last one has the label needs-hardware (set on purpose, with a reason),
// or takes a new ftms-treadmill version whose release notes have a "Safety" section (or cannot be read), goes back to an
// older one, or changes package.json so much that GitHub gives no diff to read the version from. Such a pull request
// needs a comment that is only the line "/hardware-ok", written after its merge by an owner named in .github/CODEOWNERS; or
// one such comment on the release pull request, written after the last of them was merged, for all. Run by the release skill
// before the release pull request is merged, and by release.yml before anything is built. A Safety section comes from the
// library's `safety` commits; belt code under another type is covered only by the library's own gate, which reads paths.
//
//   node scripts/release-gate.mjs <ref> [<release pull request>]
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

/** The owners of everything (the line "*" of CODEOWNERS), without "@" */
export const owners = codeowners => (/^\*\s+(.+)$/m.exec(codeowners)?.[1] ?? '').split(/\s+/).filter(Boolean).map(o => o.replace(/^@/, ''));

/** A comment that confirms the hardware checks: "/hardware-ok" alone on a line, by an owner, after `after` (ISO time) */
export const confirms = (c, who, after) => who.includes(c.user) && /^\/hardware-ok\s*$/m.test(c.body ?? '') && c.createdAt > after;

/** The ftms-treadmill versions a pull request goes from and to, or null when it does not change the version. Both unknown when
 *  package.json changed and GitHub gives no diff for it */
export function libraryBump(files) {
  const file = files.find(f => f.filename === 'package.json');
  if (file && file.patch === undefined && file.changes !== 0) return { from: undefined, to: undefined };
  const patch = file?.patch ?? '';
  const version = sign => new RegExp(`^\\${sign}\\s*"ftms-treadmill":\\s*"([^"]+)"`, 'm').exec(patch)?.[1];
  const from = version('-'), to = version('+');
  return to ? { from, to } : null;
}

const parts = v => v.replace(/^[^0-9]*/, '').split('.').map(Number);
const newer = (a, b) => { const x = parts(a), y = parts(b); const i = x.findIndex((n, k) => n !== y[k]); return i >= 0 && x[i] > y[i]; };

/** Whether a library version after `from` up to `to` has a Safety section. releases: [{ tag_name, body }] of ftms-treadmill.
 *  In doubt yes: no release for `to`, no version to start from, or a step back (what it takes away is in no notes). */
export function safetyRelease(releases, { from, to }) {
  if (!from || !releases.some(r => r.tag_name === `v${parts(to).join('.')}`) || newer(from, to)) return true;
  const taken = releases.filter(r => /^v\d/.test(r.tag_name) && newer(r.tag_name, from) && !newer(r.tag_name, to));
  // Notes without the version heading of release-please (empty, or written by hand) say nothing: hold
  return taken.some(r => !/^#{2,3} \[?\d+\.\d+/m.test(r.body ?? '') || /^#{2,3}\s*Safety\b/m.test(r.body));
}

/** The pull requests that still wait for the hardware checks. prs: [{ number, title, files, labels, comments, mergedAt }] */
export function releaseGate(prs, releaseComments, who, libraryReleases = []) {
  const needs = prs.filter(p => {
    if (p.labels.includes('needs-hardware')) return true;
    const bump = libraryBump(p.files);
    return bump !== null && safetyRelease(libraryReleases, bump);
  });
  const lastMerge = needs.map(p => p.mergedAt).sort().at(-1) ?? '';
  if (releaseComments.some(c => confirms(c, who, lastMerge))) return [];
  return needs.filter(p => !p.comments.some(c => confirms(c, who, p.mergedAt)));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [ref = 'HEAD', releasePr] = process.argv.slice(2);
  const repo = process.env.GITHUB_REPOSITORY ?? 'walkflow-app/walkflow';
  const git = (...a) => execFileSync('git', a, { encoding: 'utf8' }).trim();
  const api = path => JSON.parse(execFileSync('gh', ['api', path], { encoding: 'utf8', maxBuffer: 64 << 20 }));
  const pages = path => JSON.parse(execFileSync('gh', ['api', '--paginate', '--slurp', path], { encoding: 'utf8', maxBuffer: 64 << 20 })).flat();
  const comments = n => pages(`repos/${repo}/issues/${n}/comments?per_page=100`).map(c => ({ user: c.user?.login, body: c.body, createdAt: c.created_at }));
  const who = owners(git('show', `${ref}:.github/CODEOWNERS`));
  if (!who.length) throw new Error('.github/CODEOWNERS names no owner for "*"');
  // The last release before <ref> (its tag itself when <ref> is the new tag)
  const last = git('describe', '--tags', '--abbrev=0', '--match', 'v*', `${ref}^`);
  const numbers = git('log', '--format=%s', `${last}..${ref}`).split('\n').map(s => /\(#(\d+)\)$/.exec(s)?.[1]).filter(Boolean);
  // The release pull request: given, or the one that made <ref>
  const rel = releasePr ?? api(`repos/${repo}/commits/${git('rev-parse', ref)}/pulls`)[0]?.number?.toString();
  const prs = numbers.filter(n => n !== rel).map(n => {
    const p = api(`repos/${repo}/pulls/${n}`);
    return {
      number: n, title: p.title, labels: p.labels.map(l => l.name), mergedAt: p.merged_at ?? '',
      files: pages(`repos/${repo}/pulls/${n}/files?per_page=100`), comments: comments(n),
    };
  });
  const libraryReleases = prs.some(p => libraryBump(p.files)) ? pages('repos/walkflow-app/ftms-treadmill/releases?per_page=100').filter(r => !r.draft) : [];
  const open = releaseGate(prs, rel ? comments(rel) : [], who, libraryReleases);
  console.log(`Since ${last}: ${prs.length} pull requests, ${open.length} waiting for the hardware checks.`);
  for (const p of open) console.log(`::error::#${p.number} ${p.title}: run the short check (HARDWARE-TESTS.md) and what the pull request names on a treadmill, then comment "/hardware-ok" on it (or once on the release pull request for all).`);
  process.exitCode = open.length ? 1 : 0;
}
