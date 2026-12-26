# UI cleanup and theme choice

Status: approved 2026-12-26.

## Intent

Remove controls that do nothing useful, and let the app follow the desktop's theme by default.

## Design

- **Theme**: in General Settings, `Theme : [Light] [Dark] [System]` replaces the Dark Mode checkbox.
  Three buttons with rounded borders, the selected one highlighted. Icons: full sun (Light),
  empty sun (Dark), half-full sun (System), drawn as one set.
- System is the default and follows the desktop live. The choice is saved in `backlog.json`, so it is
  shared between computers, but each one follows its own desktop.
- A light or dark choice saved by the old checkbox (`darkTheme`) is kept. Without one: System.
- Labels are translated in the five languages.
- **Cloud**: every state of the cloud icon is removed from the menu. The sync code stays.
- **Updates**: the settings section is removed, with the code only it used and the update popup,
  which was never shown.

## Approaches

- Chosen: detect the desktop theme in the renderer with `matchMedia('(prefers-color-scheme: dark)')`.
- Rejected: `nativeTheme` in the main process, which needs more IPC code for the same result.

## Constraints

- Colors come from the variables of `default-theme.less`.
- After a failed save, the control shows the saved value.
- Unit and e2e tests are updated; the result is checked in screenshots of both themes.

## Non-goals

Removing cloud sync itself.
