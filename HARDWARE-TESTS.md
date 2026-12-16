# Hardware tests

The treadmill is checked only for what only a treadmill can show. Everything else is covered by tests (most of them against
the simulated treadmill) and by using the app.

**When the short check is due:**

- `ftms-treadmill` changed what it sends to the belt or how it reads the belt's reports: once, before the library is
  published;
- the app takes a library version whose changelog has a *Safety* section, or goes back to an older version: once, before the
  app release (the release gate asks for it);
- a pull request has the label `needs-hardware` because it needs a treadmill for a reason it names.

A change to the app alone needs no session. After the check the maintainer comments `/hardware-ok` (on the pull request, or
once on the release pull request for all).

## Short check

A few minutes, no log needed. Always: safety key in (if the treadmill has one), stand on the side rails to start, low speed,
the treadmill's own Stop in reach.

1. **Start.** Set your speed limit to 4 km/h, connect, choose 3 km/h while the belt stands, press **Start**. The belt starts slowly and goes up in steps,
   with no jump.
2. **Stop during the ramp.** Start again and press **Space** while the speed is still going up. The belt stops at once.
3. **Pause, then Start.** Start and walk, press **Pause**, then **Start**. The belt comes back gently to the speed it had.
4. **Limit.** Press the highest preset or push the slider to the end. The belt never goes above your 4 km/h.
5. **Stop at the treadmill.** While walking, press the treadmill's own Stop. The app notices (red banner) and nothing starts
   the belt again.

If something is off, note what the belt did. For a log to read, an agent prepares a session (skill `hardware-check`,
`scripts/hardware-session.mjs`): it starts the right build in a Chrome of its own and follows the log. By hand:
**Settings → General → Developer mode** shows the log.

## Open questions about the treadmill

Facts nobody has seen yet. They block no release; look at one when there is a chance. The first one is worth doing with the
next short check.

- [ ] **Connection lost while the belt runs** (the dangerous assumption). At 2 km/h, on the side rails, switch Bluetooth off
  on the computer. Does the belt keep running or stop, and after how long? The app warns in either case.
- [ ] **Reconnecting.** Disconnect and connect again, also while the belt runs. Is control granted again, and do the live
  values come back?
- [ ] **A Set Speed while the belt coasts** ([ftms-treadmill#25](https://github.com/walkflow-app/ftms-treadmill/issues/25)).
  Does the belt speed up again? The library holds speed commands during the coast-down until this is answered.
- [ ] **Training status.** Does `0f` (Post-Workout) ever come without a stop
  ([ftms-treadmill#39](https://github.com/walkflow-app/ftms-treadmill/issues/39))? Does `0e` (Pre-Workout) come in the middle
  of a run? Does `ff` (control lost) ever come?
- [ ] **Countdown after a start from the app.** With the fix for ftms-treadmill#66: does any `→ 02` still go out between
  `0e` and `0d`?
- [ ] **Pause.** Does `0f` come on a Pause too, or only on a Stop?
- [ ] **Program transitions.** A workout with three short steps: does the belt change at the right time, and does the
  workout end when you stop at the treadmill?
- [ ] **Incline levels.** Which real slope does each level of the sPad 500 have?
- [ ] **Heart rate.** Never checked: no sensor at hand.
- [ ] **A treadmill with a safety key.** Pulling it should report `03`; the sPad 500 has none.

## What we know: Sportstech sPad 500

A walking pad without a safety key (BLE module FITHOME JJ-BT2-DL, HW 2.0, FW 1.023), measured from 2026-11-09 to 2026-12-09.
The simulated treadmill behaves like this as `SPAD500` in `ftms-treadmill/sim`; add a new finding here and there.

| What | Measured |
| --- | --- |
| Start | Countdown of about 3 s (`0e`, then `0d`). |
| Start speed | It remembers the last `Set Speed` and runs up to it by itself, so the lowest speed is sent before `Start`. |
| Stop, from the app or its button | `0f` (Post-Workout) within about a second; Machine Status `02 01` only 4 to 11 s later, the higher the speed the later. |
| Countdown and speed | On 2026-11-22 a speed sent during the countdown was ignored and the belt stayed at 1.0 km/h; on 2026-11-25 speeds went out during `0e` after every start from the app and the belt reached the target anyway. Suspected, not seen in a log: a reading of the start speed arrives before `0e`. The library is fixed since ([ftms-treadmill#66](https://github.com/walkflow-app/ftms-treadmill/issues/66)). |
| Speed changed on the treadmill | Seen only in the live values; no `05` status comes. |
| Incline | Levels 0 to 5, sent as percent; ignored while the belt stands; follows after about 5 s. |
| Pause | Can be pressed again and again ([ftms-treadmill#85](https://github.com/walkflow-app/ftms-treadmill/issues/85)). |
| Distance | Keeps counting through Pause; about 0.01 km off the app after 100 m (rounding). |

## Bytes

| Bytes | Meaning |
| --- | --- |
| `00` | Request Control (answer `← Request Control: OK`) |
| `02 <lo> <hi>` | Set Speed, little endian, 0.01 km/h: `02 64 00` = 1.0, `02 fa 00` = 2.5, `02 f4 01` = 5.0 |
| `03 <lo> <hi>` | Set Inclination, little endian, signed, 0.1 % |
| `07` | Start or resume |
| `08 01` / `08 02` | Stop / Pause (go out ahead of everything queued, up to 3 tries) |
