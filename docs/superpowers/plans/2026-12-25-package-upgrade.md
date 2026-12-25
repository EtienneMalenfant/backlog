# Package Upgrade Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Bring every package to its latest version, one working stage at a time, without changing what the app does or its data files.

**Architecture:** Tests first, then the layers from the outside in: build tools, Electron, Vue and its UI kit, data packages. Source files stay where they are; main, preload and renderer are bundled by electron-vite, with every dependency inside the bundle, so ESM-only packages work and no `node_modules` is packaged.

**Tech Stack:** Electron 45, Vue 3.5, Vuex 4, vue-router 5, vue-i18n 11, View UI Plus 1.3, electron-vite 6, Vite 7 then 8, Vitest 5, ESLint 10, electron-builder 26, Playwright 1.66, lowdb 8.

**Spec:** `docs/superpowers/specs/2026-12-25-package-upgrade-design.md`

## Global Constraints

- Node 24. `contextIsolation: true`, `nodeIntegration: false`, sandboxed preload.
- `backlog.json` and `window.json` keep their format and location (`userData` of an app named `Backlog`).
- No TypeScript, Pinia, Composition API rewrite, redesign or new feature.
- Tests are adapted to new library APIs only; an assertion is never weakened to pass an upgrade.
- Install exact latest versions at the time of the task; commit `package-lock.json` with `package.json`.
- Each task ends with **the full check**: unit tests, end-to-end tests and lint, all passing (lint: no new error until Task 5, none after), run side by side in one command. At most three apps at once. Never edit sources during a run.
- Commit messages end with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`. Do not push.

## Review Focus

1. Dragging an item while done items are hidden or a filter is active: the item lands where it was dropped, and hidden items keep their place (Task 7).
2. Opening an item from the search window, then pressing "next board": the board stays highlighted in the menu and the shortcut works (Tasks 1 and 7).
3. Changing a shortcut in the settings: the new keys work at once, the old ones stop (Tasks 1 and 3).
4. Importing a file that is not valid JSON: an error message, and unchanged data (Tasks 1 and 6).
5. Data written by the old version (shortid ids, missing top-level keys): items can still be edited, moved and deleted (Task 10).

---

### Task 1: Safety net

**Files:**
- Modify: `src/background.js` (scheme privileges), `tests/e2e/appHooks.js`, `tests/e2e/launcher.js`
- Create: `tests/e2e/emoji.e2e.js`, `tests/e2e/modals.e2e.js`, `tests/e2e/settings.e2e.js`, `tests/e2e/shortcuts.e2e.js`, `tests/e2e/screens.js`

**Interfaces:**
- Produces: `app.answerDialogs({ save?: string, open?: string })` on the launcher's `app`: the next dialogs return these paths instead of "cancelled". `node tests/e2e/screens.js <folder>` writes one PNG per scene, same names on every run.

The built app refuses `localStorage` (`Access is denied for this document`, origin `null`), because the `app` scheme is registered without `standard`. The emoji picker throws when it opens and favourites are never saved. There is no stored data to lose.

- [ ] **Step 1:** Add `answerDialogs` and its hook (`global.e2eDialogAnswers` read by the two dialog stand-ins).
- [ ] **Step 2: Write the tests.** One `test()` each, checking the screen and the saved file:
  - emoji: the button opens the picker; typing `smile` filters; Enter inserts the emoji at the caret in the new-item input; reopening shows it with class `fav`; the same in an item editor.
  - modals: new board (Enter submits, empty name shows the warning and saves nothing), rename by double-click, duplicate copies the items, delete through "Yes, remove it", language switch changes the menu text and `appSettings.language`.
  - search: `Ctrl+Shift+F`, type, click a result in another board: that board opens, `.router-link-active` contains its label, then "previous board" returns to the first.
  - settings: dark mode toggles `body.dark-theme` and is saved; creation dates hide `.board-item-calendar`; export writes `{ boards }` readable by import; import adds the boards; import of `not json` shows `.ivu-message-error` and leaves the file unchanged.
  - shortcuts: `Ctrl+N` focuses the new-item input, `Ctrl+F` the filter, `Ctrl+K` opens the key map, `Ctrl+Shift+}` and `{` change board, `Ctrl+Enter` saves an edited item, Escape cancels. Rebinding "new item" to `Ctrl+J` works at once, and `Ctrl+N` no longer does.
  - board bar: show done, show progress, add-to-top switch, and the filter; a checkbox tick with progress shown updates the percentage.
- [ ] **Step 3:** Run them. Expected: the emoji tests fail with `Access is denied`; any other failure is a wrong test or another existing bug (report it, do not hide it).
- [ ] **Step 4:** Register the scheme with `{ standard: true, secure: true }`. Emoji tests pass.
- [ ] **Step 5:** Write `screens.js`: main screen, item hover, item editor, emoji picker, item menu, board menu, each modal, delete confirmation, success message; each in light and dark. Run it into `dist_electron/reference/` (ignored by git) and look at the result.
- [ ] **Step 6:** Full check, commit.

### Task 2: Remove what nothing uses

**Files:** Modify `package.json`, `src/background.js`, `README.md`. Delete `tests/unit/example.spec.js`.

- [ ] **Step 1:** Uninstall `emoji-js`, `sillyname`, `chai-as-promised`, `dayjs`, `electron-devtools-installer` (its only call is commented out; remove the import and the empty block) and `electron-icon-builder` with its script (unmaintained; electron-builder makes the icons from `build/icon.png`).
- [ ] **Step 2:** Run `npm run test:unit` without a path. Expected: 145 passing. Lint: 0 errors.
- [ ] **Step 3:** Full check, commit.

### Task 3: Local replacements for two abandoned packages

Before the build tools change, because `vue-shortkey` reads `process.env` in the page and would crash under Vite.

**Files:**
- Create: `src/shortkey.js`, `src/components/AutosizeTextarea.vue`, `tests/unit/shortkey.spec.js`
- Modify: `src/main.js`, `src/components/board/item/BoardItem.vue`

**Interfaces:**
- Produces: `encodeKeys(keys: string[]): string`, `decodeEvent(event): string`, `bind(el, keys)`, `unbind(el, keys)`, `shortkeyDirective` (Vue 2 hooks for now). Same markup as today: `v-shortkey="string[] | { win, mac }"` and a non-bubbling `shortkey` event on the element.
- Produces: `<AutosizeTextarea v-model>`, whose root is the `<textarea>`; other attributes and listeners reach it.

- [ ] **Step 1: Write failing tests** for `shortkey.js`: `['ctrl','shift','n']` matches that event and calls `preventDefault`; a plain `n` does nothing; `esc`, `enter` and `}` match; the most recently bound element wins and the earlier one gets the keys back after `unbind`; an update to other keys frees the old ones; undefined keys are ignored.
- [ ] **Step 2:** Implement, keeping the key names of `vue-shortkey` (saved settings use them) and its capture-phase `keydown` listener. Tests pass.
- [ ] **Step 3:** `AutosizeTextarea`: height follows `scrollHeight` on mount and at each change. Add an end-to-end check in `items.e2e.js`: three lines typed with Shift+Enter make `.draftText` taller, and Enter saves them.
- [ ] **Step 4:** Uninstall `vue-shortkey` and `vue-textarea-autosize`. Full check, commit.

### Task 4: electron-vite instead of Vue CLI

**Files:**
- Create: `electron.vite.config.mjs`, `index.html`, `electron-builder.yml`, `src/io/appProtocol.js`
- Modify: `package.json`, `src/background.js`, `src/main.js`, `src/store/index.js`, `src/theme/default-theme.less`, `src/App.vue`, `src/components/**` (imports, styles), `tests/e2e/build.js`, `tests/e2e/build.e2e.js`, `tests/e2e/launcher.js`
- Delete: `public/index.html`

**Interfaces:**
- Produces: `registerAppProtocol(folder: string)`, serving `app://./…` from `folder` and refusing paths outside it.
- Produces: output folders `main/background.js`, `preload/preload.js`, `renderer/index.html`, in `dist/` normally and in `dist_electron/e2e/bundled/` for the tests, so a dev session and a test run never overwrite each other.

- [ ] **Step 1:** Install `electron-vite`, `vite@7`, `@vitejs/plugin-vue2`, `electron-builder`, `less` latest. Configure: entry points `src/background.js`, `src/preload.js` (CommonJS output) and `index.html` at the root; `@` alias to `src`; `externalizeDeps: false` for main and preload; `lessOptions` `math: 'always'` and `javascriptEnabled: true` (iView's styles need both).
- [ ] **Step 2:** Adapt the sources: `.vue` in every component import; `~` removed from style imports; `>>>` and `::v-deep` become `:deep()`; flags through `import.meta.glob('…/flags/*.svg', { eager: true })`; `process.env.NODE_ENV` becomes `import.meta.env.DEV`; `WEBPACK_DEV_SERVER_URL` becomes `ELECTRON_RENDERER_URL` (also in the launcher); the window icon through `?asset`. `BoardItem.vue` moves from scss to less, which removes `sass` (Vite does not accept sass 2).
- [ ] **Step 3:** Scripts: `serve` = `electron-vite dev`, `build` = `electron-vite build && electron-builder`. `electron-builder.yml`: output `dist_electron`, files `dist/**`, no `appId` (unchanged default). Move all packages to `devDependencies`, since they are bundled; keep `postinstall` only if a native module needs it.
- [ ] **Step 4:** `tests/e2e/build.js` runs `electron-vite build --outDir` and writes a `package.json` with `name`, `productName`, `version` and `main` beside it. Update the fingerprint inputs and `isComplete`. Adapt `build.e2e.js`: a failing or incomplete build still fails, shows why and is not recorded.
- [ ] **Step 5:** Uninstall `vue-cli-plugin-electron-builder`, `sass`, `sass-loader`, `less-loader`. Remove `postcss.config.js` and `.browserslistrc`. Vue CLI stays for the unit tests until Task 5.
- [ ] **Step 6:** Full check. Run `screens.js` and compare with the reference. Start `npm run serve` under `xvfb-run` and confirm the page loads and reloads after an edit. Package with `npx electron-builder --dir` and start the result with temporary data (`XDG_CONFIG_HOME`), never the real data.
- [ ] **Step 7:** Commit.

### Task 5: Vitest and ESLint 10

**Files:** Create `vitest.config.mjs`, `eslint.config.mjs`. Modify `tests/unit/*`. Delete `vue.config.js`, `babel.config.js`, `.eslintrc.js`, `.eslintignore`, `tests/unit/.eslintrc.js`.

- [ ] **Step 1:** Install `vitest`, `jsdom`, `@vue/test-utils@1`, `eslint`, `@eslint/js`, `globals`, `eslint-plugin-vue`, `vue-eslint-parser`. Alias `electron` to `tests/unit/electronStub.js` in the Vitest config only.
- [ ] **Step 2:** Specs import `describe`, `it`, `expect` and hooks from `vitest`; assertions stay as they are. `test:unit` = `vitest run`. Expected: the same number of tests as before this task.
- [ ] **Step 3:** ESLint: `flat/vue2-essential` and `js.recommended`, with the current rules; Node globals for main and tests, browser globals for the page. `lint` = `eslint --fix .`. Fix `event` used as a global in `Menu.vue`'s `dragstart` listener.
- [ ] **Step 4:** Uninstall every `@vue/cli-*`, `babel-eslint`, `chai`, `vue-template-compiler`. Full check with 0 lint errors, commit.

### Task 6: Electron 45

**Files:** Modify `src/preload.js`, `src/io/ipcHandlers.js`, `src/io/appProtocol.js`, `src/background.js`, `tests/e2e/launcher.js`, `tests/unit/electronStub.js`, `tests/unit/ipcHandlers.spec.js`.

**Interfaces:**
- `window.electronAPI.fs.writeFile(path, data)` and `readFile(path)` keep their signatures, now over `file:write` and `file:read`. Both refuse a path that no dialog returned in this session.

- [ ] **Step 1: Failing unit tests:** a path chosen in the save dialog can be written, one from the open dialog can be read, any other path is refused and not touched.
- [ ] **Step 2:** Implement in `ipcHandlers.js` and remove `fs` from the preload. The import and export tests of Task 1 pass on Electron 19.
- [ ] **Step 3:** Read Electron's breaking changes from 20 to 45 and list those that touch the APIs used here. Install `electron`, `@playwright/test`, `electron-context-menu` latest. `registerAppProtocol` moves to `protocol.handle`.
- [ ] **Step 4:** In the launcher, set `XDG_SESSION_TYPE=x11`: recent Electron picks Wayland by itself and would leave the virtual screen.
- [ ] **Step 5:** Full check; `screens.js` against the reference; `npm run serve` under `xvfb-run`. Check with a throwaway script that the window reopens with its saved size and position, that right-click shows the context menu, and that `window.json` is written. On Wayland, apps cannot place their own window: if position is lost there, report it to Étienne with the option of forcing X11.
- [ ] **Step 6:** Commit.

### Task 7: Vue 3

**Files:** Modify `src/main.js`, `src/store/index.js`, every component, `src/shortkey.js`, `src/keyShortcutStringMixin.js`, `src/theme/default-theme.less`, `tests/unit/{keepText,reload,settings}.spec.js`, configs. Create `src/eventBus.js`, `src/movedIndexes.js`, `tests/unit/movedIndexes.spec.js`.

**Interfaces:**
- Produces: `eventBus` with `$on`, `$off`, `$emit`, as `this.$bus`.
- Produces: `toFullIndexes({ oldIndex, newIndex }, shown, all): { oldIndex, newIndex } | null`. `shown` and `all` are lists of objects with `id`. The result places the item right before the item it was dropped above, or right after the last shown one when dropped at the end; null when nothing moves.

- [ ] **Step 1: Failing tests** for `toFullIndexes`, all = a b c d: nothing hidden keeps the indexes; with b hidden, moving d above c gives `{3, 2}`; moving a to the end of shown a, c with d hidden gives `{0, 2}`; an unchanged position gives null. Add end-to-end tests: drag with a done item hidden, and with a filter active; compare the full saved order.
- [ ] **Step 2:** Install `vue`, `vue-router`, `vuex`, `vue-i18n`, `view-ui-plus`, `vue-draggable-plus`, `simplebar-vue`, `@vitejs/plugin-vue`, `@vue/test-utils` latest, and uninstall `iview`, `vuedraggable`, `@vitejs/plugin-vue2`. Set `resolve.dedupe: ['vue']`.
- [ ] **Step 3:** Startup: `createApp`, hash history, `createI18n({ legacy: false, globalInjection: true })`, the 11 UI components registered one by one, `$Message` and `$Modal` as global properties, styles from `view-ui-plus/src/styles/index.less`.
- [ ] **Step 4:** Components. The changes that fail silently:
  - `:value` on UI components becomes `:model-value`; `slot="x"` becomes `#x`; `.native` goes; `.69` becomes `.e`.
  - `v-if` beside `v-for` now runs first: the shown items become one computed list, used by the loop and by `toFullIndexes`.
  - Filters become functions; `beforeDestroy` becomes `beforeUnmount`, which also removes the `$bus` listeners.
  - `<router-view>` inside a transition uses its slot. `*-enter` classes become `*-enter-from`. `<transition-group>` needs a `tag`.
  - `router-link-active` no longer applies when the address has an item id: `MenuRow` sets the class itself from the route's `boardId`. Next and previous board come from `boardsList`, not from neighbouring DOM nodes.
  - Custom events are declared in `emits`.
  - Vuex data is now made of proxies, which IPC cannot copy: pass ids, numbers, strings or plain copies to `electronAPI`.
  - The emoji list's scrolling element is `.simplebar-content-wrapper`.
- [ ] **Step 5:** Draggable lists through `vue-draggable-plus`, with the same handles, forced fallback, start and end states. If its animation or its handling of cancelled moves is worse than today, use `vuedraggable@4.1.0` and note why in the design doc.
- [ ] **Step 6:** Adapt the three specs to Test Utils 2 and `createStore`; same tests, same assertions. ESLint moves to `flat/essential`.
- [ ] **Step 7:** Full check. Build once in development mode, go through the scenes of `screens.js`, and fix every Vue warning. Compare the screenshots with the reference, light and dark, and correct the theme's `.ivu-*` overrides.
- [ ] **Step 8:** Commit.

### Task 8: Vite 8

- [ ] **Step 1:** Install `vite` latest and adapt `electron.vite.config.mjs`.
- [ ] **Step 2:** Full check, `npm run serve` under `xvfb-run`, `npx electron-builder --dir`, commit.

### Task 9: Remaining page and sync packages

**Files:** Modify `src/App.vue`, `src/io/ipcHandlers.js`, `package.json`. Create `src/itemHtml.js`, `tests/unit/itemHtml.spec.js`. Modify `tests/unit/ipcHandlers.spec.js`.

**Interfaces:** Produces `itemHtml(text: string): string`, the current `textWithLink` body.

- [ ] **Step 1: Record today's behaviour before upgrading,** as tests with literal expected values: `itemHtml` for bold, a line break, a list, a bare URL, a Markdown link and `<script>` text; the `syncQueue` delta (with a token set) for a new item, a moved item and an edit of a text over 60 characters.
- [ ] **Step 2:** Upgrade `markdown-it`, `jsondiffpatch`, `animate.css`, `axios`, `vue-scrollto`, `autolink-js`. Deltas go to a server that is not in this repository, so their format must not change: use `jsondiffpatch/with-text-diffs`, as the old version compared long texts that way by default. `animate.css/animate.compat.css` keeps the class names.
- [ ] **Step 3:** Tests of Step 1 pass unchanged. Full check, commit.

### Task 10: lowdb 8

**Files:** Modify `src/io/sharedDatabase.js`, `src/io/ipcHandlers.js`, `src/io/windowRepository.js`, their specs. Create `tests/unit/windowRepository.spec.js`.

**Interfaces:** `openSharedDatabase(filePath, createDefaults): { db, refresh, save }` stays; `db` is a `LowSync`, with `db.data` and `db.write()`.

- [ ] **Step 1: Failing or missing tests first,** on the current code: `windowRepository` creates its defaults, merges an update and keeps unknown keys; a `backlog.json` as the old version wrote it (ids like `Xk3_9aB-2`, no `syncQueue`) opens, and its items can be edited, moved, ticked and deleted; `resetQueue` empties the queue.
- [ ] **Step 2:** Replace the lodash chains by plain JavaScript on `db.data`, keeping: copies returned by the read functions, one write per save, rollback on failure, and `[]` for the items of a missing board. New ids come from `crypto.randomUUID()`.
- [ ] **Step 3:** Uninstall `lodash-id` and `shortid`. All `sharedDatabase` and `ipcHandlers` tests pass without changing an assertion. Full check, commit.

### Task 11: Documentation and final verification

**Files:** Modify `CLAUDE.md`, `README.md`, `CHANGELOG.md`, `.claude/skills/prepare-pr/SKILL.md` if it names old commands, `.gitignore`.

- [ ] **Step 1:** Update versions, commands, architecture notes and the Playwright pin note (no longer needed).
- [ ] **Step 2:** `rm -rf node_modules && npm ci`, then the full check. `npm outdated` is empty, or each line has its reason in the design doc. Compare `npm audit` with the start: 193 known problems, 14 of them in what is shipped.
- [ ] **Step 3:** Full `npm run build` on Linux; start the packaged app on a copy of old data in a temporary folder.
- [ ] **Step 4:** Commit. Give Étienne the list of what to check on Windows and Mac: start, window buttons, shortcuts, import and export, existing data.
