import './style.css';
import './ui/live/training-layout.css';
import { bluetoothSupportHint } from './ui/browser';
import { desktop, setupDesktop } from './ui/desktop';
import type { TcxSport } from './core/history/export';
import { setupExportControls } from './ui/history/export-controls';
import { setupHistory } from './ui/history/history';
import { lang, onLanguageChange, retranslate, t } from './i18n/i18n';
import { appStartName, langName } from './core/usage/events';
import { count, countUnexpected } from './ui/usage';
import { APP_VERSION, BUILD_TARGET } from './platform/config';
import { bindText, clearText, initLanguage } from './ui/i18n-dom';
import { setupMenu, setupPrefs } from './ui/settings/menus';
import { setupInterval } from './ui/workouts/interval-ui';
import { ProgramRunner } from './core/training/program';
import { createResumeState } from './core/training/resume';
import { dialogStopShown } from './core/safety/dialog-stop';
import { settingsLocked } from './core/safety/settings-lock';
import { setupPwa } from './ui/pwa';
import { setupInstall } from './ui/install';
import { COMMUNITY_ENABLED, STORE_BASE } from './platform/features';
import { setupBackground } from './ui/background';
import { setupCommunity } from './ui/community/community';
import { disclaimerAccepted, ensureDisclaimer } from './ui/disclaimer';
import { setupConnection } from './ui/live/connection';
import { createBelt, globalStop } from './ui/live/belt';
import { makeConfirmResume, makeConfirmStart } from './ui/live/confirm-start';
import { revealAlarm, stopFailedHandler } from './ui/live/messages';
import { setupControlModule } from './ui/live/control-module';
import { setupControls } from './ui/live/controls';
import { setupInclineCard } from './ui/live/incline-card';
import { setupConsole } from './ui/live/console';
import { setupDevDrawer } from './ui/live/dev-drawer';
import { newFigures, setupLiveData } from './ui/live/live-data';
import { setupReadout } from './ui/live/readout';
import { loadChosen, setupStage } from './ui/live/stage';
import { setupSpeedControls } from './ui/live/speed-controls';
import { renderInfo } from './ui/settings/info';
import { setupSettings } from './ui/settings/settings-ui';
import { setDialogStop } from './ui/components/dialog-stop';
import { setupTreadmillSettings } from './ui/settings/treadmill';
import { initTheme, onThemeChange } from './ui/theme';
import { BeltBanner } from './ui/live/belt-banner';
import { createTreadmill, MOVING_KMH } from 'ftms-treadmill';
import { $, $button, log } from './ui/ui';
import { store } from './ui/store';
import { packageKind } from './core/share/package-kind';
import { onUnitsChange, parseUnits, setUnits, UNITS_STORAGE_KEY } from './i18n/units';
import { setupRoutes } from './ui/routes/route-ui';
import { setupRouteStore } from './ui/routes/route-store';
import { setupViews } from './ui/views';
import { setupWorkouts } from './ui/workouts/workout-ui';

initTheme();
initLanguage();
// Units before anything is drawn
setUnits(parseUnits(store.get(UNITS_STORAGE_KEY)));

const now = () => performance.now();

// ---------- State ----------
/**
 * The treadmill: the connection, what is known about the belt, and everything that drives it (limit, ramp, start and stop,
 * standstill). The training view only asks it and draws what it says (ftms-treadmill, docs/ARCHITECTURE.md).
 */
const tm = createTreadmill();
/** The latest figures and the samples since the page was opened */
const figures = newFigures();
/** The banner over the live figures: ready to start, stopping, not connected. Display only. */
const banner = new BeltBanner();
/** The stage can only be drawn once everything it reads has been set up */
let booted = false;

// Saved runs. The recorder never throws and saves asynchronously, so it cannot hold up the control path.
const history = setupHistory({
  log,
  tcxSport: () => $<HTMLSelectElement>('tcxSport').value as TcxSport,
  onRestored: () => { void workouts.reload(); void routes.reload(); },
});
const recorder = history.recorder;
const interval = setupInterval({ presets: () => speed.presets() });
// The lock closed the dialog: the limit and step fields show what is in force again, not a value typed into them
const settings = setupSettings(() => speed.relabel());
const devDrawer = setupDevDrawer();
settings.onDevMode(on => { desktop?.setDevMode(on); devDrawer.setDev(on); });
// The speed controls and the stored limits; the treadmill caps and ramps every speed
const speed = setupSpeedControls({
  tm,
  limitsChanged: () => workouts.refreshLimit(),
  limitSet: () => { readout.redrawChart(); treadmill.render(); },
});
// Settings → treadmill: the speeds of the slow/mid/run buttons
const treadmill = setupTreadmillSettings({ limit: speed.limit, presets: speed.presets, locked: () => settingsLocked(tm.state), save: p => speed.setPresets(p) });
const effectiveMax = () => tm.state.effectiveMax;

/** What the training view is about; the workouts and routes views ask for it while they are set up */
const chosen = loadChosen();
const workouts = setupWorkouts({
  maxSpeed: effectiveMax,
  useRoute: id => { routes.use(id); stage.setActive('route'); },
  useWorkout: () => stage.setActive('workout'),
  wanted: () => chosen.get() === 'workout',
  released: () => { if (!runner.active) stage.setActive(null); },
  busy: () => runner.active,
  changed: () => { if (booted) { stage.render(); community.libraryChanged(); } },
  training: () => stage.trainingState(),
});
const routes = setupRoutes({
  maxSpeed: effectiveMax,
  changed: () => { if (booted) { stage.render(); community.libraryChanged(); routeStore.refresh(); } },
  chosen: () => stage.setActive('route'),
  wanted: () => chosen.get() === 'route',
  released: () => { if (!runner.active) stage.setActive(null); },
  busy: () => runner.active,
});

// The route store: routes from the route-store repository, read from GitHub when the person opens the list (none without a repository)
const routeStore = setupRouteStore({ base: STORE_BASE, library: () => routes.libraryMarks(), take: (file, opts) => routes.takeFromStore(file, opts) });

// Routes and workouts that other devices share. It reads the library from the stores, so it needs nothing but the two views to reload.
// Not in this build unless it says so (platform/features.ts): then nothing of it is shown, set up or connected.
const community = COMMUNITY_ENABLED
  ? setupCommunity({ libraryChanged: () => { void workouts.reload(); void routes.reload(); } })
  : { libraryChanged() { /* no Community in this build */ } };
if (!COMMUNITY_ENABLED) document.querySelectorAll('[data-view="community"], .community-part').forEach(e => e.remove());

// What a run that ended leaves to continue: the belt tells it how the app ended the run (Pause continues, Stop asks)
const resume = createResumeState();
// Start, pause and stop. A reason is what a running program shows as its end; without one it shows what the treadmill says.
const belt = createBelt(tm, reason => runner.abort(reason), kind => resume.press(kind));

/** A Stop or Pause that did not get through although the treadmill is connected: the person has to stop the belt on the treadmill */
const stopFailed = stopFailedHandler({ alarm: $('stopAlarm'), log: () => log(t.alarm.stopTitle), reveal: () => revealAlarm($('stopAlarm')) });
const runner = new ProgramRunner({
  start: belt.start,
  stop: () => belt.stop(),
  setTarget: kmh => { tm.setSpeed(kmh, { source: 'program' }); },
  currentTarget: () => tm.state.target,
  distance: () => figures.cur.dist,
  // Only what the person has to know stays on screen; start, stop and progress are shown by the banner and the workout panel
  status: (text, attention) => { if (text && attention) bindText($('progStatus'), text); else clearText($('progStatus')); stage.render(); },
  log,
});

// The question before a start (quiet mode skips it)
const confirmStart = makeConfirmStart(() => settings.quiet);
// After Stop, instead of that question when something can be continued
const confirmResume = makeConfirmResume(() => settings.quiet);

// What the training view shows and starts: the chosen workout or route
const stage = setupStage({
  chosen, workouts, routes, interval, runner, recorder, tm,
  connected: () => tm.state.connected, actualSpeed: () => (tm.state.connected ? figures.cur.speed ?? null : null), effectiveMax, confirmStart, confirmResume, resume, redrawChart: () => readout.redrawChart(), count,
});

const incline = setupInclineCard({
  setIncline: pct => tm.setIncline(pct),
  uiConnected: () => connection.uiConnected(),
  now,
  levelsChanged: () => readout.renderStats(),
});
// The incline can only be set while the belt moves, and the card follows what the treadmill reports
tm.on('data', d => {
  const kmh = tm.state.lastMeasured;
  incline.beltMoving(kmh !== undefined && kmh >= MOVING_KMH);
  if (d.incl !== undefined) incline.reported(d.incl);
});
tm.on('disconnected', () => incline.beltMoving(false));

// The figures, the banner, the buttons and the chart (display only)
const readout = setupReadout({
  tm, figures, banner, now,
  inclineReported: () => incline.supportReported(),
  inclineWanted: () => incline.wanted(),
  inclineShowsLevels: () => incline.showsLevels(),
  inclineLevel: pct => incline.levelOf(pct),
  presets: speed.presets,
});

// The tab goes to the background, the page is closed: keep the screen on while connected, warn or pause, save the run
const background = setupBackground({
  connected: () => tm.state.connected,
  maybeRunning: () => tm.state.maybeRunning,
  pause: reason => belt.pause(reason),
  tick: () => runner.tick(),
  flush: () => recorder.flush(),
});

// What the treadmill reports while connected
const live = setupLiveData({
  tm, figures, banner, runner, recorder, now, log, stopFailed,
  distance: meters => routes.update(meters),
  renderStats: readout.renderStats,
  redrawChart: readout.redrawChart,
});

// The settings are locked while the belt runs, and closed if open (the dialog itself checks this when it opens)
const renderSettingsLock = () => settings.setLocked(settingsLocked(tm.state));

const connection = setupConnection({
  tm, banner, runner, speed, incline, background, recorder, live, now, count,
  stop: reason => belt.stop(reason),
  renderStats: readout.renderStats,
  renderBanner: readout.renderBanner,
  renderControls: () => { readout.renderControls(); speed.renderPresets(); },
  renderSettingsLock,
  demo: on => devDrawer.setDemo(on),
});

// ---------- Events ----------
// The header menus never cover the controls (Start/Pause/Stop, ±)
const controlModule = setupControlModule();
const connMenu = setupMenu($button('statusBtn'), $('connMenu'), controlModule.avoid);
setupPrefs($('langOptions'), $('themeOptions'), $('paletteOptions'), $('unitsOptions'));
$button('openData').onclick = () => settings.open('data');
setInterval(renderSettingsLock, 500);
// Every dialog shows a Stop while the belt may run (dialog-stop.ts): a modal dialog makes the page's Stop buttons unreachable
const renderRunning = () => { document.documentElement.dataset.running = dialogStopShown(tm.state) ? '1' : '0'; };
setDialogStop(() => void belt.stop());
for (const e of ['phase', 'disconnected', 'machineStatus', 'data', 'stopFailed'] as const) tm.on(e, renderRunning);
setInterval(renderRunning, 250);
renderRunning();
onLanguageChange(() => { settings.relabel(); stage.render(); });
onThemeChange(readout.redrawChart);

$button('connect').onclick = () => { connMenu.close(); void connection.connect('ble'); };
$button('demo').onclick = () => { connMenu.close(); void connection.connect('demo'); };
$button('bbConnect').onclick = () => $button('connect').click();
$button('bbDemo').onclick = () => $button('demo').click();
// Without a connection the status in the header leads to the connect panel in the middle of the stage (large training layout)
$button('statusBtn').addEventListener('click', e => {
  const panel = $('bbPanel');
  if (tm.state.connected || panel.getClientRects().length === 0) return;
  // A card over the panel (an alarm, the update notice) would leave a mouse user with nothing to click: then the menu opens as before
  const r = panel.getBoundingClientRect();
  if (!panel.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))) return;
  e.stopImmediatePropagation();
  ($button('bbConnect').disabled ? $button('bbDemo') : $button('bbConnect')).focus();
}, true);
$button('disconnect').onclick = () => { connMenu.close(); void connection.disconnectClicked(); };
$button('openConn').onclick = () => { connMenu.open(); if ($button('connect').disabled) $button('demo').focus(); else $button('connect').focus(); };
$button('alarmAck').onclick = () => { $('alarm').hidden = true; connection.alarmAcknowledged(); };
$button('stopAlarmAck').onclick = () => { $('stopAlarm').hidden = true; };
$button('hiddenAck').onclick = () => { $('hiddenBanner').hidden = true; };
$button('simLoss').onclick = () => connection.simulator()?.simulateConnectionLoss();
$button('simKey').onclick = () => connection.simulator()?.pullSafetyKey();
// The same two buttons in the developer drawer (large layout)
$button('devSimLoss').onclick = () => $button('simLoss').click();
$button('devSimKey').onclick = () => $button('simKey').click();

setupControls({ connected: () => tm.state.connected, runner, stage, belt, speed, confirmStart, count });

setupExportControls(figures.samples, readout.redrawChart);

setupConsole({ tm, confirmStart });

onUnitsChange(u => {
  store.set(UNITS_STORAGE_KEY, u);
  retranslate();
});

onLanguageChange(() => {
  speed.relabel();
  treadmill.render();
  renderInfo();
  incline.relabel();
  readout.renderStats();
  readout.redrawChart();
  background.relabel();
});

// ---------- Init ----------
connection.setStatus(() => t.connection.notConnected);
booted = true;
stage.render();
setupViews(v => {
  connection.setView(v);
  history.setVisible(v === 'history');
  workouts.setVisible(v === 'workouts');
  routes.setVisible(v === 'routes');
  // The plan or the runs may have changed in another view
  // The chart is not drawn while it is hidden, so it is drawn now, before the first frame of the view
  if (v === 'training') { void routes.refreshGoal(); void workouts.reload(); readout.redrawChart(); }
});
speed.load();
treadmill.render();
renderInfo();
incline.render();
readout.renderStats();
speed.applyLimits();
readout.redrawChart();
setInterval(() => { readout.redrawChart(); recorder.tick(Date.now()); }, 1000);
setInterval(() => { readout.renderBanner(); readout.renderControls(); }, 100);
new ResizeObserver(readout.redrawChart).observe($('chart'));

const env = { ua: navigator.userAgent, hasApi: !!navigator.bluetooth, secure: isSecureContext, touchPoints: navigator.maxTouchPoints };
if (bluetoothSupportHint(env)) {
  bindText($('unsupportedTitle'), () => bluetoothSupportHint(env)?.title ?? '');
  bindText($('unsupportedText'), () => bluetoothSupportHint(env)?.text ?? '');
  $('unsupported').hidden = false;
  connection.setStatus(() => t.connection.noWebBluetooth);
} else if (!desktop) {
  // Not in the desktop app: there, this would already trigger the macOS Bluetooth prompt at launch
  void connection.availability().then(a => {
    if (!a.ok && a.reason === 'no-adapter') connection.setStatus(() => t.connection.adapterOff);
  });
}
connection.setUi(false);
setupPwa(() => tm.state.connected);
// Settings → Info: install the web app as an app of its own (web build only)
setupInstall();
setupDesktop({
  onGlobalStop: () => globalStop({ connected: () => tm.state.connected, belt, log: () => log(t.stop.globalShortcutLog), reason: () => t.stop.globalShortcut }),
  // A file opened from outside goes to the view that fits what is in it; anything else gets the routes' message
  onOpenPackage: f => void (f.text !== undefined && packageKind(f.text) === 'workout' ? workouts.openPackage(f) : routes.openPackage(f)),
  log,
});

if (!disclaimerAccepted()) void ensureDisclaimer();

// Anonymous usage counts (docs/USAGE.md): the app start and the language here, run starts in ui/live/. Nothing is sent before the first-start popup is accepted.
// Without a desktop bridge in the desktop build the platform is unknown and nothing is built. After the popup, so nothing here
// can come before it.
count(appStartName(BUILD_TARGET === 'web' ? undefined : (desktop?.platform ?? ''), APP_VERSION));
count(langName(lang));
// Level 3: an exception nobody caught, as error.unexpected and nothing of its text
countUnexpected(window);
