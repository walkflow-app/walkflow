# Walkflow: notes for agents

Walkflow drives a real treadmill that a person is standing on. Safety is a matter of course here, not the goal that overrides
everything: code that can end in a command to the belt (**belt code**, the list `SAFETY` in `scripts/paths.mjs`) is built test
first and reviewed by the safety reviewer; everything else, also what lies nearby, is ordinary work. Agents build and merge belt code (the
maintainer's decision, 2026-11-22); the treadmill is checked only for what only a treadmill can show (below). Read [README.md](README.md), [CONTRIBUTING.md](CONTRIBUTING.md) and
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) before changing code; this file only adds what an agent tends to miss.

## The repositories of walkflow-app

Cloned side by side in one folder, so relative paths like `../ftms-treadmill` work:

| Repository | What | Notes |
| --- | --- | --- |
| `walkflow` (this one) | The app (PWA and Electron) and the product page (`site/`) | |
| `ftms-treadmill` | The library that drives the belt (FTMS, BLE, safety, start and stop) | The app pins an exact npm version. A library change reaches the app only through a library release and a version bump here; to try it before that, `npm run build` there and `npm link ../ftms-treadmill` here. |
| `route-store` | Routes for the in-app store, and the tooling to make them | |
| `meta` | Internal planning, private to the organisation's members: specs across repositories, decisions, the setup | Read the decisions before proposing bigger work. Never copy internal notes from there into this public repository without the maintainer agreeing. |
| `walkflow-app.github.io` | The deployed site | **Build output only.** `.github/workflows/pages.yml` replaces it on every deploy. Never edit it; change `site/` (or the app) here. |

## Roadmap

[ROADMAP.md](ROADMAP.md) is the public plan of this repository (*Now*, *Next*, *Later, maybe*, *Done recently*). Only the
maintainer moves something into *Now*. When a pull request finishes a roadmap item, move it to *Done recently* in the same
pull request; when it drops one, remove it.

## Rules

- **English in the repository**: docs, code comments, test names, commit messages, workflow step names. Exceptions: the
  locale files, the de/fr/uk legal pages, `site/de/` and `site/es/` (the product page in German and Spanish), `legacy/`.
- **Safety test first.** Anything that changes the speed limit, the ramp, stopping or the warnings (`src/core/safety/`, and
  everything that ends in a call that drives the belt) gets its failing test before the code, and must not weaken a limit,
  a delay or a warning. Most of that logic lives in `ftms-treadmill`; change it there.
- **You cannot test Bluetooth.** Cover what can be covered with a test against the simulated treadmill. Only what a treadmill
  alone can show goes to the maintainer: name it in the pull request, set `needs-hardware` and, if it is an open fact about the
  treadmill, add it to [HARDWARE-TESTS.md](HARDWARE-TESTS.md). Not yet confirmed on a treadmill, so never treat as known: incline, heart rate, program transitions.
- **Every UI text in all five locales** (`src/i18n/locales/`: en, de, fr, uk, es). Say in the pull request that fr, uk and es are
  not proofread by a native speaker.
- **Docs in the same pull request.** With every change, check README.md, HARDWARE-TESTS.md, CONTRIBUTING.md and `docs/*.md`
  for text it makes wrong, and fix it there.
- **Never invent** legal texts, addresses, names or donation links. The maintainer fills those in.
- **Layers** are enforced by `tests/architecture.test.ts`. `src/net/` and `src/core/share/` (sharing with other devices) must
  never reach the treadmill. Every peer is hostile: validate, limit, and let the person confirm before anything is saved.

## Commands

```bash
npm ci
npm run typecheck && npm run lint && npm test   # what CI runs; all three must pass before a pull request
npm run dev                                     # Demo (no treadmill) in the connection menu runs a simulator speaking real FTMS bytes
```

## Commits and pull requests

- One branch and one pull request per change, from `main`. Avoid stacked pull requests: squash merging and deleting the base
  branch closes the one on top.
- **Push with the branch name**, never `HEAD`: `git push -u origin <branch>` (`-q` and `--force-with-lease` are fine). The
  hook asks for `HEAD`, because it cannot see which branch that is.
- The pull request title becomes the squash commit and must be a Conventional Commit; release-please makes the version and
  the changelog from it (table in README → *Versions and releases*). `safety` for limit, ramp, stop or warnings. Changes only
  to `site/` or the Pages workflow are `docs(site)` or `chore(site)`, never `feat(site)` (that would open a release).
- `main` takes changes only through pull requests with CI (`test` and `safety-gate`) green.

## How work is done here

**The whole picture** (the same text is in the `CLAUDE.md` of every repository of walkflow-app; if a rule does not fit it, say so):

- **Goal:** everyone with a treadmill at home can walk every day: free, fun, simple. We collect no data about individual users;
  anonymous statistics to improve the app are fine. Safety is a matter of course, never a reason to stall other work.
- **Flow:** a bug or small fix is an issue; on GitHub an agent builds it (label `agent-ready`), then review, fix and the pipeline's
  merge. A feature has **one** Feature issue, where the maintainer's comment `approved` is the go for all of it; spec, code and
  review are local, without sub-issues: one pull request per repository, reviewed locally, merged by the session after green
  checks (protected files wait for the maintainer's "merge #N"), then one release.
- **Roles:** the maintainer decides direction and does what only a person can. The **PM** (the planning agent the maintainer works
  with) owns every open item, plans and builds features in a session, looks at `stuck` first and prepares releases. A Builder on
  GitHub builds one issue and decides a small gap itself. Reviewers answer `OK`, `OK with remarks`, `changes needed` or
  `blocking` (a real defect only).
- **Belt code** (`SAFETY` in `scripts/paths.mjs`): test first, never weaken a limit, a delay or a stop, reviewed by the safety
  reviewer. Everything else is ordinary work, also when it lies nearby.
- **The treadmill:** only for what only a treadmill can show. A change in what the library sends to the belt or how it reads
  the belt's reports gets the short check (walkflow's `HARDWARE-TESTS.md`) by the maintainer once before it is published; a
  change to the app alone needs no session. `needs-hardware` is set on purpose, with the reason. The answer is `/hardware-ok`.
- **Stop list** (only these wait for the maintainer): approving a feature; scope, non-goals, what a person sees; a new runtime
  dependency; data that leaves the device or a new third party; money or an account; the treadmill and `/hardware-ok`; facts only
  the maintainer has; secrets, settings, rulesets; publishing; the rules themselves (`CLAUDE.md`, `.claude/`, workflows, gates).
- **Between the steps** of approved or requested work an agent does not ask: it starts the next one and says so (review, issue,
  pull request, merge where nothing waits for the maintainer). After a merge it cleans up unasked: its own branch, its own
  servers, `main` pulled, the board, the roadmap.
- **Handing back:** for a stop-list item the label `needs-maintainer` and a line `Stop: <item>`; anything else is yours to decide,
  or `stuck` (the pipeline's label; the PM looks). A material spec gap: a `Spec gap:` comment with a proposal and `Stop:`.
- **A rule that does not fit:** follow the principles as far as you can, and write the rule with a proposed change under
  **Process notes** in your pull request or last comment. Never loosen a rule in your own run.

- **Bigger features start as a spec** in the private repository `meta` (`../meta/specs/NNNN-name/`, a session started there;
  this repository has no `docs/specs/`); code starts once the maintainer approved the
  Feature issue (a comment `approved`; it carries the spec), or set a spec without a Feature issue to `accepted`. Small fixes
  need none.
- **Before opening a pull request**, run the reviewers that apply and fix what they find (or say in the pull request why not):
  - `safety-reviewer` when the diff touches belt code (`SAFETY` in `scripts/paths.mjs`), trust-boundary code (`TRUST`:
    `src/net/`, `src/core/share/`), Bluetooth, the `ftms-treadmill` version, or anything that ends in a call that drives the belt;
  - `docs-i18n-reviewer` for every change to behaviour, settings, UI texts or the site;
  - `architect` for a spec, a refactor, or a change across layers or repositories.
  Local reviewers run with another model than the one that wrote the change: written with Opus, the reviewer runs with Sonnet, and
  the other way round; when that is unclear, Opus for safety code, Bluetooth, sharing, the library version or big changes,
  else Sonnet.
  On GitHub one review runs, with Sonnet. **Reviewed locally means no review on GitHub:** once the reviewers that apply have run
  and their findings are fixed, the last commit of the branch carries the line `Local-Review: done` in its message (with nothing
  left to commit: `git commit --allow-empty -m "chore: local review done" -m "Local-Review: done"`). Never add it without that
  review; a later commit without it is reviewed on GitHub again. The line is trusted:
  nothing checks that a review ran.
- **Before a session merges a pull request:** `node scripts/agent-pipeline.mjs protected <pr>`. It exits 0 only when nothing in it
  waits for the maintainer (the rules themselves, a removed test, a changed hardware check, the labels `hold` and
  `needs-maintainer`), and then the session merges, belt code of an approved feature or a bug included; for belt code it says to bring the branch up to date first.
- **Treadmill checks**: skill `hardware-check` says whether a change needs the treadmill at all, reads a log the maintainer
  pastes, and prepares the short check (mode C: the build running, the log followed, the steps).
- **Website**: agent `site-editor`.
- **"release"**: skill `release` (the whole chain, publishing included). If the release gate asks for the treadmill, it stops
  before the release pull request is merged, for the short check and one `/hardware-ok`; publishing a release is the maintainer's.
- **Agent pipeline** (`AGENT_PIPELINE` = `on`, CONTRIBUTING.md → *Agents on GitHub*): agents review, fix and merge pull
  requests themselves; the release gate waits for the maintainer's `/hardware-ok` where the treadmill is needed, and the paths
  in `PROTECTED` of `scripts/pipeline-config.mjs` are never merged by an agent (but plain updates of Dependabot). Never change that list, the gates or the
  workflows to let more through without being asked.
- **On GitHub:** `agent-review.yml` runs the reviewers on every new pull request and posts their verdicts (comment
  `@claude review` to run it again); `claude.yml` takes on `@claude …` requests and issues labelled `agent-ready`: bugs and
  small fixes, belt code too (test first, with the safety reviewer); not a Feature issue and not `needs-maintainer`, `stuck`
  or `hold`. Features are built in a session, not on GitHub. The agents only work on branches and pull requests; with the
  pipeline off, the PM or the maintainer merges. Scheduled: `relays.yml` (weekly, an issue when a relay fails twice). New
  issues from outside: `triage.yml` (labels and one comment, never `agent-ready`).

## Never without being asked

Publish to npm, force-push, merge with `--admin`, push to the site repository, change repository settings, rulesets or
secrets, or delete releases, tags or branches other than your own.
