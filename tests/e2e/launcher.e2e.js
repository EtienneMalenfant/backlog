const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { test, expect } = require('@playwright/test');
const { assertTemporary, makeBoard, makeItem, withApp } = require('./launcher');

const boards = () => [makeBoard('a', 'Alpha', [makeItem('1', 'one'), makeItem('2', 'two', true)])];

// Processes started for a run have its folder in their environment.
function processesUsing(folder) {
  return fs.readdirSync('/proc').filter((pid) => /^\d+$/.test(pid)).filter((pid) => {
    try {
      return fs.readFileSync(`/proc/${pid}/environ`, 'utf-8').includes(folder);
    } catch (error) {
      return false; // ended, or not ours
    }
  });
}

let messages = [];

async function failure(promise) {
  try {
    await promise;
  } catch (error) {
    messages.push(error.message);
    return error.message;
  }
  throw new Error('expected a failure');
}

const evidence = (message) => message.match(/\/\S+\.(png|log)$/gm) || [];

// The files kept about the failures caused on purpose.
test.afterEach(() => {
  messages.flatMap(evidence).forEach((file) => fs.unlinkSync(file));
  messages = [];
});

const waitForError = (app) => expect.poll(() => app.errors.length).toBeGreaterThan(0);

test('opens on temporary data through a symlink, and leaves the file untouched', async () => {
  const given = boards();
  await withApp({ boards: given, settings: { itemCreationDate: false } }, async (app) => {
    const userData = await app.electronApp.evaluate((electron) => electron.app.getPath('userData'));
    expect(userData.startsWith(app.folder + path.sep)).toBe(true);
    expect(fs.lstatSync(path.join(userData, 'backlog.json')).isSymbolicLink()).toBe(true);
    await expect(app.page.locator('.item-text')).toHaveText(['one', 'two']);

    const seeded = app.read();
    expect(seeded.boards).toEqual(given);
    expect(seeded.activeBoard).toBe('a');
    expect(seeded.appSettings.itemCreationDate).toBe(false);
    // not written again since it was created, before the launch
    const { birthtimeMs, mtimeMs } = fs.statSync(app.file);
    expect(mtimeMs - birthtimeMs).toBeLessThan(100);
    expect(app.itemTexts('a')).toEqual(['one', 'two']);
    expect(app.errors).toEqual([]);
  });
});

test('runs without a desktop, on its own screen', async () => {
  const { DISPLAY } = process.env;
  delete process.env.DISPLAY;
  try {
    await withApp({ boards: boards() }, async ({ page }) => {
      expect(await page.evaluate(() => document.hasFocus())).toBe(true);
    });
  } finally {
    if (DISPLAY !== undefined) process.env.DISPLAY = DISPLAY;
  }
});

test('shows an outside change when the window regains focus', async () => {
  await withApp({ boards: boards() }, async (app) => {
    app.changeOutside((state) => state.boards[0].items.push(makeItem('9', 'from outside')));
    await expect(app.page.locator('.item-text')).toHaveText(['one', 'two']);
    await app.focusWindow();
    await expect(app.page.locator('.item-text')).toHaveText(['one', 'two', 'from outside']);
  });
});

test('replaces dialogs and links', async () => {
  await withApp({ boards: boards() }, async (app) => {
    const answers = await app.page.evaluate(async () => {
      const { dialog, shell } = window.electronAPI;
      await shell.openExternal('https://example.com/');
      return [await dialog.showSave({}), await dialog.showOpen({})];
    });
    expect(answers).toEqual([{ canceled: true, filePath: undefined }, { canceled: true, filePaths: [] }]);
    expect(await app.openedLinks()).toEqual(['https://example.com/']);
  });
});

test('takes screenshots', async () => {
  await withApp({ boards: boards() }, async (app) => {
    const file = await app.screenshot('launcher-test');
    expect(path.isAbsolute(file)).toBe(true);
    expect(fs.readFileSync(file).subarray(1, 4).toString()).toBe('PNG');
  });
});

test('takes screenshots once animations are finished', async () => {
  await withApp({ boards: boards() }, async (app) => {
    await app.page.evaluate(() => {
      const frames = [{ opacity: 0 }, { opacity: 1 }];
      window.e2eEntrance = document.body.animate(frames, 1000);
      document.body.animate(frames, { duration: 1000, iterations: Infinity });
    });
    await app.screenshot('launcher-test');
    expect(await app.page.evaluate(() => window.e2eEntrance.playState)).toBe('finished');
  });
});

test('fails when the page has an uncaught error', async () => {
  expect(await failure(withApp({ boards: boards() }, async (app) => {
    await app.page.evaluate(() => { setTimeout(() => { throw new Error('page boom'); }); });
    await waitForError(app);
  }))).toContain('page boom');
});

test('fails when the main process has an uncaught error', async () => {
  expect(await failure(withApp({ boards: boards() }, async (app) => {
    await app.electronApp.evaluate(() => { setTimeout(() => { throw new Error('main boom'); }); });
    await waitForError(app);
  }))).toContain('main boom');
});

// Each is the last thing the script does.
[
  ['a late page error', 'late boom', ({ page }) => page.evaluate(() => {
    setTimeout(() => { throw new Error('late boom'); }, 50);
  })],
  ['an unhandled rejection in the page', 'late boom', ({ page }) => page.evaluate(() => {
    Promise.reject(new Error('late boom'));
  })],
  ['a late main process error', 'late boom', ({ electronApp }) => electronApp.evaluate(() => {
    setTimeout(() => { throw new Error('late boom'); }, 50);
  })],
  ['an error while closing', 'late boom', ({ electronApp }) => electronApp.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()[0].on('close', () => { throw new Error('late boom'); });
  })],
  ['an unexpected exit', 'exit code 1', ({ electronApp }) => electronApp.evaluate(({ app }) => {
    setTimeout(() => app.exit(1));
  })],
  ['a page crash', 'crashed', ({ electronApp }) => electronApp.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()[0].webContents.forcefullyCrashRenderer();
  })]
].forEach(([name, text, action]) => {
  test(`fails after ${name}`, async () => {
    expect(await failure(withApp({ boards: boards() }, action))).toContain(text);
  });
});

test('accepts that the script closes the app', async () => {
  await withApp({ boards: boards() }, ({ page }) => page.evaluate(() => {
    setTimeout(() => window.electronAPI.app.quit());
  }));
});

test('shows the error when the app fails to start', async () => {
  const message = await failure(withApp({ boards: 'not a list' }, () => {}));
  expect(message).toMatch(/not a function|not iterable|undefined/);
});

test('stops at its time limit and keeps what is needed to understand why', async () => {
  const start = Date.now();
  const message = await failure(withApp({ boards: boards(), timeLimit: 6000 }, () => new Promise(() => {})));
  expect(Date.now() - start).toBeLessThan(15000);
  expect(message).toContain('time limit');
  const files = evidence(message);
  expect(files.map((file) => path.extname(file)).sort()).toEqual(['.log', '.png']);
  files.forEach((file) => expect(fs.existsSync(file)).toBe(true));
});

test('removes everything after a success and after a failure', async () => {
  const run = async (end) => {
    let folder;
    const promise = withApp({ boards: boards() }, async (app) => {
      folder = app.folder;
      expect(processesUsing(folder).length).toBeGreaterThan(1);
      return end();
    });
    const result = await promise.catch(() => failure(promise));
    expect(fs.existsSync(folder)).toBe(false);
    await expect.poll(() => processesUsing(folder)).toEqual([]);
    return result;
  };
  expect(await run(() => 'the result')).toBe('the result');
  expect(await run(() => { throw new Error('failed on purpose'); })).toContain('failed on purpose');
});

test('leaves nothing behind when interrupted', async () => {
  const script = `
    const { makeBoard, withApp } = require(${JSON.stringify(require.resolve('./launcher'))});
    withApp({ boards: [makeBoard('a', 'Alpha')] }, (app) => {
      console.log('FOLDER ' + app.folder);
      return new Promise(() => {});
    });
  `;
  const child = spawn(process.execPath, ['-e', script], { stdio: ['ignore', 'pipe', 'inherit'] });
  const exited = new Promise((resolve) => child.on('exit', resolve));
  try {
    const folder = await new Promise((resolve, reject) => {
      let output = '';
      child.stdout.on('data', (data) => {
        output += data;
        const match = output.match(/FOLDER (.+)\n/);
        if (match) resolve(match[1]);
      });
      child.on('exit', () => reject(new Error(`ended early: ${output}`)));
    });
    expect(processesUsing(folder).length).toBeGreaterThan(1);
    const start = Date.now();
    child.kill('SIGINT');
    await exited;
    expect(Date.now() - start).toBeLessThan(10000);
    expect(fs.existsSync(folder)).toBe(false);
    await expect.poll(() => processesUsing(folder)).toEqual([]);
  } finally {
    child.kill('SIGKILL');
  }
});

test('refuses a data folder that is not temporary', () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'backlog-launcher-'));
  try {
    fs.mkdirSync(path.join(folder, 'in'));
    fs.symlinkSync(os.homedir(), path.join(folder, 'link'));
    expect(() => assertTemporary(path.join(folder, 'in'), folder)).not.toThrow();
    expect(() => assertTemporary(path.join(os.homedir(), '.config/Backlog'), folder)).toThrow('temporary');
    expect(() => assertTemporary(path.join(folder, 'link'), folder)).toThrow('temporary');
    expect(() => assertTemporary(folder, folder)).toThrow('temporary');
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
});

test('refuses to start on another system', async () => {
  const platform = Object.getOwnPropertyDescriptor(process, 'platform');
  Object.defineProperty(process, 'platform', { ...platform, value: 'darwin' });
  try {
    expect(await failure(withApp({ boards: boards() }, () => {}))).toContain('Linux');
  } finally {
    Object.defineProperty(process, 'platform', platform);
  }
});

test('opens a new window after the last one was closed, as on macOS', async () => {
  await withApp({ boards: boards() }, async ({ electronApp }) => {
    const opened = electronApp.waitForEvent('window');
    await electronApp.evaluate(({ app, BrowserWindow }) => {
      app.removeAllListeners('window-all-closed');
      app.on('window-all-closed', () => {});
      const [win] = BrowserWindow.getAllWindows();
      win.once('closed', () => setImmediate(() => app.emit('activate')));
      setImmediate(() => win.close());
    });
    const page = await opened;
    await expect(page.locator('.item-text')).toHaveText(['one', 'two']);
  });
});
