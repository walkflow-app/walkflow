# Roadmap

What is being done on the Walkflow app and its site, what comes next, and what may come later. The maintainer decides what
moves into *Now*. Each line links to where the work is. The treadmill library and the route store have their own roadmaps:
[ftms-treadmill](https://github.com/walkflow-app/ftms-treadmill/blob/main/ROADMAP.md),
[route-store](https://github.com/walkflow-app/route-store/blob/main/ROADMAP.md). Last updated: 2026-12-18.

State: [0.10.0](https://github.com/walkflow-app/walkflow/releases/tag/v0.10.0) (2026-12-18), with ftms-treadmill 0.5.0; its belt
behaviour was checked on a Sportstech sPad 500 (2026-12-16).

## Now

- **Open questions about the treadmill** ([HARDWARE-TESTS.md](HARDWARE-TESTS.md)). Needs a real treadmill. `needs-hardware`

## Next

## Later, maybe

- **Community (sharing between devices) for a release.** Built but switched off ([docs/P2P.md](docs/P2P.md)); not planned for now.
- **Share and receive with a code** (sending to one person), the other half of the screens in [docs/P2P.md](docs/P2P.md).
- **Incline:** a percent per level, configurable (the real slope of a level is unknown).
- **macOS app signed and notarized** (prepared in `electron-builder.config.cjs`, needs an Apple Developer ID).
- **Community extras** ([docs/P2P.md → Later](docs/P2P.md#later-maybe),
  [→ Who can connect](docs/P2P.md#who-can-connect-and-what-protects-what)): a signed catalogue that marks items as verified,
  signatures of authors, devices on the same network without a relay (mDNS), running together with live figures (never control
  of someone else's belt).
- **Pictures at waypoints** of store routes ([docs/ROUTE-STORE.md → Later](docs/ROUTE-STORE.md#later-maybe)), together with the
  route store.

## Done recently

- 2026-12-18: 0.10.0: Spanish as a fifth language ([#213](https://github.com/walkflow-app/walkflow/issues/213), [#214](https://github.com/walkflow-app/walkflow/pull/214)), with Spanish texts for all store routes ([route-store#59](https://github.com/walkflow-app/route-store/pull/59)).
- 2026-12-18: the product page in Spanish ([#216](https://github.com/walkflow-app/walkflow/pull/216)), with its own screenshots and preview image; live since the same day. The legal links on it lead to the English pages, as in the app, and the privacy pages name Spanish among the counted languages ([#217](https://github.com/walkflow-app/walkflow/pull/217)).
- 2026-12-16: 0.9.1 (0.9.0 was never published: its Windows build stopped on a test that fails only on Windows,
  [#209](https://github.com/walkflow-app/walkflow/issues/209)), with ftms-treadmill 0.5.0: no ramp step during the start countdown.
- 2026-12-16: one training view for every screen size ([#195](https://github.com/walkflow-app/walkflow/issues/195)): phones and tablets
  show the same figures, drawings and behaviour as large windows, with a bar at the bottom for speed and Start, Pause, Stop;
  two columns on large monitors; heart rate as a setting.
- 2026-12-16: a lost connection and reconnecting, tried on the sPad 500: the belt keeps running when the connection is lost; reconnecting works, also while the belt runs ([HARDWARE-TESTS.md](HARDWARE-TESTS.md)).
- 2026-12-15: free training and the workout on the new training screen ([#188](https://github.com/walkflow-app/walkflow/issues/188)): free training shows the speed in a ring with tiles and the walk drawn; a workout shows what is left of the step in a ring, the next step above it, and the steps as blocks that fill as you walk; the card that was read out every second is gone.
- 2026-12-09: a new training screen ([#163](https://github.com/walkflow-app/walkflow/issues/163)): the route, workout or free training fills the window with the controls in one module at the right edge, Start continues after Pause and asks after Stop, the map loads only for a chosen route (setting *Load the map*).
- 2026-11-26: 0.8.1 (0.8.0 was never published: its Windows build stopped on a test that fails only on Windows), with the belt bugs ([#111](https://github.com/walkflow-app/walkflow/issues/111)): 15 defects of the ramp, Start, Stop, dialogs and routes and backups from outside, fixed in the app, in ftms-treadmill 0.4.0 and in the route store; two sessions on a sPad 500, what was measured in [HARDWARE-TESTS.md](HARDWARE-TESTS.md). Open from them: [ftms-treadmill#66](https://github.com/walkflow-app/ftms-treadmill/issues/66), [#62](https://github.com/walkflow-app/ftms-treadmill/issues/62), [#130](https://github.com/walkflow-app/walkflow/issues/130).
- 2026-11-26: anonymous usage counts ([#74](https://github.com/walkflow-app/walkflow/issues/74)): the official build counts to its own GoatCounter site, with two switches in the settings (*Improve*, *Errors*), no cookies and no ID; on with the release 0.8.1.
- 2026-11-16: 0.7.2, exported files are named after the local time
  ([#61](https://github.com/walkflow-app/walkflow/pull/61), [#62](https://github.com/walkflow-app/walkflow/pull/62)).
- 2026-11-14: docs out of date fixed ([#41](https://github.com/walkflow-app/walkflow/issues/41)): `src/net/` and the
  Community view are built, texts in four languages.
- 2026-11-13: 0.7.1 (`ended` comes once per run of the belt, ftms-treadmill 0.2.0); route tooling moved into the route store;
  the treadmill library in its own repository.
- 2026-11-12: 0.6.0 and 0.7.0: treadmill control moved into ftms-treadmill; incline as levels, set only while the belt runs.
