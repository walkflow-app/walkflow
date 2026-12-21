---
name: release
description: Release the Walkflow app end to end - merge the release-please pull request, watch the build, publish the draft, deploy the site and check it live. Use when the maintainer says "release" (or "release the app", "ship it") in the walkflow repository.
---

# Release the Walkflow app

The maintainer saying "release" is the go-ahead for the whole chain, publishing included. Do every step yourself and watch
each one to the end; do not ask per step. Stop and ask only where this file says so.

## 1. The release pull request

```bash
gh pr list --search "chore: release in:title" --state open
gh pr view <n>   # the changelog it adds to CHANGELOG.md
```

Check that the changelog lists what was merged since the last release (`git log v<last>..origin/main --oneline`). It is made
with the workflow token, which starts no CI, and `main` needs `test` and `safety-gate`: with the agent pipeline on, an empty
commit of *walkflow-writer* starts them (`agent-pipeline.yml`, within 15 minutes); otherwise close and reopen it.

The job `windows` runs only here: wait until it is green too (it is not a required check, so GitHub would let you merge). Red:
stop, the fix goes in first.

Then the release gate, which says whether this release needs the treadmill:

```bash
git fetch --tags && node scripts/release-gate.mjs origin/main <n>
```

**Stop and ask before step 2** if it fails: name the pull requests the gate names and why each needs the treadmill, ask for
the short check in HARDWARE-TESTS.md (plus what those pull requests name; the `hardware-check` skill prepares it), and wait.
The maintainer confirms with a comment that is only `/hardware-ok` on each of them, or once on the release pull request for
all (after the merges); run the gate again before merging.
`release.yml` runs the same gate and builds nothing without it.

Also list the pull requests an agent merged since the last release, so the maintainer sees what went in without them:
`gh pr list --state merged --search "merged:>=<date of the last release>" --json number,title,mergedBy --jq '.[] | select(.mergedBy.login == "walkflow-writer") | "#\(.number) \(.title)"'`.

## 2. Merge and watch the build

```bash
gh pr merge <n> --squash --delete-branch
gh run list -w release-please.yml -L 1          # then
gh run watch <id> --exit-status
```

The run is release-please → desktop (hardware, plan, build on windows and ubuntu) → release. On a failure: `gh run view <id> --log-failed`,
report it, stop. If the failure is "A branch or tag with the name 'v<version>' could not be found", the tag ruleset kept
release-please from creating the tag (its log says "already exists, skipping"): the maintainer pushes it on the release
commit (`git tag v<version> <sha of "chore: release <version>"> && git push origin v<version>`), which runs `release.yml`.

## 3. Check the draft

```bash
gh release view v<version> --json isDraft,assets --jq '.isDraft, [.assets[].name]'
```

It must be a draft with: the Windows `.exe` and its `.blockmap`, the `.AppImage`, `latest.yml`, `latest-linux.yml`,
`SHA256SUMS.txt`. (macOS only if the repository variable `MAC_BUILD` is set; see README → *Versions and releases*.)

## 4. Publish

```bash
gh release edit v<version> --draft=false --latest
```

## 5. The site

Publishing starts the *Pages* workflow (`release: published`). Watch it:

```bash
gh run list -w pages.yml -L 1
gh run watch <id> --exit-status
```

If no run started within a minute, start one: `gh workflow run pages.yml --ref main`. It fails on purpose while
`public/legal` contains `TODO`.

## 6. Check it live

```bash
curl -s https://walkflow-app.github.io/ | grep -o 'Walkflow-[0-9.]*-[^"]*' | sort -u
```

The download links must name the new version (GitHub Pages can take a minute).

## 7. The roadmap

In `ROADMAP.md`: *State* names the new version, its date and the `ftms-treadmill` version; what the release finished moves from
*Now* or *Next* to *Done recently*; *Last updated*. One pull request, `docs: roadmap after <version>`, merged after green checks.
From a session in `meta` also the board and the other roadmaps the release finished something in (skill `roadmap`).

Then report in a few lines: version, what is
in it, the release and site links, anything that needed a second try.
