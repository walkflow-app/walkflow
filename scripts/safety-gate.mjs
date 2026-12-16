// The safety gate of a pull request (CI job `safety-gate`, see CONTRIBUTING.md): code that decides what reaches the treadmill
// changes only together with a test, and says so. A missing test fails the check; a title that is not `safety` is a warning,
// because a refactor of safety code is not a safety change.
//
//   node scripts/safety-gate.mjs <base ref> "<pull request title>"
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { SAFETY } from './paths.mjs';

// Code that can change what is sent to the belt or what the person is warned about: scripts/paths.mjs (one list for the gate,
// the pipeline and the choice of the reviewing model)
const TEST = /\.test\.ts$/;
// A test counts for safety code only where safety code is tested: next to it, or under tests/
const SAFETY_TEST = [/^src\/core\/safety\//, /^src\/ui\/live\//, /^src\/core\/training\//, /^src\/ui\/background/, /^src\/platform\/bt-devices/, /^electron\//, /^tests\//];

export function checkSafetyGate({ files, title, libraryChanged = false }) {
  const errors = [], warnings = [];
  const safety = files.filter(f => SAFETY.some(p => p.test(f)) && !TEST.test(f));
  const tests = files.filter(f => TEST.test(f) && SAFETY_TEST.some(p => p.test(f)));
  const isSafetyTitle = /^safety(\(.+\))?!?:/.test(title);
  if (safety.length && !tests.length)
    errors.push(`Safety code changed without a changed test: ${safety.join(', ')}. Write the test first (CONTRIBUTING.md → Pull requests).`);
  if (safety.length && !isSafetyTitle)
    warnings.push(`Safety code changed but the title is not "safety(…)": fine for a refactor that changes no behaviour, otherwise use the safety type.`);
  if (libraryChanged)
    warnings.push('New ftms-treadmill version: with a Safety section in its changelog the release waits for the short check (HARDWARE-TESTS.md).');
  return { errors, warnings };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [base = 'origin/main', title = ''] = process.argv.slice(2);
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8' });
  const files = git('diff', '--name-only', `${base}...HEAD`).split('\n').filter(Boolean);
  const libraryChanged = /^[+-]\s*"ftms-treadmill":/m.test(git('diff', `${base}...HEAD`, '--', 'package.json'));
  const { errors, warnings } = checkSafetyGate({ files, title, libraryChanged });
  for (const w of warnings) console.log(`::warning::${w}`);
  for (const e of errors) console.log(`::error::${e}`);
  console.log(errors.length ? 'Safety gate: failed' : 'Safety gate: passed');
  process.exitCode = errors.length ? 1 : 0;
}
