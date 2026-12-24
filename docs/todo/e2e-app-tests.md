# More checks that drive the real app

Status: to do. `npm run test:e2e` covers the basic operations; see "Trying changes in
the real app" in `CLAUDE.md`.

## Scenarios to add

In `tests/e2e/`, with `withApp`, data protection first:

- the current board stays selected after an outside change
- an outside change and our own save are both kept
- editing an item that was deleted or ticked elsewhere
- adding an item to a board that was deleted elsewhere
- blank file: error, text kept, and a retry adds the item once
- a drag is cancelled when the list changes mid-drag
- startup with a dangling symlink or a blank file. `withApp` cannot start this way yet:
  it always writes a valid file.

## Not covered

Real switching between windows. Returning to the window is simulated by emitting
`focus` in the main process.
