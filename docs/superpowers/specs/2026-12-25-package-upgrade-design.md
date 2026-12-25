# Package upgrade: design

Approved by Étienne on 2026-12-25. Branch: `refactor/update-nodes-packages-2026-12`.

## Intent

Bring every package to its latest version, and leave abandoned packages behind so that later upgrades stay small.
An earlier attempt (`origin/vue3-migratrion-v1`) failed: it changed Vue, Electron, the build tools and the UI kit
in one go, and kept packages that only work with Vue 2.

## Goals

- Every remaining package is at its latest version, or the reason why not is written down.
- The app behaves and looks as it does today. Small visual differences from the new UI kit are acceptable.
- Existing `backlog.json` and `window.json` files keep working, in the same format.
- Each stage ends with a working app, all tests passing, and a commit.

## Non-goals

- New features, a redesign, TypeScript, Pinia, or rewriting components to the Composition API.
- Fixing or testing the cloud backend, which is not in this repository.

## Anti-goals

- A stage that leaves the app broken "until the next one".
- Weakening or removing a test to make an upgrade pass. Tests may be adapted to new library APIs only.

## Constraints

- Node 24 for development (`electron-context-menu` 5 requires it). The README and CLAUDE.md must say so.
- Only Linux can be tested here. Étienne checks the Windows and Mac builds.
- `backlog.json` may be shared with another computer: reload, single write and rollback must keep working.
- `contextIsolation` stays on and `nodeIntegration` off.

## Approaches

1. **Staged, on one branch (picked).** Each failure has one possible cause. Costs some temporary work, such as
   running Vue 2 on Vite 7 for one stage.
2. **One shot.** Less temporary work, but when something breaks nothing tells which upgrade caused it.
   This is how the earlier attempt failed.
3. **Stay on Vue 2.** Least risk, but Vue 2 and the packages tied to it are abandoned.

## Stages

Baseline: 145 unit tests (without the broken `example.spec.js`) and 36 end-to-end tests pass.

1. **Safety net.** End-to-end tests for modals, settings, shortcuts, emoji, search, dark mode and import/export,
   with reference screenshots. Remove `emoji-js`, `sillyname`, `chai-as-promised` and `dayjs`, which nothing imports,
   and the leftover `example.spec.js`.
2. **Build tools.** Vue CLI and `vue-cli-plugin-electron-builder` (last released in 2022) become electron-vite with
   Vite 7, the newest supported by `@vitejs/plugin-vue2`. Mocha becomes Vitest; ESLint 10; latest electron-builder.
   The end-to-end build helper follows.
3. **Electron 19 to 45**, with the latest Playwright. The preload script is sandboxed by default since Electron 20 and
   cannot use `fs`, so file import and export move to the main process.
4. **Vue 3.** Vue, vue-router, Vuex 4, vue-i18n and View UI Plus (the successor of iView) together, as they depend on
   each other. Replace `vue-shortkey`, `vue-textarea-autosize`, and other Vue 2-only packages. Then Vite 8.
5. **Data and the rest.** `lowdb` 8, `jsondiffpatch`, `markdown-it`, `animate.css` and the remaining packages.
   Replace the deprecated `shortid`; existing item ids stay valid.

## Left to the builder

- Replacements for Vue 2-only packages: a maintained package, or a small local one when the need is small.
- The order of work inside a stage, and the exact versions at the time of installing.
- Data location: the app must keep using the same `userData` folder, and the production page must keep loading
  without losing anything stored in it (cloud token, if kept in `localStorage`).
