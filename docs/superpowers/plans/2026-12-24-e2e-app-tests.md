# Driving the real app for tests: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let Claude drive the real Electron app from short scripts, without a desktop, and add eight permanent checks on the same base.

**Architecture:** `tests/e2e/build.js` keeps a production build up to date. `tests/e2e/launcher.js` starts a private Xvfb and the app on temporary data, hands the script an object to act on it, and cleans up. Scripts are plain Node files calling `withApp`; the permanent checks call the same function from Playwright Test.

**Tech Stack:** Node 18+, `@playwright/test` 1.58.2, Xvfb, Electron 19, Vue CLI 4.

**Spec:** `docs/superpowers/specs/2026-12-24-e2e-app-tests-design.md`

## Global Constraints

- `@playwright/test` is a dev dependency pinned to exactly `1.58.2`. No other new dependency.
- Never open, write or copy `~/.config/Backlog/`. Refuse to start on anything but Linux.
- Always use a private Xvfb, even when `DISPLAY` is set.
- Do not pass `executablePath` to Playwright's `_electron.launch`: it would skip its startup hook.
- The build stays inside the project (`dist_electron/e2e`), or the app does not find its modules.
- Every wait has a limit. At most three copies of the app run at once.
- No change to `src/`. The files are CommonJS, like `vue.config.js`.
- Commit messages end with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`. Do not push.

## Review Focus

- Playwright Test sets `NODE_ENV=test`, which would make `vue.config.js` build the app with the Electron stub: the build must still be a working production one. (Task 1)
- A source file is edited, added or deleted between two runs: the next run uses the new code. (Task 1)
- Two scripts start together on an outdated build: it is built once and both work. (Task 1)
- The app hangs or fails while starting: the run fails within its limit and shows the app's output. (Task 2)
- A run is interrupted with Ctrl+C: no app, Xvfb or temporary folder is left. (Task 2)

## File Structure

| File | Responsibility |
|---|---|
| `tests/e2e/build.js` (new) | Fingerprint of the sources; build only when it changed. |
| `tests/e2e/launcher.js` (new) | Xvfb, temporary data, app start, helpers, cleanup. |
| `tests/e2e/playwright.config.js` (new) | Runner settings. |
| `tests/e2e/globalSetup.js` (new) | Builds once before the workers start. |
| `tests/e2e/build.e2e.js`, `launcher.e2e.js` (new) | Tests of the two modules. |
| `tests/e2e/items.e2e.js`, `boards.e2e.js` (new) | The eight permanent checks. |
| `package.json`, `package-lock.json` | Dependency and `test:e2e` script. |
| `CLAUDE.md`, `docs/todo/e2e-app-tests.md` | How to use it; what remains. |
| `tests/unit/electron.spec.js` | Deleted. |

---

### Task 1: Up-to-date build and test runner

**Files:**
- Create: `tests/e2e/build.js`, `tests/e2e/globalSetup.js`, `tests/e2e/playwright.config.js`
- Modify: `package.json`, `package-lock.json`
- Test: `tests/e2e/build.e2e.js`

**Interfaces:**
- Produces, from `build.js`:
  - `APP_DIR: string`, absolute path of `dist_electron/e2e/bundled`
  - `RESULTS_DIR: string`, absolute path of `dist_electron/e2e-results`
  - `fingerprint(root: string) → string`, a SHA-256 hex digest
  - `ensureBuild() → void`, synchronous; throws an `Error` whose message contains the build output if the build fails

- [ ] **Step 1: Install the dependency and add the script**

Run: `npm install --save-dev --save-exact @playwright/test@1.58.2`

Add to `package.json` scripts: `"test:e2e": "playwright test --config tests/e2e/playwright.config.js"`.

Check with `git diff --stat` and `git diff package-lock.json | grep '^[-+] *"node_modules'` that only Playwright packages (and their optional `fsevents`) were added. If npm rewrote anything else, stop and report it.

- [ ] **Step 2: Configure the runner**

`playwright.config.js`: `testDir` is its own folder, `testMatch: '*.e2e.js'`, `fullyParallel: true`, `workers: 3`, `retries: 0`, `timeout: 60000`, `expect.timeout: 5000`, `reporter: 'list'`, `outputDir` is `RESULTS_DIR/playwright`, `globalSetup` points to `globalSetup.js`. That file exports a function that calls `ensureBuild()` and then sets `process.env.BACKLOG_E2E_BUILT = '1'`, which the workers inherit.

- [ ] **Step 3: Write the failing tests**

In `build.e2e.js`, on a small fake project made in `os.tmpdir()` with `src/a.js`, `public/index.html` and `package.json`:

```js
test('fingerprint is stable when nothing changed')          // equal on two calls
test('fingerprint changes when a source is edited')         // a.js: '1' → '2'
test('fingerprint changes when a source is added, renamed or deleted')
test('fingerprint ignores files outside the build inputs')  // docs/x.md, tests/x.js
test('the build is a real one, not the unit test stub', () => {
  const main = fs.readFileSync(path.join(APP_DIR, 'background.js'), 'utf-8');
  expect(main).toContain('require("electron")');
});
```

- [ ] **Step 4: Run them to verify they fail**

Run: `npm run test:e2e -- build`
Expected: FAIL, `Cannot find module './build'`.

- [ ] **Step 5: Implement `build.js`**

- `fingerprint` hashes the relative path and content of every file under `src/` and `public/`, in sorted order, plus those that exist among `package.json`, `package-lock.json`, `vue.config.js`, `babel.config.js`, `postcss.config.js`, `.browserslistrc`.
- `ensureBuild` returns at once if `BACKLOG_E2E_BUILT` is `'1'`. Otherwise it runs `flock dist_electron/e2e.lock node tests/e2e/build.js` (creating `dist_electron` first), so simultaneous runs wait for each other. Limit: 5 minutes.
- Run directly, `build.js` compares the fingerprint with `dist_electron/e2e.fingerprint`, and exits if it is the same and `APP_DIR/background.js` exists. Otherwise it prints `Building the app...`, deletes the fingerprint file, runs `npx vue-cli-service electron:build --skipElectronBuild --dest dist_electron/e2e` with `NODE_ENV=production`, and on success writes the fingerprint **taken before the build**, so an edit made meanwhile triggers another one.

- [ ] **Step 6: Run the tests to verify they pass**

Run: `npm run test:e2e -- build`
Expected: PASS after a build of about 36 seconds. If the stub test's exact text does not match the minified output, look at how `background.js` requires Electron and use that text. Do not drop the test.

Run it again. Expected: PASS without `Building the app...`.

- [ ] **Step 7: Check simultaneous starts**

Delete `dist_electron/e2e.fingerprint`, then start `node -e "require('./tests/e2e/build').ensureBuild()"` twice in parallel.
Expected: both exit 0, and `Building the app...` is printed once.

- [ ] **Step 8: Lint and commit**

Run: `npx vue-cli-service lint --no-fix tests/e2e`, expected no errors. Commit: `Add an up-to-date app build for end-to-end tests`.

---

### Task 2: Launcher

**Files:**
- Create: `tests/e2e/launcher.js`
- Test: `tests/e2e/launcher.e2e.js`

**Interfaces:**
- Consumes: `APP_DIR`, `RESULTS_DIR`, `ensureBuild()` from `build.js`
- Produces, from `launcher.js`:
  - `makeItem(id, text, isDone = false)` and `makeBoard(id, label, items = [])`: complete saved objects. Boards have `showDone: true`, `showProgress: false`, `prependNewItem: false`.
  - `withApp(options, async (app) => any) → Promise<any>`: resolves with the callback's result. `options`: `boards` (required), `activeBoard` (default: the first board's id), `settings` (merged into `appSettings`), `timeLimit` (default `45000` ms, for start and callback together).
  - `assertTemporary(userData, folder) → void`: throws unless `userData` is inside `folder`, comparing real paths.
  - The `app` object:
    - `page`: the Playwright page; `electronApp`: the Playwright Electron application
    - `folder`: the temporary folder; `file`: the real path of the shared JSON file
    - `read() → object`: the file, parsed; `itemTexts(boardId) → string[]`: its item texts in file order
    - `changeOutside(fn) → void`: parses the file, calls `fn(state)`, writes it back, as the other computer would
    - `focusWindow() → Promise<void>`: emits `focus` on the window, as when returning to it
    - `screenshot(name) → Promise<string>`: absolute path of a PNG in `RESULTS_DIR`
    - `openedLinks() → Promise<string[]>`: links the app tried to open
    - `errors: string[]`: uncaught errors so far. A script that expects one empties the array.

- [ ] **Step 1: Write the failing tests**

```js
test('opens on temporary data through a symlink, and leaves the file untouched')
// userData starts with app.folder; lstat(userData/backlog.json).isSymbolicLink();
// file text after the board is shown === file text before launch; app.errors is []
test('runs without a desktop, on its own screen')
// with process.env.DISPLAY deleted; page.evaluate(() => document.hasFocus()) is true
test('shows an outside change when the window regains focus')
// changeOutside pushes makeItem('9', 'from outside'); focusWindow(); the text is visible
test('replaces dialogs and links')
// electronAPI.dialog.showSave({}) resolves to {canceled: true, filePath: undefined};
// electronAPI.dialog.showOpen({}) to {canceled: true, filePaths: []};
// after electronAPI.shell.openExternal('https://example.com/'),
// openedLinks() is ['https://example.com/']
test('fails when the page has an uncaught error')
// page.evaluate(() => setTimeout(() => { throw new Error('page boom'); })) → rejects /page boom/
test('fails when the main process has an uncaught error')
// electronApp.evaluate(() => { setTimeout(() => { throw new Error('main boom'); }); }) → rejects /main boom/
test('stops at its time limit and keeps what is needed to understand why')
// timeLimit 6000, callback never resolves → rejects /time limit/ in under 15 s;
// the message names an existing .png and an existing .log file
test('removes everything after a success and after a failure')
// folder gone; the app's pid and the Xvfb pid are gone
test('leaves nothing behind when interrupted')
// spawn a Node script that opens the app, prints app.folder and waits; send SIGINT;
// within 10 s it exits, the folder is gone and no process has the folder in its environment
test('refuses a data folder that is not temporary')
// assertTemporary(os.homedir() + '/.config/Backlog', folder) throws
test('refuses to start on another system')
// process.platform stubbed to 'darwin' → rejects /Linux/, and restored
```

For the uncaught-error tests, the callback waits until `app.errors` is not empty before returning.

- [ ] **Step 2: Run them to verify they fail**

Run: `npm run test:e2e -- launcher`
Expected: FAIL, `Cannot find module './launcher'`.

- [ ] **Step 3: Implement the start of the app**

In this order:
1. Refuse if `process.platform` is not `linux`. If `Xvfb` is not found, throw: `Xvfb is not installed. Run: sudo apt install xvfb`.
2. `ensureBuild()`.
3. Create the folder with `fs.mkdtempSync` in `os.tmpdir()`, write `shared/backlog.json` in it, and make `config/Backlog/backlog.json` a symlink to that file. Seed `appSettings` with the values of `createDefaults()` in `src/io/ipcHandlers.js`, key bindings included. Also set `syncQueue: []` and write with `JSON.stringify(state, null, 2)`, otherwise the first launch rewrites the file.
4. Start `Xvfb -displayfd 3 -screen 0 1280x1024x24 -nolisten tcp -terminate` with fd 3 as a pipe and read the display number from it (limit 5 s). Xvfb picks a free number itself, and `-terminate` makes it quit when the app is gone.
5. `_electron.launch({cwd: <project root>, args: [APP_DIR], env, timeout: 20000})`. `env` is a copy of `process.env` with `DISPLAY` and `XDG_CONFIG_HOME` set, and without `WAYLAND_DISPLAY`, `WEBPACK_DEV_SERVER_URL`, `ELECTRON_RUN_AS_NODE` and `NODE_ENV`.
6. `assertTemporary(app.getPath('userData'), folder)`.
7. In the main process, replace `dialog.showSaveDialog`, `dialog.showOpenDialog` and `shell.openExternal`, and add an `uncaughtException` listener that logs `E2E_MAIN_ERROR` and the stack. With a listener present, Electron does not open its own blocking error window.
8. Get the first window, set the page's default timeout to 5000 ms, and wait until the active board's new-item input (`#newItem-<id>`) is visible.

- [ ] **Step 4: Implement errors and cleanup**

- `errors` collects the page's `pageerror` events, its `console` messages of type `error` (Vue reports component errors only there), and main-process output containing `E2E_MAIN_ERROR` or `Uncaught Exception:`. If a plain launch already logs a console error, report it instead of filtering it silently.
- `withApp` rejects if the callback fails, the time limit passes, or `errors` is not empty at the end. It first saves a screenshot, if there is a window, and all output of the app as `<timestamp>-<pid>.png` and `.log` in `RESULTS_DIR`. The error message ends with both paths.
- Always, in this order: close the app (5 s limit, then `SIGKILL` its process group), kill Xvfb, delete the folder.
- A `process.on('exit')` handler does the same synchronously for whatever is still open. Playwright already turns SIGINT, SIGTERM and SIGHUP into an exit while an app is open. Cover the time before that with a SIGINT/SIGTERM handler that calls `process.exit(130)`.

- [ ] **Step 5: Run the tests to verify they pass**

Run: `npm run test:e2e -- launcher`
Expected: PASS, 11 tests.

- [ ] **Step 6: Check that nothing is left and the real data is untouched**

Take `sha256sum ~/.config/Backlog/backlog.json` before and after a full `npm run test:e2e`.
Expected: same sum, `pgrep -af 'Xvfb -displayfd|dist_electron/e2e'` finds nothing, and `git status --short` shows only this task's files.

- [ ] **Step 7: Lint and commit**

Run: `npx vue-cli-service lint --no-fix tests/e2e`. Commit: `Add a launcher to drive the real app on a virtual screen`.

---

### Task 3: The eight permanent checks

**Files:**
- Test: `tests/e2e/items.e2e.js`, `tests/e2e/boards.e2e.js`

**Interfaces:**
- Consumes: `withApp`, `makeBoard`, `makeItem` and the `app` object from `launcher.js`

Every check starts from board `a` "Alpha" with items `1` one, `2` two, `3` three, and board `b` "Beta" with item `4` four. Screen order is the text of `.item-text` from top to bottom. File assertions use `expect.poll`, as saves are asynchronous.

Selectors: new item `#newItem-a`; item `.item[data-id="1"]`; its text `.item-text`, checkbox `input[type=checkbox]`, drag handle `.drag`, menu `.icon-more` (hover the item, then the icon; the open list is moved to the end of the page, so use the visible `.delete-btn`); editor `.draftText`; board row `.board-row[data-id="b"]`; new board `.menu-title-row .add-icon` (first one), `#newBoardNameInput`, `#saveNewBoardBtn`.

- [ ] **Step 1: Write the checks**

| Test | Actions | Screen and file |
|---|---|---|
| `adds an item` | type `five` in the new-item input, Enter | one, two, three, five; the input is empty |
| `edits an item` | double-click two, replace with `two changed`, Enter | one, two changed, three; no editor is open |
| `ticks an item` | click the checkbox of 1 | item 1 has class `doneItem`; `isDone` is true for 1 only |
| `deletes an item` | menu of 2, Delete | one, three |
| `reorders items by dragging` | drag 3 above 1 | three, one, two |
| `creates a board and switches between boards` | create `Gamma`; click Alpha, then Beta | after creating: Gamma is in the menu, its board is empty and it is `activeBoard`; Alpha shows one, two, three; Beta shows four and `activeBoard` is `b` |
| `cancels a drag when the list changed outside` | `changeOutside` puts `makeItem('9', 'nine')` first, without `focusWindow`; drag 3 above 1 | nine, one, two, three |
| `Enter in an item editor does not add leftover new-item text` | type `leftover` in the new-item input without Enter; edit two to `two changed`; press Enter | one, two changed, three; the input still contains `leftover` |

Put a `dragAbove(page, sourceId, targetId)` helper in `items.e2e.js`: hover the source, press on its handle, move up 10 px in 5 steps, move to 3 px below the target's top edge in 15 steps, wait 300 ms, release.

For the last check, use `page.keyboard.press('Enter', {delay: 100})`: the bug came from the key being released in the other input. Wait 500 ms before asserting that nothing was added.

- [ ] **Step 2: Run them**

Run: `npm run test:e2e -- items boards`
Expected: PASS, 8 tests. A failure is either a wrong selector or a real bug in the app: find out which, and report a real bug instead of adjusting the check to it.

- [ ] **Step 3: Prove that the two regression checks catch their bug**

One at a time, change the source, run that check (the last two apply to the drag check), see it FAIL for the reason given, then undo with `git checkout -- <file>`:
- `src/components/board/NewItemInput.vue`: `@keydown.enter="submitOnEnter"` → `@keyup.enter="submitNewItem"`. The leftover text is added.
- `src/io/ipcHandlers.js`: remove `{ cancelIfChanged: true }` from the `db:boards:changeItemsOrder` registration. The wrong item is moved, in the file and on screen.
- `src/store/modules/reload.js`: make the `canRefresh` getter return `false`. The file is right, but the screen keeps the order of the cancelled drag.

If a check still passes, it does not protect anything: fix the check. At the end, `git status --short src` must be empty.

- [ ] **Step 4: Check stability**

Run: `npm run test:e2e -- items boards --repeat-each=5`
Expected: 40 passed, no retries.

- [ ] **Step 5: Lint and commit**

Commit: `Add end-to-end checks of the basic operations`.

---

### Task 4: Documentation and cleanup

**Files:**
- Modify: `CLAUDE.md`, `docs/todo/e2e-app-tests.md`
- Delete: `tests/unit/electron.spec.js`

- [ ] **Step 1: Try the documented way of writing a script**

Outside the project, write a script that requires `/home/etienne/Documents/backlog/tests/e2e/launcher.js`, opens a board with `withApp`, adds an item and takes a screenshot. Run it with `node` and look at the PNG. The example in Step 2 must be this script, shortened, as it was run.

- [ ] **Step 2: Update `CLAUDE.md`**

- Commands: add `npm run test:e2e` and `npm run test:e2e -- items` (one file).
- Replace the sentence about two broken leftover specs: only `example.spec.js` remains, and still breaks the bare `test:unit`.
- New section `## Trying changes in the real app`, 15 lines at most plus the example: try user-visible changes with a throwaway script before calling them done; keep the script out of the repository, and turn it into a check in `tests/e2e/` when it guards something worth keeping; look at the screenshots; at most three at once; no desktop needed, but Xvfb is; the build is refreshed automatically; real window switching is not covered; keep Playwright at 1.58.2 until Electron is upgraded, because 1.66.1 needs a newer Node than Electron 19 has.

- [ ] **Step 3: Update the to-do note**

In `docs/todo/e2e-app-tests.md`, keep only the scenarios not covered yet, how to add one (`tests/e2e/`, `withApp`), and the real window switching gap. The drag scenario keeps only its mid-drag case. Remove what the launcher now handles.

- [ ] **Step 4: Delete the leftover spec and run everything**

Delete `tests/unit/electron.spec.js`. Run in parallel: `npm run test:e2e`, and each remaining unit spec by path (`ipcHandlers`, `keepText`, `reload`, `settings`, `sharedDatabase`).
Expected: all pass.

- [ ] **Step 5: Commit**

Commit: `Document how to drive the real app and remove the Spectron leftover`.
