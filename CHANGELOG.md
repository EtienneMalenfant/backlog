# Changelog

## Next release

### New Features
- The theme can be light, dark or the same as the system, which is the default

### Improvements
- Changes made on another computer sharing the same backlog file now show up without a restart and are no longer overwritten
- Clearer settings window, with the general settings first and even spacing
- Removed the cloud button and the updates section, which did not work

### Fixes
- Items dragged while some are hidden or filtered out now land where they were dropped
- The last used emoji are remembered, and the emoji list follows the arrow keys
- The window to rename a board keeps the focus when its board opens behind it

### Technical
- Migrated to Electron 45, which needs Windows 10 or macOS 13 at least
- Migrated to Vue 3 and updated all packages

## 2.0.1

## Improvements
- Improved item style while editing
- Improved multi-lines item style

## Technical
- Disabled node integration
- Enabled context isolation
- Migrated to Electron 19

## 2.0.0

### New Features
- Dark mode
- Drag items to reorder

### Improvements
- Changed edit item confirmation key binding

### Fixes
- Move item to top or bottom made them disappear

### Technical
- Updated some packages (Electron, latest Vue 2.7)
- Modernized CommonJS require to ES6 imports

## 2.0.0-BETA-5.1

### New Features
- New UI
- Configurable keybindings
- Search items
- Emoji support
