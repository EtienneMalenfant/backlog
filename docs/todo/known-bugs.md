# Known bugs

Found on 2026-12-25 during the package upgrade, and not fixed there. All of them except
the first two were already in the app before the upgrade.

"Seen" means reproduced in the running app; "read" means found in the code only.

## Since the upgrade

### Technical text before export and import errors (seen for export)

A failed export shows `Error invoking remote method 'file:write': Error: ENOENT…` instead
of `ENOENT…`. A file that cannot be read on import should get the same prefix (read).

- Where: `createBackup` and `importBackup` in `SettingsModal.vue`, which show `err.message`.
- Fix: remove the `Error invoking remote method '…': Error: ` prefix before showing it.

### On Wayland, the window does not reopen where it was (read)

Apps cannot choose their position on Wayland, so only the size is restored. The position
is still saved on every move, so the stored one may be overwritten by a wrong one.

- Where: `src/background.js`. Electron uses Wayland natively since version 38.
- Decision to make: accept it, or force X11 with the `ozone-platform=x11` switch, which
  gives up native Wayland.

## Boards and items

### An item cannot be dragged to another board (seen)

Dropping an item being edited on a board of the menu does nothing.

- Where: the `dragstart` and `drop` listeners in `Menu.vue`. `dragover` is never cancelled,
  so the browser never sends `drop`.
- Also: only an item being edited is `draggable`; the others are moved by sortablejs, which
  does not send these events.

### Errors when the last board is deleted (seen), or with no boards (read)

- Where: `setFirstBoardAsActiveBoard` in `src/store/modules/boards.js` reads the `id` of a
  first board that does not exist.
- Decision to make: refuse to delete the last board, or create the default one again.

### The search icon can show old results (read)

Opening the search with its icon does not reload the boards, so recent changes can be
missing. The keyboard shortcut does reload them.

- Where: `showFindItemModal` in `MenuTitleRow.vue`; compare with `GlobalKeyBindings.vue`,
  which also dispatches `fetchRawBoards`.

### Middle-clicking a link in an item opens a new app window (seen)

It should open in the browser, as a normal click does.

- Where: `src/background.js` has no `setWindowOpenHandler`.
- Fix: refuse new windows and send http(s) links to `shell.openExternal`. A `will-navigate`
  guard would also keep the app's own window from leaving the app.

## Texts

### Two translation keys do not exist (read)

The key itself is shown instead of the text, in every language.

| Used | In the language files |
|---|---|
| `modals.invalid_keys_combination` (`KeyBinding.vue`) | `modals.invalid_key_combination` |
| `modals.resetConfirm` (`KeyMapModal.vue`) | `modals.reset_confirm` |

- Fix: correct the two keys in the components.

### Importing JSON that is not a backup shows a raw error (seen)

A file without `boards` shows the text of a `TypeError`. The data is not changed.

- Where: `importBackup` in `SettingsModal.vue`.
- Fix: check the file, and show a translated message.

## Cloud sync

### Moving an item to the top or bottom is not recorded (read)

The change never reaches `syncQueue`, so it would not be synced.

- Where: `boardsMoveItemToTop` and `boardsMoveItemToBottom` in `src/io/ipcHandlers.js`
  change the list before `changeBoard` copies it, so it sees no reordering.
- Fix: work on a copy of the items, as `boardsMoveItemToBoard` does.
