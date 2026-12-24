# Live reload of backlog.json Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Reload `backlog.json` on window focus and before every save, so changes from another computer are never overwritten with old data.

**Architecture:** A new main-process module owns the lowdb instance and remembers the exact file text it last read or wrote. Every mutating IPC handler goes through its `save()`, which reloads if the text differs, runs the mutation, then writes once. The main process notifies the renderer, which refreshes when nobody is typing or dragging.

**Tech Stack:** Electron 19, Vue 2.7, Vuex 3, lowdb 1, mocha/chai through mochapack.

**Spec:** `docs/superpowers/specs/2026-12-24-live-reload-backlog-json-design.md`

## Global Constraints

- No polling, no file watcher, no hash, no modification-time check: compare raw text.
- Write in place, never by rename (it would replace the symlink).
- Never create or overwrite a missing, blank or invalid file, except to create defaults on first launch when nothing exists at that path.
- A refresh never writes to the file.
- UI strings go in all five files in `src/i18n/`.
- Main-process file and database code lives in `src/io/`. `src/background.js` and `src/preload.js` stay in `src/`: they are Electron build entry points.
- No new dependencies. Do not change cloud sync behaviour.
- Tests use files under `os.tmpdir()`. Never open the real `~/.config/Backlog/backlog.json`.
- Run specs by path; the bare `npm run test:unit` is already broken.
- Commit messages end with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.

## Review Focus

- The shared folder is not mounted at launch (dangling symlink): show an error and quit, without creating a file. (Task 1, Task 2)
- The disk write itself fails: the change is rolled back in memory, so a retry does not add the item twice. (Task 1)
- Clicking an unfocused window straight onto a drag handle reloads mid-drag: the move is cancelled. (Task 3)
- Ticking item B while editing item A, which was deleted elsewhere: A's editor and text survive. (Task 3)
- Text left in the new-item box for a long time must not block every later reorder. (Task 3)

## File Structure

| File | Responsibility |
|---|---|
| `src/io/sharedDatabase.js` (new) | Change detection, reload, save with rollback. No Electron import. |
| `src/io/ipcHandlers.js` | Routes mutations through `save()`; handles deleted boards and items; sends events. |
| `src/io/windowRepository.js` | Moved from `src/`, otherwise unchanged. |
| `src/background.js` | Focus check; startup error. |
| `src/preload.js` | Exposes the two events. |
| `src/store/modules/reload.js` (new) | Pending reload, busy tracking, refresh. |
| `src/components/**` | Report typing and dragging; keep text when a save fails. |
| `tests/unit/electronStub.js` (new) | Stand-in for `electron` in specs. |

---

### Task 1: `src/io/` folder and shared database module

**Files:**
- Move: `src/ipcHandlers.js` and `src/windowRepository.js` to `src/io/`
- Modify: `src/background.js` (its two imports), `src/repositories/boardsRepository.js` (path in its header comment), `CLAUDE.md` (paths)
- Create: `src/io/sharedDatabase.js`
- Test: `tests/unit/sharedDatabase.spec.js`

**Interfaces:**
- Produces:
  - `FILE_UNAVAILABLE = 'BACKLOG_FILE_UNAVAILABLE'`. File errors are `Error`s whose `message` starts with this code (Electron only passes `message` over IPC).
  - `openSharedDatabase(filePath, createDefaults: () => object) → { db, refresh, save }`; `db` is one lowdb instance for the app's lifetime.
  - `refresh(): boolean`: `true` if it reloaded; throws a file error and keeps memory if the file is unavailable.
  - `save(fn, { cancelIfChanged = false, onReload } = {})`: returns `fn()`'s result.

- [ ] **Step 1: Move the existing files**

Use `git mv`, update the references listed above, and change nothing else. In `CLAUDE.md`, also say that main-process file and database code lives in `src/io/`.

Run: `grep -rnE "(src|\./)/?(ipcHandlers|windowRepository)" src CLAUDE.md`
Expected: no output

Run: `npx vue-cli-service lint --no-fix`
Expected: only the existing errors in `src/background.js`

Commit alone with "Move main-process file code to src/io"

- [ ] **Step 2: Write the failing tests**

Each test uses a fresh `fs.mkdtempSync` folder. `createDefaults` returns `{ activeBoard: 'default', boards: [{ id: 'default', items: [] }], syncQueue: [] }`. `edit(fn)` parses the file, applies `fn` and writes it back, standing in for the other computer. `add(id)` is `() => db.get('boards[0].items').push({ id }).write()`.

| Test | Assertions |
|---|---|
| creates defaults on first launch | file parses to the defaults |
| fills missing top-level keys on open and after reload | `syncQueue` equals `[]` for a file without it |
| refresh returns false when unchanged, including after our own save | `refresh()` is `false` |
| refresh loads an outside change | `true`, and `db` has the new item |
| detects a same-size edit with the original mtime restored (`fs.utimesSync`) | `refresh()` is `true` |
| save keeps the outside change and ours | after `edit` adds `other`, `save(add('mine'))` leaves ids `['other', 'mine']` in the file; `onReload` called once |
| cancelIfChanged skips fn after an outside change | `fn` not called, returns `undefined`, `onReload` called, file text unchanged |
| cancelIfChanged runs fn when unchanged | item saved |
| several `.write()` calls in one save hit the disk once, after fn | file text is unchanged when read inside `fn` |
| a throwing fn rolls memory back | same error rethrown; `db` and file unchanged |
| a failed disk write rolls memory back | file made read-only with `chmodSync(0o444)` (skip as root); message contains `FILE_UNAVAILABLE`; restore the mode, retry, item present exactly once |
| saves through a symlink | link is still a symlink and the target has the item |

And this one in full, because it is the data-loss case:

```js
[['missing', null], ['blank', '  \n'], ['half-synced', '{"boards": ['], ['no boards', '{}'], ['null', 'null']]
  .forEach(([name, text]) => {
    it(`refuses to save when the file is ${name}, then recovers`, () => {
      const good = fs.readFileSync(file, 'utf-8');
      if (text === null) fs.unlinkSync(file); else fs.writeFileSync(file, text);
      expect(() => shared.refresh()).to.throw(FILE_UNAVAILABLE);
      expect(() => shared.save(add('mine'))).to.throw(FILE_UNAVAILABLE);
      expect(fs.existsSync(file) ? fs.readFileSync(file, 'utf-8') : null).to.equal(text);
      expect(shared.db.get('boards[0].items').value()).to.eql([]);
      fs.writeFileSync(file, good);
      shared.save(add('mine'));
      expect(shared.db.get('boards[0].items').value()).to.eql([{ id: 'mine' }]);
    });
  });
```

Opening: a blank file, invalid JSON, a non-object, and a dangling symlink each throw `FILE_UNAVAILABLE` and leave the path as it was. `{}` opens and gets the defaults.

- [ ] **Step 3: Run to verify failure**

Run: `npm run test:unit -- tests/unit/sharedDatabase.spec.js`
Expected: FAIL, cannot resolve `@/io/sharedDatabase`

- [ ] **Step 4: Implement `src/io/sharedDatabase.js`**

- Pass lowdb a custom adapter: `read()` returns the opened state; `write(state)` only marks the database dirty during `save()`, and otherwise writes immediately. Serialize like lowdb: `JSON.stringify(state, null, 2)`.
- "First launch" means `fs.lstatSync` reports nothing at the path. `existsSync` is wrong here: it is also false for a dangling symlink.
- Update `lastText` only after a valid read or a successful write. After a reload, use `db.setState`, then fill missing top-level keys in memory from a fresh `createDefaults()`.
- `save` order: read and compare; reload and call `onReload` if different; return early if cancelled; run `fn`; write once if dirty. If `fn` or the write throws, restore memory from `lastText`. If the write threw, also try once to write `lastText` back, ignoring failure, because an in-place write may have truncated the file.

- [ ] **Step 5: Run to verify the tests pass** (same command). Expected: PASS

- [ ] **Step 6: Commit** `src/io/sharedDatabase.js tests/unit/sharedDatabase.spec.js` with "Add shared database that detects outside changes"

---

### Task 2: Route every save through the shared database

**Files:**
- Create: `tests/unit/electronStub.js`
- Modify: `vue.config.js`, `src/io/ipcHandlers.js`, `src/background.js`, `src/preload.js`, `src/i18n/en.json`
- Test: `tests/unit/ipcHandlers.spec.js`

**Interfaces:**
- Consumes: Task 1's exports.
- Produces:
  - `BOARD_MISSING = 'BACKLOG_BOARD_MISSING'`, exported from `src/io/ipcHandlers.js`; used as the error message.
  - `checkForOutsideChanges(webContents): void`, exported from `src/io/ipcHandlers.js`.
  - Events `db:reloaded` (no payload) and `db:saveFailed` (payload: one of the two codes).
  - `window.electronAPI.db.events.onReloaded(cb)` and `.onSaveFailed(cb)`; `onSaveFailed` passes only the code.
  - Channel names and arguments are unchanged.

- [ ] **Step 1: Add the test stand-in**

In `vue.config.js`, when `process.env.NODE_ENV === 'test'`, set `configureWebpack` to alias `electron$` to `tests/unit/electronStub.js`; otherwise keep `{}`. The stub exports `handlers = {}`, `ipcMain` (`handle` stores the function in `handlers`, `on` does nothing) and `shell = {}`.

- [ ] **Step 2: Write the failing tests**

Call `handlers[channel](event, ...args)` with `event = { sender: { send(...args) { sent.push(args); } } }`. The seed file has board `a` with items `1, 2, 3` and board `b` with none.

| Test | Assertions |
|---|---|
| outside changes survive each kind of save | for `addItemToBegin`, `addItemToEnd`, `switchIsDone`, `renameBoard`, `setActiveBoard`, `updateAppSettings`: an outside item `other` is still in the file afterwards, our change is too, and `sent` is `[['db:reloaded']]` |
| no event without an outside change | `sent` is `[]` |
| editing an item deleted elsewhere restores it | `changeItemValue('a', '2', 'text')` leaves ids `['1', '3', '2']`, with text `'text'` and `isDone: false` |
| other actions on a deleted item change nothing | `switchIsDone`, `removeItem`, `moveItemToTop`, `moveItemToBottom`, `moveItemToBoard` on missing `2`: ids stay `['1', '3']` |
| a deleted board refuses text and settings | `addItemToBegin`, `addItemToEnd`, `changeItemValue`, `renameBoard`, `duplicateBoard`, `saveItemsArray`, `switchShowDone`, `switchPrependNewItem`, `switchShowProgress` throw `BOARD_MISSING`; the last event is `['db:saveFailed', BOARD_MISSING]` |
| moving an item to a deleted board keeps it in its source | throws `BOARD_MISSING`; source ids unchanged |
| removing or activating a deleted board does nothing | no throw; `activeBoard` unchanged |
| reordering after an outside change is cancelled | `changeItemsOrder` and `changeBoardsOrder` leave the file text as the other computer wrote it |
| reordering without one still works | `changeItemsOrder('a', { oldIndex: 0, newIndex: 2 })` gives `['2', '3', '1']` |
| an unavailable file reports the failure | the handler throws; `sent` is `[['db:saveFailed', FILE_UNAVAILABLE]]` |
| checkForOutsideChanges | sends `db:reloaded` after an outside change; sends nothing and does not throw for a blank file |

- [ ] **Step 3: Run to verify failure**

Run: `npm run test:unit -- tests/unit/ipcHandlers.spec.js`
Expected: FAIL, `checkForOutsideChanges` and `BOARD_MISSING` are not exported

- [ ] **Step 4: Implement in `src/io/ipcHandlers.js`**

- `initDatabase` calls `openSharedDatabase`, merging the three existing `defaults` blocks into one `createDefaults` that returns fresh copies, and writes the defaults only if keys were missing.
- Add `handleSave(channel, fn, { cancelIfChanged } = {})`. It registers a handler that calls `save()` with an `onReload` that sends `db:reloaded`. On an error carrying either code it sends `db:saveFailed`, and it always rethrows.
- Register every mutating `db:*` channel with `handleSave`, including all settings writes, `importDbFromJSON`, `sync:addAllToSyncQueue`, `sync:addToSyncQueue`, `sync:resetQueue` and `sync:updateLastSync`. Reads keep `ipcMain.handle`. Only the two reorder channels pass `cancelIfChanged: true`.
- Add `requireBoard(boardId)`, which returns the lowdb chain or throws `new Error(BOARD_MISSING)`. Check that items exist before changing anything, including `updated`. Keep the existing `_addToSyncQueue` and `_addAllToSyncQueue` calls.

- [ ] **Step 5: Wire up `src/preload.js` and `src/background.js`**

- `win.on('focus', () => checkForOutsideChanges(win.webContents))`.
- If `initDatabase` throws an error containing `FILE_UNAVAILABLE`, call `dialog.showErrorBox('Backlog', ...)` with the `database.startup_unavailable` text from `src/i18n/en.json` followed by the file path, then `app.quit()` and return before creating the window. English only: the language setting is in the unreadable file. Rethrow anything else.
- Add to `en.json`: `"database": { "startup_unavailable": "Backlog can't read its data file, so it can't start. The file was not changed. Check that the shared folder is available and the file has finished syncing, then try again." }`

- [ ] **Step 6: Run both specs to verify they pass**

Run: `npm run test:unit -- tests/unit/ipcHandlers.spec.js` and the Task 1 command. Expected: PASS

- [ ] **Step 7: Commit** the files above with "Reload backlog.json on focus and before every save"

---

### Task 3: Refresh state in the store

**Files:**
- Create: `src/store/modules/reload.js` (registered automatically by `modules/index.js`)
- Modify: `src/store/modules/boards.js`
- Test: `tests/unit/reload.spec.js`

**Interfaces:**
- Produces (store modules are not namespaced):
  - State `reload`: `{ isPending: false, failedSaves: 0, busy: {} }`; `busy` maps a source name to `true` or `{ boardId, itemId }`.
  - Mutations `SET_RELOAD_PENDING(bool)`, `ADD_FAILED_SAVE()`, `SET_BUSY({ source, value })`; a falsy `value` removes the source.
  - Getter `canRefresh`: pending and nothing busy.
  - Action `refreshFromDatabase(currentBoardId) → Promise<boardId | undefined>`: the board to show.

- [ ] **Step 1: Write the failing tests**

Build a new `Vuex.Store` per test from the default exports of the `boards`, `settings`, `cloud` and `reload` modules, cloning their state. Stub `window.electronAPI.db` with in-memory boards and record calls.

| Test | Assertions |
|---|---|
| canRefresh | false when not pending; true when pending; false while any source is busy; true once it clears |
| refresh updates everything | `boardsList`, `boardItems`, `rawBoards` and `settings.darkTheme` match the stub; `isPending` is false |
| refresh stays on the current board | the file's `activeBoard` is `b`, current is `a`: resolves `'a'`, and `activeBoard.id` is `'a'` |
| refresh opens the first board if the current one was deleted | resolves the first board's id |
| refresh never writes | no mutating stub method called |
| deleted board while busy stays on screen | resolves the current id, `activeBoard` unchanged, `isPending` true |
| an item being edited survives its deletion | busy `{ boardId: 'a', itemId: '2' }`, database has `1, 3`: `fetchBoardItems('a')` gives `['1', '2', '3']`, and `refreshFromDatabase` leaves `isPending` true |
| it is not added to another board | `fetchBoardItems('b')` with the same busy value does not contain `2` |
| a move during a pending reload is cancelled | `itemsOrderChanged` and `changeBoardsOrder` do not call the database, and the lists are refreshed |
| typed new-item text does not block later moves | busy `newItem: true` and pending: the first move is cancelled, the second reaches the database |

- [ ] **Step 2: Run to verify failure**

Run: `npm run test:unit -- tests/unit/reload.spec.js`
Expected: FAIL, cannot resolve `@/store/modules/reload`

- [ ] **Step 3: Implement**

- `refreshFromDatabase`: clear `isPending` first, so a reload arriving midway is not lost. Dispatch `fetchSettings`, `fetchBoards`, `fetchRawBoards`, then commit `SET_ACTIVE_BOARD` with `{ id }` and dispatch `fetchBoardItems`. Do not dispatch `setActiveBoard`, which writes. Afterwards set `isPending` back to true if the current board is missing while something is busy, or if an edited item had to be kept. With no boards left, resolve `undefined`.
- `fetchBoardItems`: put back any edited item of that board that is missing from the fetched list, using its entry in `state.boardItems`, at its old index.
- `itemsOrderChanged` and `changeBoardsOrder`: if `isPending`, dispatch `refreshFromDatabase` with the current board id and return without saving.

- [ ] **Step 4: Run to verify the tests pass** (same command). Expected: PASS

- [ ] **Step 5: Commit** the three files with "Add refresh state for outside changes"

---

### Task 4: Connect the screens

**Files:**
- Modify: `src/components/MainPage.vue`, `src/components/board/BoardContent.vue`, `src/components/board/NewItemInput.vue`, `src/components/board/item/BoardItem.vue`, `src/components/board/boardSettingsBar/ShowDoneButton.vue`, `src/components/board/boardSettingsBar/ShowProgressBtn.vue`, `src/components/menu/Menu.vue`, `src/components/menu/MenuMoreBtn.vue`, `src/i18n/*.json`, `CLAUDE.md`
- Test: `tests/unit/keepText.spec.js`

**Interfaces:**
- Consumes: Task 2's events and codes; Task 3's store members.
- Produces: `NewItemInput.methods.submitNewItem(): Promise<void>`; `BoardItem.methods.saveAndClose(): Promise<void>`, which replaces `saveItem`.

- [ ] **Step 1: Write the failing tests**

Call the methods with `.call(fakeThis)`, using a fake `$store.dispatch`, `$Message`, `$t`, `$emit` and `$nextTick`.

- `submitNewItem` with a rejected `addItem`: `newItem` keeps its text, no success message, `isSubmittingNewItem` ends false.
- `submitNewItem` with a resolved one: `newItem` is `''`, one success message, `itemAdded` emitted.
- `submitNewItem` called twice before the first resolves: `addItem` dispatched once.
- `saveAndClose` with a rejected `changeItemVal`: `turnOffEditing` not called, `draftText` unchanged.
- `saveAndClose` with a resolved one: `changeItemVal`, then `fetchBoardItems`, then `turnOffEditing`.
- `saveAndClose` with blank text: closes without saving, as today.

- [ ] **Step 2: Run to verify failure**

Run: `npm run test:unit -- tests/unit/keepText.spec.js`
Expected: FAIL, text is cleared and `saveAndClose` is undefined

- [ ] **Step 3: Keep text when a save fails**

- `NewItemInput`: clear the text only after `addItem` resolves. Submit only from `@keyup.enter`; the form's `submit.prevent` keeps no handler, because today Enter fires both.
- `BoardItem`: the OK button, Enter and the shortcut all call only `saveAndClose()`.
- `BoardItem.removeItem` and `MenuMoreBtn.remove`: show success and continue only after the save resolves.
- These methods catch the rejection silently; `MainPage` shows the message.

- [ ] **Step 4: Report typing and dragging with `SET_BUSY`**

- `NewItemInput`: source `newItem`, `true` while the text is not empty.
- `BoardItem`: source `item:<itemId>`, value `{ boardId, itemId }` while `isEditing`.
- `BoardContent` and `Menu`: sources `dragItems` and `dragBoards`, from draggable's `@start` and `@end`.
- All four clear their source in `beforeDestroy`.

- [ ] **Step 5: Refresh from `MainPage`**

- At the start of `created`, register `onReloaded` (commit `SET_RELOAD_PENDING` true) and `onSaveFailed` (commit `ADD_FAILED_SAVE`, then `$Message.error` with the text for the code).
- Watch "startup finished and `canRefresh`". When true, dispatch `refreshFromDatabase($route.params.boardId)`, set `$i18n.locale` from settings when a language is set, and `$router.replace` only if the returned board differs from the route.
- Checkboxes and switches flip before the save, so key the ones in `BoardItem`, `ShowDoneButton`, `ShowProgressBtn` and `NewItemInput` on `failedSaves`, which redraws them with the real value after a failure.

- [ ] **Step 6: Add the messages under `database` in every language file**

| File | `file_unavailable` | `board_missing` |
|---|---|---|
| en | Not saved: the backlog file is missing, unreadable or can't be written. Try again in a moment. | Not saved: this board was deleted on another computer. |
| pl | Nie zapisano: pliku z danymi brakuje albo nie można go odczytać lub zapisać. Spróbuj ponownie za chwilę. | Nie zapisano: ta tablica została usunięta na innym komputerze. |
| pt-BR | Não foi salvo: o arquivo de dados não existe ou não pode ser lido ou gravado. Tente novamente em instantes. | Não foi salvo: este board foi excluído em outro computador. |
| hr | Nije spremljeno: datoteka s podacima nedostaje ili se ne može čitati ili zapisati. Pokušajte ponovno za trenutak. | Nije spremljeno: ova ploča je izbrisana na drugom računalu. |
| zh | 未保存：数据文件缺失、无法读取或无法写入。请稍后重试。 | 未保存：此面板已在另一台电脑上删除。 |

Also add `startup_unavailable` to the other four, translated from the English text in Task 2.

- [ ] **Step 7: Update `CLAUDE.md`**

Replace the statement that external edits are not seen. Say that mutating channels must be registered with `handleSave`, and that specs importing `electron` get `tests/unit/electronStub.js`.

- [ ] **Step 8: Run all four new specs and lint**

Run each spec by path, then `npx vue-cli-service lint --no-fix`.
Expected: PASS; no lint errors beyond the existing ones in `src/background.js`.

- [ ] **Step 9: Check in the real app with throwaway data**

The Electron binary is not correctly installed on this machine; `node node_modules/electron/install.js` should repair it. Start with `XDG_CONFIG_HOME=$(mktemp -d) npm run serve`. Before editing anything, confirm that the database location in Settings is inside that folder. Then make its `backlog.json` a symlink to a file elsewhere and restart.

1. Edit the file outside the app, then focus the window: the change appears and the board stays selected.
2. With the window focused, edit the file from a delayed command (`sleep 5; ...`), then tick an item: both changes are in the file.
3. Start editing an item, switch away, delete it in the file, return and save: the text is kept and the item is back.
4. Blank the file, then add an item: an error shows, the text stays, and the file stays blank. Restore it and press Enter: the item is added once.
5. Focus the window by dragging an item after an outside change: the move is cancelled.
6. The file is still a symlink.

- [ ] **Step 10: Commit** the files above with "Refresh the screen after outside changes and keep unsaved text"
