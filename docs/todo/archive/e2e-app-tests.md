# App tests that drive the real Electron app

Status: completed on 2026-12-24. See "Trying changes in the real app" in `CLAUDE.md`.

## Why

The unit specs never start Electron. Driving the real app during the live reload
work found two bugs they had missed: a wrong order on screen after a cancelled
drag, and Enter in an item editor also adding leftover new-item text. That was done
with a throwaway script, which took a lot of setup.

## What

- One command, such as `npm run test:e2e`, that builds the app fresh, runs the
  checks and cleans up after itself.
- Playwright to drive the app (new dev dependency). Its Electron support is
  experimental: first confirm that it works with Electron 19.
- Temporary data for every run, with `backlog.json` as a symlink. Stop if `userData`
  is not inside the temporary folder: tests must never open the real backlog.
- About 10 to 15 scenarios, data protection first:
  - an outside change appears on focus, and the current board stays selected
  - an outside change and our own save are both kept
  - editing an item that was deleted or ticked elsewhere
  - adding an item to a board that was deleted elsewhere
  - blank file: error, text kept, and a retry adds the item once
  - a drag is cancelled when the list changed, including mid-drag
  - Enter in an item editor does not add leftover new-item text
  - launching leaves the file untouched
  - startup with a dangling symlink or a blank file
- A short note in `CLAUDE.md` on how to run them.

## Learned from the throwaway script

- Electron 19 needs a display on Linux: `--ozone-platform=headless` crashes. Use the
  desktop, a nested Xephyr window, or Xvfb (not installed here, not tried yet).
- Setting `XDG_CONFIG_HOME` moves `userData` to `<that folder>/Backlog`.
- `vue-cli-service electron:serve --headless` builds and serves without launching
  Electron. It did not rebuild the main process after changes, so restart it before
  testing, or the tests run on old code.
- Launch `dist_electron` with `WEBPACK_DEV_SERVER_URL` set, and `IS_TEST=1` to keep the
  dev tools closed.
- Window focus was simulated with `win.emit('focus')` in the main process. Real window
  switching still needs a test.
- Seed data needs `appSettings.keyBindings`; otherwise the first launch adds them and
  writes to the file.
- With six copies of the app running at once, two groups of checks timed out. Two or
  three at a time was fine.
