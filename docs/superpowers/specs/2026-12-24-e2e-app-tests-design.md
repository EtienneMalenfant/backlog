# Driving the real app for tests

## Intent

Claude needs a dependable way to try its own work in the real Electron app while
implementing. Étienne works over a remote connection and RDP is not always open, so
it must not need the desktop. Automated checks of the basic operations are a bonus
built on the same base.

## Goals

- A launcher that short scripts use to open the app with chosen data, act as a user,
  read the saved file and take screenshots.
- `npm run test:e2e`: a small set of permanent checks.
- The real backlog can never be opened by a test.

## Non-goals

- Controlling one open app step by step. It can be added later on the same launcher.
- Real switching between windows, which stays a manual check. Returning to the window
  is simulated.
- Running on macOS or Windows, or in CI.
- The packaged installer, and cloud sync.

## Approaches

- **A. Short scripts on a shared launcher, with Playwright (picked by Étienne).**
  Repeatable, and a useful script becomes a permanent check almost as is. Each run
  restarts the app.
- **B. An app that stays open, driven one command at a time.** Better for exploring,
  but more to build, with a risk of forgotten copies and old code.
- **C. A ready-made browser-control tool.** Less to build, but it cannot reach the
  Electron side (window focus, file dialogs).

## What the throwaway test showed

Run on 2026-12-24 with Electron 19.1.9 and Xvfb, without a desktop. Three copies at
once each passed: show a board, add, edit, tick, drag, outside change on focus, replace
a file dialog, switch boards, screenshot, close. About 6 seconds per run.

- Playwright 1.58.2 works. 1.66.1 does not: it calls `process.getBuiltinModule`, which
  Electron 19's Node 16 lacks. Versions between them were not tried.
- Do not pass `executablePath`: Playwright then skips its startup hook. Without it,
  Playwright uses the project's Electron.
- `electron:build --skipElectronBuild --dest <folder>` builds without packaging, in
  about 36 seconds. The folder must be inside the project, or the app does not find
  its modules.

## Behaviour

- **Screen:** always a private virtual one (Xvfb), even when a desktop is open, so tests
  never take over the desktop. If Xvfb is missing, say how to install it.
- **Build:** production build in its own folder under `dist_electron/`, separate from
  the ones `serve` and `build` use. Rebuilt when anything that goes into it has changed,
  so tests never run on old code. A failed build stops the run.
- **Data:** each launch gets a new temporary folder, with `backlog.json` as a symlink to
  a file beside it, as on Étienne's computers. `XDG_CONFIG_HOME` points there. The
  launcher refuses to start on anything but Linux, where that variable has no effect,
  and closes the app at once if `userData` is outside the temporary folder.
- **Outside world:** file dialogs and opening links are replaced, so nothing waits for
  an answer or opens a browser.
- **Errors:** an uncaught error in the page or the main process fails the run.
- **Cleanup:** the app, virtual screen and temporary data are gone after every run,
  including a failed or interrupted one. A failure keeps a screenshot and the app's
  output, and prints where they are.
- **Time:** every wait has a limit. At most three copies run at once.

## Permanent checks

1. Add an item.
2. Edit an item.
3. Tick an item.
4. Delete an item.
5. Reorder items by dragging.
6. Create a board and switch between boards.
7. A drag is cancelled when the list changed outside, and the order on screen is right.
8. Enter in an item editor does not add leftover new-item text.

Each one checks both the screen and the saved file. The other scenarios in
`docs/todo/e2e-app-tests.md` stay there for later.

## Also changed

- `@playwright/test` as a dev dependency, pinned to exactly 1.58.2.
- `CLAUDE.md`: how to run the checks and write a throwaway script, and to try
  user-visible changes in the real app before calling them done.
- `tests/unit/electron.spec.js`, the unused Spectron leftover, is removed.
- `docs/todo/e2e-app-tests.md` keeps only what remains.

## Left to the builder

File layout under `tests/e2e/`, launcher function names, and how a changed source is
detected.
