---
name: write-spec
description: Turn an idea or issue into a spec before anything is built - problem, scope, non-goals, acceptance criteria that become tests, safety and hardware impact, texts, docs. Use when the maintainer asks for a new feature or a bigger change, says "spec", or when a change is too big or unclear to start coding.
---

# Write a spec

A spec is how a feature gets decided before it gets built. Code starts only when the spec is accepted: for a feature, the maintainer's `approved` comment on its Feature issue is that
acceptance; a spec without a Feature issue needs `Status: accepted`, which only the maintainer sets.

## Where

- In the private repository `meta`, not here: `../meta/specs/NNNN-name/` (the next free number of the one sequence of
  `specs/`, `decisions/` and `process/`), made in a session started in `meta`, best with `/speckit-specify`. This repository has
  no `docs/specs/`. What a spec holds, below, applies there.
- A change to the treadmill library goes into the same place, with the app's side in the same spec.
- Bigger design documents that already exist (`docs/P2P.md`, `ftms-treadmill/docs/LIBRARY.md`) stay; a spec links to them
  instead of repeating them.

## How

1. Read what exists: README, `docs/ARCHITECTURE.md`, related docs and specs, the code it touches. Open questions that only the
   maintainer can answer go into the spec under *Open questions*, each with a proposed answer; do not stop to ask them one by one.
2. Start with `/speckit-specify` (or copy [template.md](template.md)) and fill it in. Keep it short: a page is plenty for most features.
3. Every acceptance criterion must be checkable: by a test (name the test file) or, for the belt, by a HARDWARE-TESTS.md item.
4. Open a pull request with only the spec, title `docs(spec): <name>`, status `draft`. The maintainer accepts it (status
   `accepted`) or changes it.
5. When it is built, the implementing pull request sets the status to `done` and links itself.

## Statuses

`draft` → `accepted` → `in progress` → `done`, or `dropped` (keep the file, say why).
