// Runs the real app on a private virtual screen, with temporary data.

const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { _electron } = require('@playwright/test');
const { APP_DIR, RESULTS_DIR, ensureBuild } = require('./build');

const ROOT = path.resolve(__dirname, '../..');
const MAIN_ERROR = /^E2E_MAIN_ERROR (.*)$/gm;

// Same as in src/io/ipcHandlers.js: the first launch adds missing ones, which writes to the file.
const KEY_BINDINGS = {
  acceptItemChange: { mac: ['meta', 'enter'], win: ['ctrl', 'enter'] },
  addNewBoard: { win: ['ctrl', 'shift', 'n'], mac: ['meta', 'shift', 'n'] },
  cancelItemChange: { mac: ['esc'], win: ['esc'] },
  filterItemsFocus: { mac: ['meta', 'f'], win: ['ctrl', 'f'] },
  newItemFocus: { mac: ['meta', 'n'], win: ['ctrl', 'n'] },
  nextTab: { win: ['ctrl', 'shift', '}'], mac: ['meta', 'shift', ']'] },
  prevTab: { win: ['ctrl', 'shift', '{'], mac: ['meta', 'shift', '['] },
  showEmoji: { readonly: true, mac: ['meta', 'e'], win: ['ctrl', 'e'] },
  showFindItem: { mac: ['meta', 'shift', 'f'], win: ['ctrl', 'shift', 'f'] },
  showKeymap: { win: ['ctrl', 'k'], mac: ['meta', 'k'] }
};

function makeItem(id, text, isDone = false) {
  const now = new Date().toISOString();
  return { id, text, isDone, created: now, updated: now, offline: true };
}

function makeBoard(id, label, items = []) {
  const now = new Date().toISOString();
  return {
    id, label, items, showDone: true, showProgress: false, prependNewItem: false, created: now, updated: now, offline: true
  };
}

function makeState({ boards, activeBoard = boards[0].id, settings }) {
  return {
    activeBoard,
    boards,
    appSettings: {
      itemCreationDate: true,
      keyBindings: KEY_BINDINGS,
      prependNewItems: true,
      showUpdates: true,
      token: '',
      username: '',
      wasImported: false,
      language: 'en',
      ...settings
    },
    syncQueue: []
  };
}

const saveState = (file, state) => fs.writeFileSync(file, JSON.stringify(state, null, 2));

// Compares real paths, so that a link cannot lead to the real data.
function assertTemporary(userData, folder) {
  const real = (file) => (fs.existsSync(file) ? fs.realpathSync(file) : path.resolve(file));
  if (!real(userData).startsWith(real(folder) + path.sep)) {
    throw new Error(`The app is not using temporary data, but ${userData}`);
  }
}

function limit(promise, ms, message) {
  let timer;
  const timeout = new Promise((resolve, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

// ─── Cleanup ───────────────────────────────────────────────────────────────────

const openRuns = new Set();

function killApp({ appProcess }) {
  if (!appProcess) return;
  try {
    // the whole process group
    process.kill(-appProcess.pid, 'SIGKILL');
  } catch (error) {
    // already ended
  }
}

function removeFolder({ folder }) {
  // retries: a process that was just killed may still be writing
  fs.rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
}

function closeAllNow() {
  openRuns.forEach((run) => {
    killApp(run);
    // not SIGKILL, which would leave its lock file in /tmp
    if (run.screen) run.screen.kill('SIGTERM');
    removeFolder(run);
  });
}

const exitOnSignal = () => process.exit(130);
const SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP'];

function trackRun(run) {
  if (openRuns.size === 0) {
    process.on('exit', closeAllNow);
    SIGNALS.forEach((signal) => process.on(signal, exitOnSignal));
  }
  openRuns.add(run);
}

function untrackRun(run) {
  openRuns.delete(run);
  if (openRuns.size === 0) {
    process.off('exit', closeAllNow);
    SIGNALS.forEach((signal) => process.off(signal, exitOnSignal));
  }
}

function hasExited({ appProcess: { exitCode, signalCode } }) {
  return exitCode !== null || signalCode !== null;
}

// Not Playwright's close(), which hides the errors thrown while the app closes.
async function closeApp(run) {
  if (hasExited(run)) return;
  const quit = run.electronApp.evaluate(({ app }) => {
    setTimeout(() => {
      try {
        app.quit();
      } catch (error) {
        // thrown by a listener of the app; uncaught here, it would end the process without a message
        process.emit('uncaughtException', error);
      }
    });
  });
  // it fails if the app is already closing
  quit.catch(() => {});
  await limit(run.appEnded, 5000, 'The app did not close in time.');
}

async function close(run) {
  run.isClosed = true;
  if (run.electronApp) {
    if (run.appProcess) await closeApp(run).catch(() => {});
    killApp(run);
  }
  if (run.screen) {
    run.screen.kill('SIGTERM');
    await limit(run.screenEnded, 2000, 'close').catch(() => run.screen.kill('SIGKILL'));
  }
  removeFolder(run);
  untrackRun(run);
}

// ─── Start ─────────────────────────────────────────────────────────────────────

function startScreen(run, env) {
  // Xvfb picks a free display itself, and stops by itself once the app is gone.
  run.screen = spawn(
    'Xvfb',
    ['-displayfd', '3', '-screen', '0', '1280x1024x24', '-nolisten', 'tcp', '-terminate'],
    { env, stdio: ['ignore', 'ignore', 'ignore', 'pipe'] }
  );
  run.screenEnded = new Promise((resolve) => {
    run.screen.on('exit', resolve);
    run.screen.on('error', resolve);
  });
  const display = new Promise((resolve, reject) => {
    let output = '';
    run.screen.stdio[3].on('data', (data) => {
      output += data;
      if (output.includes('\n')) resolve(`:${output.trim()}`);
    });
    run.screen.on('exit', () => reject(new Error('Xvfb could not start.')));
    run.screen.on('error', (error) => reject(error.code === 'ENOENT'
      ? new Error('Xvfb is not installed. Run: sudo apt install xvfb')
      : error));
  });
  return limit(display, 5000, 'Xvfb did not start in time.');
}

// Moves the errors that appHooks.js logged since the last call to run.errors.
function collectMainErrors(run) {
  if (!fs.existsSync(run.logFile)) return;
  const found = [...fs.readFileSync(run.logFile, 'utf-8').matchAll(MAIN_ERROR)].map((match) => JSON.parse(match[1]));
  run.errors.push(...found.slice(run.mainErrorCount));
  run.mainErrorCount = found.length;
}

async function waitUntilReady(run) {
  const ready = async () => {
    run.page = await run.electronApp.firstWindow({ timeout: 20000 });
    run.page.setDefaultTimeout(5000);
    await run.page.locator('[id^="newItem-"]').waitFor({ timeout: 20000 });
  };
  let timer;
  const failed = new Promise((resolve, reject) => {
    timer = setInterval(() => {
      if (run.errors.length) reject(new Error('The app failed to start.'));
    }, 100);
  });
  await Promise.race([ready(), failed]).finally(() => clearInterval(timer));
}

async function start(run, options) {
  const userData = path.join(run.folder, 'config', 'Backlog');
  fs.mkdirSync(userData, { recursive: true });
  fs.mkdirSync(path.dirname(run.file));
  saveState(run.file, makeState(options));
  fs.symlinkSync(run.file, path.join(userData, 'backlog.json'));

  const env = { ...process.env, XDG_CONFIG_HOME: path.join(run.folder, 'config'), BACKLOG_E2E_LOG: run.logFile };
  ['WAYLAND_DISPLAY', 'ELECTRON_RENDERER_URL', 'ELECTRON_RUN_AS_NODE', 'NODE_ENV'].forEach((name) => delete env[name]);
  env.DISPLAY = await startScreen(run, env);
  // or the app would leave the virtual screen for the real Wayland one
  env.XDG_SESSION_TYPE = 'x11';

  // No executablePath: Playwright would skip its own startup hook.
  run.electronApp = await _electron.launch({
    cwd: ROOT, args: ['-r', require.resolve('./appHooks'), APP_DIR], env, timeout: 20000
  });
  // kept, because Playwright forgets it once the app is closed
  run.appProcess = run.electronApp.process();
  run.appEnded = new Promise((resolve) => run.appProcess.once('exit', resolve));
  if (run.isClosed) {
    killApp(run);
    return;
  }
  const context = run.electronApp.context();
  context.on('weberror', (webError) => run.errors.push(String(webError.error().stack || webError.error())));
  // Vue reports the errors of its components only there.
  context.on('console', (message) => {
    if (message.type() === 'error') run.errors.push(message.text());
  });
  run.logTimer = setInterval(() => collectMainErrors(run), 100);

  assertTemporary(await run.electronApp.evaluate(({ app }) => app.getPath('userData')), run.folder);
  await waitUntilReady(run);
}

// ─── End ───────────────────────────────────────────────────────────────────────

function throwIfErrors(run) {
  collectMainErrors(run);
  if (run.errors.length) throw new Error('The app had errors.');
}

// Lets the script's last action show its errors, then checks that the app closes well.
async function finish(run) {
  const pause = () => new Promise((resolve) => setTimeout(resolve, 200));
  // the script may have replaced the first window
  const page = run.electronApp.windows().pop() || run.page;
  await limit(Promise.all([page.evaluate(pause), run.electronApp.evaluate(pause)]), 5000, 'The app stopped responding.')
    .catch(async (error) => {
      collectMainErrors(run);
      if (run.errors.length) return;
      // the app may be closing: its exit code tells whether that is an error
      await limit(run.appEnded, 2000, 'exit').catch(() => { throw error; });
    });
  throwIfErrors(run);

  await closeApp(run);
  throwIfErrors(run);
  const { exitCode, signalCode } = run.appProcess;
  if (exitCode !== 0) throw new Error(`The app ended with ${signalCode || `exit code ${exitCode}`}.`);
}

// ─── What scripts use ──────────────────────────────────────────────────────────

function makeApp({ page, electronApp, folder, file, errors }) {
  const read = () => JSON.parse(fs.readFileSync(file, 'utf-8'));
  return {
    page,
    electronApp,
    folder,
    file,
    errors,
    read,
    itemTexts: (boardId) => read().boards.find((board) => board.id === boardId).items.map((item) => item.text),
    // Changes the file as another computer would. The app sees it at the next focus or save.
    changeOutside(fn) {
      const state = read();
      fn(state);
      saveState(file, state);
    },
    // What happens when the user returns to the window.
    focusWindow: () => electronApp.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()[0].emit('focus');
    }),
    async screenshot(name) {
      const target = path.join(RESULTS_DIR, `${name}.png`);
      // Items slide in, for example. Some animations never end.
      await page.evaluate(() => Promise.race([
        Promise.allSettled(document.getAnimations().map((animation) => animation.finished)),
        new Promise((resolve) => setTimeout(resolve, 2000))
      ]));
      await page.screenshot({ path: target });
      return target;
    },
    // The path chosen from now on in the save and open dialogs, which are otherwise cancelled.
    answerDialogs: ({ save, open }) => electronApp.evaluate((electron, answers) => {
      global.e2eDialogAnswers = answers;
    }, { save, open }),
    openedLinks: () => electronApp.evaluate(() => global.e2eOpenedLinks)
  };
}

// Saves what helps to understand a failure, and returns the paths.
async function saveEvidence(run) {
  const target = path.join(RESULTS_DIR, `${new Date().toISOString().replace(/:/g, '-')}-${process.pid}`);
  const saved = [];
  fs.mkdirSync(RESULTS_DIR, { recursive: true });
  if (run.page) {
    await run.page.screenshot({ path: `${target}.png`, timeout: 5000 }).then(() => saved.push(`${target}.png`), () => {});
  }
  const log = fs.existsSync(run.logFile) ? fs.readFileSync(run.logFile, 'utf-8') : '';
  fs.writeFileSync(`${target}.log`, `${log}\n--- Errors ---\n${run.errors.join('\n\n')}\n`);
  saved.push(`${target}.log`);
  return saved;
}

// Starts the app with the given data, calls fn with an object to act on it, then removes everything.
async function withApp({ timeLimit = 45000, ...options }, fn) {
  if (process.platform !== 'linux') {
    throw new Error('This only runs on Linux: elsewhere, the app would open the real data.');
  }
  ensureBuild();

  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'backlog-e2e-'));
  const run = {
    folder,
    file: path.join(folder, 'shared', 'backlog.json'),
    logFile: path.join(folder, 'app.log'),
    errors: [],
    mainErrorCount: 0
  };
  trackRun(run);
  try {
    const result = await limit((async () => {
      await start(run, options);
      return fn(makeApp(run));
    })(), timeLimit, `The time limit of ${timeLimit / 1000} seconds has passed.`);
    await finish(run);
    return result;
  } catch (cause) {
    collectMainErrors(run);
    const evidence = await saveEvidence(run);
    const error = cause instanceof Error ? cause : new Error(String(cause));
    const { message } = error;
    error.message = [message, ...run.errors, ...evidence].join('\n');
    error.stack = String(error.stack).replace(message, () => error.message);
    throw error;
  } finally {
    clearInterval(run.logTimer);
    await close(run);
  }
}

module.exports = { assertTemporary, makeBoard, makeItem, withApp };
