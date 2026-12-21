// Starts the built desktop app once and looks whether it comes up: npm run test:desktop, and in CI (an Electron update is merged
// by the pipeline, so somebody has to start it). It uses a data folder of its own and has no network: it touches no settings,
// and nothing is downloaded or counted. It looks from outside, through the DevTools protocol; nothing in the app knows about it.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const START_MS = 45_000;
const QUIT_MS = 10_000;
/** After the page is up: what fails a little later (the first update check) still counts */
const SETTLE_MS = 1000;
/** Nothing below may wait longer than this, also when the app hangs and answers nothing */
const LIMIT_MS = START_MS + SETTLE_MS + QUIT_MS + 4000;
const PAGE = 'app://walkflow/index.html';

/** What the page must say. The safety notice of the first start opens at the end of src/main.ts: when it is there, all of it ran */
const LOOK = `({
  bridge: window.walkflowDesktop?.platform,
  node: typeof require !== 'undefined' || typeof process !== 'undefined',
  notice: !!document.querySelector('dialog[open] input[type=checkbox]'),
  agent: navigator.userAgent,
})`;

/** Asked in the main process: the page of a window that was never shown says it is visible too */
const SHOWN = `require('electron').BrowserWindow.getAllWindows().some(w => w.isVisible())`;

/** What Electron and Node print when something in the main process fails */
const MAIN_FAILED = /App threw an error during load|Uncaught Exception|UnhandledPromiseRejection|A JavaScript error occurred/;

const sleep = ms => new Promise(done => { setTimeout(done, ms); });

/** One DevTools connection: send() answers with the result, events go to onEvent */
async function connect(url, onEvent = () => {}) {
  const ws = new WebSocket(url);
  const waiting = new Map();
  ws.addEventListener('message', m => {
    const { id, result, error, method, params } = JSON.parse(m.data);
    if (id === undefined) { onEvent(method, params); return; }
    const w = waiting.get(id);
    waiting.delete(id);
    if (error) w?.reject(new Error(error.message)); else w?.resolve(result);
  });
  ws.addEventListener('close', () => { for (const w of waiting.values()) w.reject(new Error('the connection to the app was closed')); });
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', () => reject(new Error('no connection to the app')), { once: true });
  });
  let last = 0;
  return {
    close: () => ws.close(),
    send: (method, params = {}) => new Promise((resolve, reject) => {
      waiting.set(++last, { resolve, reject });
      ws.send(JSON.stringify({ id: last, method, params }));
    }),
  };
}

const data = mkdtempSync(join(tmpdir(), 'walkflow-start-'));
const { WALKFLOW_DEV_URL: _dev, ELECTRON_RUN_AS_NODE: _node, ...env } = process.env;
const app = spawn(createRequire(import.meta.url)('electron'), [
  '.', `--user-data-dir=${data}`, '--remote-debugging-port=0', '--inspect=0', '--host-resolver-rules=MAP * ~NOTFOUND',
], { env, stdio: ['ignore', 'pipe', 'pipe'] });

let output = '';
for (const s of [app.stdout, app.stderr]) s.setEncoding('utf8').on('data', d => { output += d; });
const ended = new Promise(resolve => {
  app.on('error', e => resolve(e.message));
  app.on('exit', (code, signal) => resolve(signal ?? code));
});

async function look() {
  const until = Date.now() + START_MS;
  const waitFor = async (what, get) => {
    for (;;) {
      if (MAIN_FAILED.test(output)) throw new Error('the main process failed');
      const v = await get();
      if (v) return v;
      if (Date.now() > until) throw new Error(`${what} did not come within ${START_MS / 1000} s`);
      await sleep(200);
    }
  };
  const browserUrl = await waitFor('the app', () => /DevTools listening on (ws:\/\/\S+)/.exec(output)?.[1]);
  const list = `http://${new URL(browserUrl).host}/json/list`;
  const target = await waitFor(PAGE, async () => (await (await fetch(list)).json()).find(p => p.type === 'page' && p.url === PAGE));
  const errors = [];
  // Node's inspector of the main process. Closed again before the app quits: it would wait for that
  const main = await connect(await waitFor('the main process', () => /Debugger listening on (ws:\/\/\S+)/.exec(output)?.[1]));
  const page = await connect(target.webSocketDebuggerUrl, (method, p) => {
    if (method === 'Runtime.exceptionThrown') errors.push(p.exceptionDetails.exception?.description ?? p.exceptionDetails.text);
  });
  // Exceptions from before this are sent now
  await page.send('Runtime.enable');
  await waitFor('the window', async () => {
    const { result, exceptionDetails } = await main.send('Runtime.evaluate', { expression: SHOWN, includeCommandLineAPI: true, returnByValue: true });
    if (exceptionDetails) throw new Error(`the main process cannot be asked: ${exceptionDetails.exception?.description ?? exceptionDetails.text}`);
    return result.value;
  });
  main.close();
  let seen;
  try {
    await waitFor('the page with the safety notice', async () => {
      seen = (await page.send('Runtime.evaluate', { expression: LOOK, returnByValue: true })).result.value;
      return errors.length > 0 || seen?.notice;
    });
  } catch (e) {
    throw new Error(`${e.message}; the page says ${JSON.stringify(seen)}`, { cause: e });
  }
  await sleep(SETTLE_MS);
  if (errors.length) throw new Error(`the page threw: ${errors.join('\n')}`);
  if (seen.bridge !== process.platform) throw new Error(`the bridge of the preload script is missing (${seen.bridge})`);
  if (seen.node) throw new Error('the page can reach Node');

  void (await connect(browserUrl)).send('Browser.close').catch(() => {});
  const code = await Promise.race([ended, sleep(QUIT_MS).then(() => 'still running')]);
  if (code !== 0) throw new Error(`the app did not quit cleanly (${code})`);
  if (MAIN_FAILED.test(output)) throw new Error('the main process failed');
  return /Electron\/\S+/.exec(seen.agent)?.[0];
}

let failed = null;
try {
  const version = await Promise.race([
    look(),
    ended.then(async code => { await sleep(1000); throw new Error(`the app ended by itself (${code})`); }),
    sleep(LIMIT_MS).then(() => { throw new Error(`the app hangs: no answer within ${LIMIT_MS / 1000} s`); }),
  ]);
  console.log(`The desktop app starts, shows its page and quits (${version}, ${process.platform}).`);
} catch (e) {
  failed = e;
} finally {
  if (app.exitCode === null && app.signalCode === null) { app.kill('SIGKILL'); await ended; }
  rmSync(data, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
if (failed) {
  console.error(`The desktop app does not start as it should: ${failed.message}\n--- its output ---\n${output.trim() || '(none)'}`);
  process.exit(1);
}
process.exit(0);
