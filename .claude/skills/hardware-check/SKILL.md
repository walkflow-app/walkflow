---
name: hardware-check
description: Say whether a change needs the treadmill at all (usually not: cover it with a test), prepare the short check, or read a log the maintainer pasted from a real treadmill and compare it with those checks, or prepare a guided session at the treadmill (the build in a Chrome of its own, the log followed, a list of steps). Use for any change that touches Bluetooth, the belt, the ramp, start, stop, incline or the live view, whenever a treadmill log is pasted, and whenever the maintainer has to check something on the treadmill.
---

# Hardware checks

Agents cannot run a treadmill. The maintainer checks on a Sportstech sPad 500 (a walking pad without a safety key,
FW 1.023). The treadmill is used **only for what only a treadmill can show** (meta decision 0019); the short check and the
open questions are in [HARDWARE-TESTS.md](../../../HARDWARE-TESTS.md). Never mark something as confirmed that no log showed.

## Mode A: does a change need the treadmill?

1. Find what the change can do on the belt: which commands, in which order, which warnings or banners.
2. **Write a test for it** against the simulated treadmill (`ftms-treadmill/sim`, or `src/device/sim.ts` there). That is the
   check. Do not add a treadmill step for what a test or using the app shows.
3. A treadmill is needed only when the change rests on how a real treadmill behaves and nobody has seen it: the library sends
   something new or differently, or reads a report differently. Then say so in the pull request, set `needs-hardware` with
   that reason, and, for an open fact about the treadmill, add one item under *Open questions*. Keep the short check short.

## Mode B: read a log

The maintainer pastes a log (times `HH:MM:SS`, `→` sent, `←` answers, `ℹ` status). Then:

1. For each step of the short check or open question the log covers: what happened? Quote the lines that decide it.
2. A new fact about the treadmill goes into *What we know* (device, date, what the log showed), its open question is removed,
   and the simulated treadmill learns it, with a test.
3. Anything unexpected (other status bytes, missing answers, `failed`, a jump in speed, a write after a stop) is reported to
   the maintainer first, with the hex bytes. If it can hurt someone, say so plainly and propose to hold the release.

## Mode C: a guided session at the treadmill

Only when the release gate or a `needs-hardware` pull request asks for it, or the maintainer does: prepare **one** short
session (the short check, what the pull requests name, at most one or two open questions) and read the log yourself.

1. **Plan the session.** Collect what needs the same build: the release (the live app, `https://walkflow-app.github.io/app/`)
   or one branch or pull request. Say which, and what each item checks.
2. **Start it**, with `scripts/hardware-session.mjs` (from this repository's `main`):
   - a branch or pull request: `node scripts/hardware-session.mjs serve <ref | PR number>`, in the background; it builds in a
     worktree of its own and serves on `http://localhost:4173/`. `npm ci` and the build run that code on the maintainer's
     computer: read the diff first for changed dependencies, scripts or build config (the script refuses forks);
   - `node scripts/hardware-session.mjs chrome <url>`: a Chrome with a profile of its own and the DevTools port, the app in
     English (`?lang=en`) so the log is in English (macOS; elsewhere set `$CHROME` to the browser);
   - `node scripts/hardware-session.mjs watch`, in the background: every line of the Log card, console warnings and errors
     and uncaught exceptions go into a file (it prints where). Start it before handing over, and check the file says
     `attached` (`no tab with the app yet` means Chrome is not open on the app); for a local build it then drops the old
     service worker and loads the page again.
3. **Hand over a numbered list**: one action per step, what they should see, where to stop and tell you. Safe first (belt
   standing, then standing on the side rails, low speed), the treadmill's own stop in reach in every step; never a step
   where only the app could stop the belt. If the test needs nothing from the person but "done", say so.
4. **Read the log** when they report (or at a step where you asked them to): Mode B, from the file. Ask only for what no log
   shows (the treadmill's display, what the belt did, a text on the screen).
5. **Record**: what is new goes into HARDWARE-TESTS.md (Mode B, in a pull request), comment the results on the issue or pull request. The
   advertised device name (`Device: …`) stays out of public comments unless the item needs it. Stop the watcher and the
   server, and quit that Chrome (on macOS it keeps running without a window and holds the debug port; `chrome` refuses a
   port in use); the Chrome profile and the worktree stay for the next session (to remove the worktree:
   `git worktree remove <dir>/build`).

The desktop app is not covered yet.

## FTMS bytes (Control Point and Machine Status)

| Bytes | Meaning |
| --- | --- |
| `00` | Request Control (answer `← Request Control: OK`) |
| `02 <lo> <hi>` | Set Speed, little endian, 0.01 km/h: `02 64 00` = 1.0, `02 fa 00` = 2.5, `02 f4 01` = 5.0, `02 bc 02` = 7.0 |
| `03 <lo> <hi>` | Set Inclination, little endian, signed, 0.1 %: `03 0a 00` = 1.0 %, `03 32 00` = 5.0 % (the sPad 500 shows these as levels) |
| `07` | Start or resume |
| `08 01` / `08 02` | Stop / Pause (go out ahead of everything queued, up to 3 tries) |
| `ℹ Status 02 01` / `02 02` | Machine Status: stopped / paused by the treadmill |
| `ℹ Status 03` | Safety key pulled (never seen on the sPad 500, which has none) |
| `ℹ Status 05 <lo> <hi>` | Target speed changed on the device (never seen on the sPad 500) |
| `ℹ Status ff` | Control lost |

Known on the sPad 500: a stop from its button reports `02 01` after 4 to 8 s; the countdown after Start is about 3 s; it
remembers the last Set Speed (hence `→ 02 64 00` before `→ 07`); incline is ignored while the belt stands.

Reported by the maintainer for the sPad 500, without a log (2026-12-16): the belt keeps running when the connection is lost,
and after reconnecting it can be controlled again, also while it runs.

Still unconfirmed on any treadmill (never write them as known): heart rate, program transitions.
