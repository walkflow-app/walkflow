// What of the agent pipeline differs in this repository; agent-pipeline.mjs itself is the same file in walkflow, ftms-treadmill
// and route-store. The belt-code lists are in paths.mjs.

export const HOME = 'walkflow-app/walkflow';

/** What `main` needs green */
export const REQUIRED_CHECKS = ['test', 'safety-gate'];

/** A fix of remarks up to this many lines is merged without another review (0: never) */
export const UNREVIEWED_LINES = 30;

/** Never merged by an agent: the rules (CLAUDE.md, .claude/, .github/, scripts/), the build and test configuration, dependencies
 *  (but for plain updates of Dependabot, bumpProblem in agent-pipeline.mjs), and the legal pages: the stop list of meta
 *  process/PRINCIPLES.md. A deny list */
export const PROTECTED = [
  /^\.github\//, /^\.claude\//, /(^|\/)CLAUDE\.md$/, /^scripts\//, /^tests\/architecture\.test\.ts$/,
  /^package(-lock)?\.json$/, /^\.npmrc$/, /^\.nvmrc$/, /^\.node-version$/, /^\.husky\//,
  /^\.oxlintrc\.json$/, /^knip\.json$/, /^tsconfig[^/]*\.json$/, /^vite\.config\.ts$/, /^vitest\.config/,
  /^release-please-config\.json$/, /^\.release-please-manifest\.json$/, /^electron-builder\.config\.cjs$/,
  /^public\/legal\//,
];

/** HARDWARE-TESTS.md is ordinary for an agent that adds checks, but only a person removes one or ticks one off (also a new one that is already ticked)
 *  @type {string | null} */
export const CHECKLIST = 'HARDWARE-TESTS.md';

/** The library that drives the belt: a new version of it is a safety change, never a plain update
 *  @type {string | null} */
export const LIBRARY = 'ftms-treadmill';
