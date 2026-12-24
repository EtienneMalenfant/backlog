# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Backlog is an offline desktop app for TODOs and ideas organized in boards: Electron 19, Vue 2.7, Vuex 3, iView UI, built with Vue CLI 4 and `vue-cli-plugin-electron-builder`.

## Commands

The README specifies Node 18.

```bash
npm install                # also runs electron-builder install-app-deps
npm run serve              # run the Electron app in dev with hot reload
npm run build              # package the app into dist_electron/
npm run lint               # lints AND auto-fixes files
npx vue-cli-service lint --no-fix            # lint without modifying files
npm run test:unit -- tests/unit/foo.spec.js  # run a single spec (mocha/chai via mochapack)
npm run test:e2e           # drive the real app through its basic operations (Linux, needs xvfb)
npm run test:e2e -- items  # only the files whose name contains "items"
```

`npm run test` is mentioned in the README but does not exist; use `test:unit`.

Run unit specs by path: the bare `npm run test:unit` is broken by a leftover scaffolding spec, `example.spec.js`, which imports a nonexistent `HelloWorld.vue` and fails the compilation of the whole run. Specs that import `electron`, directly or not, get `tests/unit/electronStub.js` instead (aliased in `vue.config.js`). Lint also has existing `no-unused-vars` errors in `src/background.js` (the devtools installer import).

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
- Keep `@playwright/test` at 1.58.2 until Electron is upgraded: 1.66.1 needs a newer Node than the one in Electron 19.

## Architecture

### Process boundary

The renderer runs with `contextIsolation: true` and `nodeIntegration: false`, so it only reaches Node/Electron through `window.electronAPI`, exposed by `src/preload.js`. Data flows through these layers:

```
Vue component → Vuex action (src/store/modules) → renderer repository (src/repositories)
  → window.electronAPI (src/preload.js) → ipcMain handler + DB logic (src/io/ipcHandlers.js) → lowdb
```

Main-process file and database code lives in `src/io/`. Files in `src/repositories/` are thin async IPC wrappers; the real database logic is all in `src/io/ipcHandlers.js`. Adding a database operation means touching the function and its `db:<boards|items|settings|sync>:<name>` registration in `ipcHandlers.js` (`handleSave` if it changes the database, `ipcMain.handle` if it only reads), then `preload.js`, the repository, and the Vuex action.

`src/background.js` is the main-process entry: it initializes the database and registers IPC handlers before creating the frameless window (`TopBar.vue` replaces the native title bar).

### Persistence

- All app data is one JSON file, `backlog.json` in Electron's `userData` directory, with top-level keys `activeBoard`, `boards` (each with nested `items`), `appSettings` and `syncQueue`. Window bounds are stored separately in `window.json` (`src/io/windowRepository.js`).
- lowdb (v1) serves reads from memory. For `backlog.json`, `src/io/sharedDatabase.js` replaces its `FileSync` adapter (only `window.json` still uses it) because the file may be shared with another computer: it reloads the file on window focus and before every save if its text changed, applies the change, then writes the whole file once, or not at all if the text is the same. Reload with `refresh()`, never `db.read()`, which would bring back the data from startup.
- Channels that change the database must be registered with `handleSave` instead of `ipcMain.handle`, with a synchronous function. It does the reload, the single write and the rollback on failure, and sends `db:reloaded` and `db:saveFailed` to the renderer.
- After an outside change, `MainPage.vue` refreshes the screen once nothing is being typed or dragged. Components report that with the `SET_BUSY` mutation (`reload` store module).
- New top-level keys get their defaults from `createDefaults()` in `ipcHandlers.js`; `sharedDatabase.js` fills in the missing ones on open (saved at once) and on reload (saved with the next change). Only top-level keys are filled in, so a new key inside `appSettings` is not added for existing users.

### Renderer state

- Mutating actions mostly do not update Vuex state; components re-dispatch `fetchBoardItems` / `fetchBoards` afterwards to refresh from the database. `boardsList` holds board metadata without items, `boardItems` the current board's items, and `rawBoards` full boards with items (used for search and cloud sync).
- Store modules are not namespaced, so action and mutation names are global. `settings.js` commits mutations defined in `cloud.js`, for example.
- The only route is `/board/:boardId/:itemId?`. The active board is tracked in both the route and the store/database, so switching boards requires updating both (`$router.push` and `setActiveBoard`).
- Startup sequence (settings, boards, language, active board, initial route) is in `MainPage.vue`'s `created` hook.
- Modals are all mounted in `MainPage.vue` and toggled through the `modals` store module.
- `this.$bus` is a global event bus, mainly used for focus handling (`focusOnAddItem`, `finishItemEditing`).

### Cross-cutting conventions

- **Key bindings**: defaults are duplicated in `src/io/ipcHandlers.js` and `src/repositories/settingsRepository.js`; keep them in sync. Each has `mac` and `win` variants (`win` is also used on Linux).
- **Theming**: use the CSS variables from `src/theme/default-theme.less`, defined for light mode and overridden under `.dark-theme` (set on `body` by `App.vue`), instead of hard-coded colors.
- **i18n**: UI strings go through `$t(...)`, with one file per language in `src/i18n/` and English as fallback. A new language must be registered in both `src/main.js` and the `languages` list in `src/store/modules/settings.js`.
- **iView** components are registered individually in `src/main.js`; one not listed there must be added before use.

### Cloud sync

Sync code (`cloudMixin.js`, `syncRepository.js`, the `cloud` store module) targets a hard-coded `http://localhost:3000` backend (`src/cloud.js`) that is not in this repo. It only activates when a token and username are stored. While active, mutations in `ipcHandlers.js` must record changes: `_addToSyncQueue(old, new)` pushes a jsondiffpatch delta for changes within a board, and `_addAllToSyncQueue()` is used for changes to the list of boards. Follow this pattern in new mutations.
