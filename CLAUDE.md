# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Backlog is an offline desktop app for TODOs and ideas organized in boards: Electron 45, Vue 3 (Options API), Vuex 4, View UI Plus (the Vue 3 version of iView), built with electron-vite and electron-builder.

## Commands

Use Node 24.

```bash
npm install
npm run serve              # run the Electron app in dev with hot reload
npm run build              # package the app into dist_electron/
BACKLOG_LINUX_DISPLAY=wayland npm run build  # same, on native Wayland instead of X11 (Linux)
npm run lint               # lints AND auto-fixes files
npx eslint .               # lint without modifying files
npm run test:unit          # all unit specs
npm run test:unit -- foo   # only the specs whose path contains "foo"
npm run test:e2e           # drive the real app through its basic operations (Linux, needs xvfb)
npm run test:e2e -- items  # only the files whose name contains "items"
```

Specs run in Vitest with jsdom. Those that import `electron`, directly or not, get `tests/unit/electronStub.js` instead (aliased in `vitest.config.mjs`).

The `electron` package no longer downloads its binary when installed, and `npm run serve` fails without it (`Electron uninstall`), so the `postinstall` script of `package.json` does it.

## Trying changes in the real app

Before calling a user-visible change done, try it in the real app with a throwaway script, kept outside the repository, and look at the screenshots. No desktop is needed. When a script guards something worth keeping, turn it into a check in `tests/e2e/`.

```js
const { makeBoard, makeItem, withApp } = require('/path/to/backlog/tests/e2e/launcher.js');

withApp({ boards: [makeBoard('a', 'Alpha', [makeItem('1', 'one')])] }, async (app) => {
  await app.page.locator('#newItem-a').fill('two'); // app.page is a Playwright page
  await app.page.keyboard.press('Enter');
  await app.page.locator('.item-text', { hasText: 'two' }).waitFor();
  console.log(app.itemTexts('a'), await app.screenshot('added'));
});
```

- Run it with `node`. The app is rebuilt first if its sources changed (about 30 seconds); a run then takes a few seconds. Start at most three at once. Do not edit the sources while a run is in progress: the next start rebuilds the app under it.
- `launcher.js` gives each run its own virtual screen and temporary data, never the real backlog, and removes everything at the end. `app` can also read the saved file, change it as another computer would and simulate returning to the window; see `makeApp`.
- Any uncaught error in the app fails the run, as does a crash or a bad exit. A failure prints the paths of a screenshot and a log, in `dist_electron/e2e-results/`.
- File dialogs answer "cancelled" and links are only recorded (`tests/e2e/appHooks.js`). Real switching between windows is not covered.
- Vue's own warnings only exist in a development build. electron-vite always builds for production, so to see them, build with a config that sets `renderer.define` to `{ 'process.env.NODE_ENV': '"development"' }`.

## Architecture

### Process boundary

The renderer runs with `contextIsolation: true` and `nodeIntegration: false`, so it only reaches Node/Electron through `window.electronAPI`, exposed by `src/preload.js`. Data flows through these layers:

```
Vue component → Vuex action (src/store/modules) → renderer repository (src/repositories)
  → window.electronAPI (src/preload.js) → ipcMain handler + DB logic (src/io/ipcHandlers.js) → lowdb
```

Main-process file and database code lives in `src/io/`. Files in `src/repositories/` are thin async IPC wrappers; the real database logic is all in `src/io/ipcHandlers.js`. Adding a database operation means touching the function and its `db:<boards|items|settings|sync>:<name>` registration in `ipcHandlers.js` (`handleSave` if it changes the database, `ipcMain.handle` if it only reads), then `preload.js`, the repository, and the Vuex action.

`src/background.js` is the main-process entry: it initializes the database and registers IPC handlers before creating the frameless window (`TopBar.vue` replaces the native title bar).

On Linux, the packaged app runs on X11 by default, because a Wayland app cannot put its window back where it was. Electron makes that choice before `background.js` runs, so `build/linuxLauncher.js` (an electron-builder `afterPack` hook) replaces the executable with a script that adds `--ozone-platform=x11`. `npm run serve` does not go through it.

### Persistence

- All app data is one JSON file, `backlog.json` in Electron's `userData` directory, with top-level keys `activeBoard`, `boards` (each with nested `items`), `appSettings` and `syncQueue`. Window bounds are stored separately in `window.json` (`src/io/windowRepository.js`).
- lowdb serves reads from memory: use plain JavaScript on `db.data`, then `db.write()`. Functions that only read must return copies. For `backlog.json`, `src/io/sharedDatabase.js` has its own adapter because the file may be shared with another computer: it reloads the file on window focus and before every save if its text changed, applies the change, then writes the whole file once, or not at all if the text is the same. Reload with `refresh()`; `db.read()` does nothing. Keep lowdb at 7: version 8 only opens its own `.jsonl` files.
- Channels that change the database must be registered with `handleSave` instead of `ipcMain.handle`, with a synchronous function. It does the reload, the single write and the rollback on failure, and sends `db:reloaded` and `db:saveFailed` to the renderer.
- After an outside change, `MainPage.vue` refreshes the screen once nothing is being typed or dragged. Components report that with the `SET_BUSY` mutation (`reload` store module).
- New top-level keys get their defaults from `createDefaults()` in `ipcHandlers.js`; `sharedDatabase.js` fills in the missing ones on open (saved at once) and on reload (saved with the next change). Only top-level keys are filled in, so a new key inside `appSettings` is not added for existing users.

### Renderer state

- Mutating actions mostly do not update Vuex state; components re-dispatch `fetchBoardItems` / `fetchBoards` afterwards to refresh from the database. `boardsList` holds board metadata without items, `boardItems` the current board's items, and `rawBoards` full boards with items (used for search and cloud sync).
- The store's objects are proxies, which Electron cannot send to the main process: pass plain values or copies to the repositories.
- Store modules are not namespaced, so action and mutation names are global. `settings.js` commits mutations defined in `cloud.js`, for example.
- The only route is `/board/:boardId/:itemId?`. The active board is tracked in both the route and the store/database, so switching boards requires updating both (`$router.push` and `setActiveBoard`).
- Startup sequence (settings, boards, language, active board, initial route) is in `MainPage.vue`'s `created` hook.
- Modals are all mounted in `MainPage.vue` and toggled through the `modals` store module.
- `SortableList.vue` (on sortablejs) makes the boards and items draggable. It only reports the move; for a list that hides some items, `movedIndexes.js` turns it into positions among all the items.
- `this.$bus` (`src/eventBus.js`) is a global event bus: remove listeners in `beforeUnmount`. It is mainly used for focus handling (`focusOnAddItem`, `finishItemEditing`).

### Cross-cutting conventions

- **Key bindings**: defaults are duplicated in `src/io/ipcHandlers.js` and `src/repositories/settingsRepository.js`; keep them in sync. Each has `mac` and `win` variants (`win` is also used on Linux).
- **Theming**: use the CSS variables from `src/theme/default-theme.less`, defined for light mode and overridden under `.dark-theme` (set on `body` by `App.vue`), instead of hard-coded colors.
- **i18n**: UI strings go through `$t(...)`, with one file per language in `src/i18n/` and English as fallback. A new language must be registered in both `src/main.js` and the `languages` list in `src/store/modules/settings.js`.
- **View UI Plus** components are registered individually in `src/main.js`; one not listed there must be added before use.

### Cloud sync

Sync code (`cloudMixin.js`, `syncRepository.js`, the `cloud` store module) targets a hard-coded `http://localhost:3000` backend (`src/cloud.js`) that is not in this repo. It only activates when a token and username are stored. While active, mutations in `ipcHandlers.js` must record changes: `_addToSyncQueue(old, new)` pushes a jsondiffpatch delta for changes within a board, and `_addAllToSyncQueue()` is used for changes to the list of boards. Follow this pattern in new mutations.
