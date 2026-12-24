# Live reload of backlog.json

## Intent

Backlog is used on two computers, one at a time, sharing one `backlog.json`
through a symlink. The app reads the file only at startup and rewrites all of it
on every change, so an app left open overwrites the other computer's changes with
old data. Changes from the other computer must show up without a restart and must
never be overwritten by stale memory.

## Goals

- Reload when the window gains focus, if the file changed.
- Before every save, reload if the file changed, then apply the change to the
  latest data.

## Non-goals

- Periodic polling or file watching: the computers are never used at the same time.
- Resolving conflicts created by a file-sync service when both computers saved
  before the file synced.
- Changing cloud sync.

## Approaches

- **Reload on focus only.** Simplest, but a file that changes after focus is still
  overwritten by the next save.
- **Check on focus and before every save (picked).** Closes that gap with no
  background work. A change arriving while the window stays focused shows up at the
  next save or focus.
- **Also check continuously** (2-second polling or system file notifications).
  Rejected by Étienne: not needed when only one computer is used at a time.

## How the versions are combined

Each user action is saved immediately, so memory never holds a backlog of unsaved
changes. The file is the base, and the single action being made is applied on top.
Everything the other computer did is kept. If both computers edited the same item,
the latest save wins for that item. No general JSON merge is needed.

## Behaviour

- **Change detection:** compare the file's content with what the app last read or
  wrote. Do not rely on modification time, which sync tools may preserve.
- **Refresh:** a reload updates boards, items, search data and settings (theme and
  language included). The current board stays selected even if the file names
  another active board. If it was deleted, the first board opens.
- **Typing or dragging:** the screen refresh waits until the edit, new-item text or
  drag is finished. The save itself still uses the latest data.
- **Edited item deleted elsewhere:** saving the edit adds it back at the end of the
  board, with the same id.
- **Other actions on a deleted item** (tick, move, delete): do nothing but refresh.
- **Board deleted elsewhere:** saving text into it shows an error, and the text
  stays on screen.
- **Reordering items or boards:** these use positions, so if the file changed since
  the last refresh, cancel the move and refresh.
- **File missing, blank or invalid:** keep the data in memory and check again at the
  next focus or save. Refuse to save and show an error; typed text is kept. Never
  create or overwrite the file in this state. First launch with no file still
  creates the defaults.

## Constraints

- lowdb's own `read()` creates a missing file and treats a blank one as empty data,
  so it cannot be used directly for reloads.
- Write in place. An atomic rename would replace the symlink with a regular file.
- The check and the save run synchronously together in the main process, once per
  user action.
- Error messages go through i18n in every language file.
- Cover detection, combining and bad-file handling with unit tests, run by path.

## Left to the builder

Module layout, IPC names, and how components signal that typing or dragging is in
progress.
