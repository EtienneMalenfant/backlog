'use strict';

import fs from 'fs';
import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import lodashId from 'lodash-id';
import shortid from 'shortid';
import { create as createDiffPatcher } from 'jsondiffpatch/with-text-diffs';
import { openSharedDatabase, FILE_UNAVAILABLE } from './sharedDatabase';

// Error message when saving into a board that no longer exists.
export const BOARD_MISSING = 'BACKLOG_BOARD_MISSING';

const jsDiff = createDiffPatcher({
  objectHash: (obj) => obj.id,
});

// ─── Default data structures ───────────────────────────────────────────────────

const defaultKeyBindings = {
  acceptItemChange: { mac: ['meta', 'enter'], win: ['ctrl', 'enter'] },
  addNewBoard:      { win: ['ctrl', 'shift', 'n'], mac: ['meta', 'shift', 'n'] },
  cancelItemChange: { mac: ['esc'], win: ['esc'] },
  filterItemsFocus: { mac: ['meta', 'f'], win: ['ctrl', 'f'] },
  newItemFocus:     { mac: ['meta', 'n'], win: ['ctrl', 'n'] },
  nextTab:          { win: ['ctrl', 'shift', '}'], mac: ['meta', 'shift', ']'] },
  prevTab:          { win: ['ctrl', 'shift', '{'], mac: ['meta', 'shift', '['] },
  showEmoji:        { readonly: true, mac: ['meta', 'e'], win: ['ctrl', 'e'] },
  showFindItem:     { mac: ['meta', 'shift', 'f'], win: ['ctrl', 'shift', 'f'] },
  showKeymap:       { win: ['ctrl', 'k'], mac: ['meta', 'k'] },
};

function defaultBoard() {
  return {
    id: 'default',
    items: [],
    label: 'Default board',
    prependNewItem: false,
    showDone: false,
    showProgress: false,
  };
}

// The database keeps references to what it is given, so it must never get the original.
function copyDefaultKeyBindings() {
  return JSON.parse(JSON.stringify(defaultKeyBindings));
}

function createDefaults() {
  return {
    activeBoard: 'default',
    boards: [defaultBoard()],
    appSettings: {
      itemCreationDate: true,
      keyBindings: copyDefaultKeyBindings(),
      prependNewItems: true,
      showUpdates: true,
      token: '',
      username: '',
      wasImported: false,
      language: 'en',
    },
    syncQueue: [],
  };
}

// ─── Database initialisation (called once from background.js) ──────────────────

let shared;
let db;

export function initDatabase(userDataPath) {
  shared = openSharedDatabase(userDataPath, createDefaults);
  db = shared.db;
  db._.mixin(lodashId);
}

// ─── Outside changes (made to the file by another computer) ────────────────────

function sendReloaded(webContents) {
  webContents.send('db:reloaded');
}

function errorCode(error) {
  return [FILE_UNAVAILABLE, BOARD_MISSING].find((code) => error.message.startsWith(code));
}

export function checkForOutsideChanges(webContents) {
  try {
    if (shared.refresh()) sendReloaded(webContents);
  } catch (error) {
    // An unavailable file is checked again at the next focus or save.
    if (errorCode(error) !== FILE_UNAVAILABLE) throw error;
  }
}

// Registers a channel that changes the database. fn must be synchronous.
function handleSave(channel, fn, { cancelIfChanged } = {}) {
  ipcMain.handle(channel, (event, ...args) => {
    try {
      return shared.save(() => fn(...args), {
        cancelIfChanged,
        onReload: () => sendReloaded(event.sender),
      });
    } catch (error) {
      const code = errorCode(error);
      if (code) event.sender.send('db:saveFailed', code);
      throw error;
    }
  });
}

// ─── Internal helpers: boards and items deleted by another computer ────────────

function boardExists(boardId) {
  return db.get('boards').some({ id: boardId }).value();
}

function requireBoard(boardId) {
  if (!boardExists(boardId)) throw new Error(BOARD_MISSING);
  return db.get('boards').find({ id: boardId });
}

// False too when the whole board is gone.
function itemExists(boardId, itemId) {
  return db.get('boards').find({ id: boardId }).get('items').some({ id: itemId }).value();
}

// ─── Internal helper: sync queue ───────────────────────────────────────────────

function _isSync() {
  if (!db.get('appSettings.token').value()) return false;
  return !!db.get('appSettings.token').value().length && !!db.get('appSettings.username').value();
}

function _addAllToSyncQueue() {
  if (!_isSync()) return;
  return db.get('syncQueue').push('all').write();
}

function _addToSyncQueue(oldBoardVal, newBoardVal) {
  if (!_isSync()) return;
  const delta = jsDiff.diff(oldBoardVal, newBoardVal);
  if (delta) {
    return db.get('syncQueue').push({
      boardId: oldBoardVal.id,
      updated: new Date(),
      delta,
    }).write();
  }
}

// ─── Boards repository (main-process) ──────────────────────────────────────────

function boardsAddItemToBegin(boardId, text) {
  const board = requireBoard(boardId);
  const newItem = {
    id: shortid.generate(),
    isDone: false,
    created: new Date(),
    updated: new Date(),
    offline: true,
    text,
  };
  board.assign({ updated: new Date() }).write();
  const oldBoardVal = board.cloneDeep().value();
  board.get('items').unshift(newItem).write();
  const newBoardVal = board.cloneDeep().value();
  _addToSyncQueue(oldBoardVal, newBoardVal);
  return newItem;
}

function boardsAddItemToEnd(boardId, text, created, isDone) {
  const board = requireBoard(boardId);
  board.assign({ updated: new Date() }).write();
  const oldBoardVal = board.cloneDeep().value();
  const writeAction = board.get('items').insert({
    isDone: isDone || false,
    created: created || new Date(),
    updated: new Date(),
    offline: true,
    text,
  }).write();
  const newBoardVal = board.cloneDeep().value();
  _addToSyncQueue(oldBoardVal, newBoardVal);
  return writeAction;
}

function boardsAddNewBoard(boardName, defaults) {
  const boards = db.get('boards');
  const oldBoardsVal = boards.cloneDeep().value();
  const res = boards.insert({
    label: boardName,
    showDone: false,
    showProgress: false,
    prependNewItem: defaults.prependNewItems,
    items: [],
    updated: new Date(),
    created: new Date(),
    offline: true,
  }).write();
  const newBoardsVal = boards.cloneDeep().value();
  _addAllToSyncQueue(oldBoardsVal, newBoardsVal);
  return res;
}

function boardsSaveBoardsArray(boardsArray, syncSource) {
  const boards = db.get('boards');
  const oldBoardsVal = boards.cloneDeep().value();
  boardsArray.forEach((board) => { board.updated = new Date(); });
  const res = db.set('boards', boardsArray).write();
  const newBoardsVal = boards.cloneDeep().value();
  if (!syncSource) {
    _addAllToSyncQueue(oldBoardsVal, newBoardsVal);
  }
  return res;
}

function boardsSaveItemsArray(boardId, items) {
  const board = requireBoard(boardId);
  const oldBoardVal = board.cloneDeep().value();
  const res = board.set('items', items).write();
  const newBoardVal = board.cloneDeep().value();
  _addToSyncQueue(oldBoardVal, newBoardVal);
  return res;
}

function boardsChangeBoardsOrder(movedElement) {
  const allBoards = db.get('boards').cloneDeep().value();
  const movedItem = allBoards.splice(movedElement.oldIndex, 1)[0];
  if (!movedItem) return;
  allBoards.splice(movedElement.newIndex, 0, movedItem);
  boardsSaveBoardsArray(allBoards);
}

function boardsChangeItemsOrder(boardId, movedElement) {
  const items = requireBoard(boardId).get('items').cloneDeep().value();
  const movedItem = items.splice(movedElement.oldIndex, 1)[0];
  if (!movedItem) return;
  items.splice(movedElement.newIndex, 0, movedItem);
  boardsSaveItemsArray(boardId, items);
}

function boardsDuplicateBoard(boardId, newName) {
  requireBoard(boardId);
  const boards = db.get('boards');
  const oldBoardsVal = boards.cloneDeep().value();
  const items = boardsGetBoardItems(boardId);
  const res = boards.insert({
    label: newName,
    showDone: false,
    showProgress: false,
    prependNewItem: false,
    items,
    offline: true,
  }).write();
  const newBoardsVal = boards.cloneDeep().value();
  _addAllToSyncQueue(oldBoardsVal, newBoardsVal);
  return res;
}

function boardsGetActiveBoard() {
  return db.get('activeBoard').cloneDeep().value();
}

function boardsGetBoardById(boardId) {
  const board = db.get('boards').getById(boardId);
  return board ? board.cloneDeep().value() : null;
}

function boardsGetBoardItems(boardId) {
  const board = db.get('boards').getById(boardId).cloneDeep().value();
  return board ? board.items : [];
}

function boardsGetFirstBoard() {
  return db.get('boards').first().cloneDeep().value();
}

function boardsGetItems(boardId) {
  return db.get('boards').getById(boardId).get('items').cloneDeep().value();
}

function boardsGetList() {
  function doneItemsCount(boardItems) {
    return boardItems.filter((item) => item.isDone === true).length;
  }
  function progressCount(board) {
    const res = Math.round((doneItemsCount(board.items) / board.items.length) * 100);
    return isNaN(res) ? 0 : res;
  }
  return db.get('boards').cloneDeep().value().map((board) => ({
    id: board.id,
    label: board.label,
    progress: progressCount(board),
    prependNewItem: board.prependNewItem,
    showDone: board.showDone,
    showProgress: board.showProgress,
  }));
}

function boardsGetRawBoards() {
  return db.get('boards').cloneDeep().value();
}

function boardsGetState() {
  return db.getState();
}

function boardsImportDbFromJSON(boards) {
  boards.forEach((board) => {
    const newBoardObj = boardsAddNewBoard(board.label, { prependNewItems: board.prependNewItem });
    board.items.forEach((item) => {
      boardsAddItemToEnd(newBoardObj.id, item.text, item.created, item.isDone);
    });
  });
}

function boardsMoveItemToBoard(srcBoardId, dstBoardId, itemId) {
  if (srcBoardId === dstBoardId) return;
  if (!itemExists(srcBoardId, itemId)) return;
  const items = requireBoard(srcBoardId).get('items').cloneDeep().value();
  const dstItems = requireBoard(dstBoardId).get('items').cloneDeep().value();
  const index = items.findIndex((item) => item.id === itemId);
  const item = items.find((item) => item.id === itemId);
  item.updated = new Date();
  const srcItems = [...items.slice(0, index), ...items.slice(index + 1)];
  dstItems.push(item);
  boardsSaveItemsArray(srcBoardId, srcItems);
  boardsSaveItemsArray(dstBoardId, dstItems);
}

function boardsMoveItemToBottom(boardId, itemId) {
  if (!itemExists(boardId, itemId)) return;
  const board = requireBoard(boardId);
  const items = board.get('items').value();
  const index = items.findIndex((item) => item.id === itemId);
  const item = items.splice(index, 1)[0];
  item.updated = new Date();
  items.push(item);
  boardsSaveItemsArray(boardId, items);
}

function boardsMoveItemToTop(boardId, itemId) {
  if (!itemExists(boardId, itemId)) return;
  const board = requireBoard(boardId);
  const items = board.get('items').value();
  const index = items.findIndex((item) => item.id === itemId);
  const item = items.splice(index, 1)[0];
  item.updated = new Date();
  items.unshift(item);
  boardsSaveItemsArray(boardId, items);
}

function boardsRemoveBoard(boardId) {
  if (!boardExists(boardId)) return;
  const boards = db.get('boards');
  const oldBoardsVal = boards.cloneDeep().value();
  db.get('boards').remove({ id: boardId }).write();
  const newBoardsVal = boards.cloneDeep().value();
  _addAllToSyncQueue(oldBoardsVal, newBoardsVal);
}

function boardsRenameBoard(boardId, value) {
  requireBoard(boardId);
  const boards = db.get('boards');
  const oldBoardsVal = boards.cloneDeep().value();
  const res = boards.updateById(boardId, { label: value, updated: new Date() }).write();
  const newBoardsVal = boards.cloneDeep().value();
  _addAllToSyncQueue(oldBoardsVal, newBoardsVal);
  return res;
}

function boardsSetActiveBoard(boardId) {
  if (!boardExists(boardId)) return;
  db.set('activeBoard', boardId).write();
}

function boardsSwitchShowDone(boardId, value) {
  const board = requireBoard(boardId);
  const oldBoardVal = board.cloneDeep().value();
  const res = board.assign({ showDone: value }).write();
  const newBoardVal = board.cloneDeep().value();
  _addToSyncQueue(oldBoardVal, newBoardVal);
  return res;
}

// ─── Items repository (main-process) ───────────────────────────────────────────

function itemsChangeItemValue(boardId, itemId, itemVal) {
  const board = requireBoard(boardId);
  board.assign({ updated: new Date() }).write();
  const oldBoardVal = board.cloneDeep().value();
  if (itemExists(boardId, itemId)) {
    board.get('items').find({ id: itemId }).assign({ text: itemVal, updated: new Date() }).write();
  } else {
    // Deleted by another computer during the edit: add it back.
    board.get('items').push({
      id: itemId,
      isDone: false,
      created: new Date(),
      updated: new Date(),
      offline: true,
      text: itemVal,
    }).write();
  }
  const newBoardVal = board.cloneDeep().value();
  _addToSyncQueue(oldBoardVal, newBoardVal);
}

function itemsRemoveItem(boardId, itemId) {
  if (!itemExists(boardId, itemId)) return;
  const board = requireBoard(boardId);
  board.assign({ updated: new Date() }).write();
  const oldBoardVal = board.cloneDeep().value();
  board.get('items').remove({ id: itemId }).write();
  const newBoardVal = board.cloneDeep().value();
  _addToSyncQueue(oldBoardVal, newBoardVal);
}

function itemsSwitchIsDone(boardId, itemId, value) {
  if (!itemExists(boardId, itemId)) return;
  const board = requireBoard(boardId);
  board.assign({ updated: new Date() }).write();
  const oldBoardVal = board.cloneDeep().value();
  const res = board.get('items').find({ id: itemId }).assign({ isDone: value, updated: new Date() }).write();
  const newBoardVal = board.cloneDeep().value();
  _addToSyncQueue(oldBoardVal, newBoardVal);
  return res;
}

function itemsSwitchPrependNewItem(boardId, value) {
  const board = requireBoard(boardId);
  const oldBoardVal = board.cloneDeep().value();
  const res = board.assign({ prependNewItem: value }).write();
  const newBoardVal = board.cloneDeep().value();
  _addToSyncQueue(oldBoardVal, newBoardVal);
  return res;
}

function itemsSwitchShowProgress(boardId, val) {
  const board = requireBoard(boardId);
  const oldBoardVal = board.cloneDeep().value();
  const res = board.assign({ showProgress: val }).write();
  const newBoardVal = board.cloneDeep().value();
  _addToSyncQueue(oldBoardVal, newBoardVal);
  return res;
}

// ─── Settings repository (main-process) ────────────────────────────────────────

function settingsAddKeyBinding(keyId, keyCombinations) {
  return db.get('appSettings.keyBindings').set(keyId, keyCombinations).write();
}

function settingsGetAppSettings() {
  return db.get('appSettings').cloneDeep().value();
}

function settingsGetKeyBindings() {
  return db.get('appSettings.keyBindings').cloneDeep().value();
}

function settingsHasKeyBindingsProperty() {
  return db.has('appSettings.keyBindings').value();
}

function settingsHasLanguageProperty() {
  return db.has('appSettings.language').value();
}

function settingsSetupKeyBindings() {
  settingsUpdateAppSettings({ keyBindings: copyDefaultKeyBindings() });
}

function settingsUpdateAppSettings(updateProp) {
  return db.get('appSettings').assign(updateProp).write();
}

function settingsUpdateKeyBinding(keyId, combination, isMac) {
  if (isMac) {
    return db.get(`appSettings.keyBindings.${keyId}`).set('mac', combination).write();
  }
  return db.get(`appSettings.keyBindings.${keyId}`).set('win', combination).write();
}

// ─── Sync repository (main-process, queue operations only) ─────────────────────

function syncResetQueue() {
  db.get('syncQueue').remove().write();
}

function syncUpdateLastSync(syncDate) {
  db.get('appSettings').assign({ lastSync: syncDate }).write();
}

function syncGetSyncQueue() {
  return db.get('syncQueue').value();
}

// ─── Register all IPC handlers ─────────────────────────────────────────────────

export function registerIpcHandlers(appVersion, userDataPath) {
  // App-level
  ipcMain.on('app:getUserDataPath', (event) => { event.returnValue = userDataPath; });
  ipcMain.on('app:getVersion', (event) => { event.returnValue = appVersion; });
  ipcMain.on('app:quit', () => { app.quit(); });
  ipcMain.on('window:minimize', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (win) win.minimize();
  });

  // Shell — validate URL protocol for security
  ipcMain.handle('shell:openExternal', async (_event, url) => {
    if (typeof url === 'string' && (url.startsWith('http://') || url.startsWith('https://'))) {
      await shell.openExternal(url);
    }
  });

  // Dialogs, and access to the files chosen in them only
  const writable = new Set();
  const readable = new Set();
  const requireChosen = (files, filePath) => {
    if (!files.has(filePath)) throw new Error('This file was not chosen in a dialog.');
  };
  ipcMain.handle('dialog:showSave', async (_event, options) => {
    const result = await dialog.showSaveDialog(options);
    if (!result.canceled && result.filePath) writable.add(result.filePath);
    return result;
  });
  ipcMain.handle('dialog:showOpen', async (_event, options) => {
    const result = await dialog.showOpenDialog(options);
    if (!result.canceled) result.filePaths.forEach((filePath) => readable.add(filePath));
    return result;
  });
  ipcMain.handle('file:write', async (_event, filePath, data) => {
    requireChosen(writable, filePath);
    await fs.promises.writeFile(filePath, data, 'utf-8');
  });
  ipcMain.handle('file:read', async (_event, filePath) => {
    requireChosen(readable, filePath);
    return fs.promises.readFile(filePath, 'utf-8');
  });

  // ── Boards ──
  handleSave('db:boards:addItemToBegin', (boardId, text) => boardsAddItemToBegin(boardId, text));
  handleSave('db:boards:addItemToEnd', (boardId, text, created, isDone) => boardsAddItemToEnd(boardId, text, created, isDone));
  handleSave('db:boards:addNewBoard', (boardName, defaults) => boardsAddNewBoard(boardName, defaults));
  handleSave('db:boards:changeBoardsOrder', (movedElement) => boardsChangeBoardsOrder(movedElement), { cancelIfChanged: true });
  handleSave('db:boards:changeItemsOrder', (boardId, movedElement) => boardsChangeItemsOrder(boardId, movedElement), { cancelIfChanged: true });
  handleSave('db:boards:duplicateBoard', (boardId, newName) => boardsDuplicateBoard(boardId, newName));
  ipcMain.handle('db:boards:getActiveBoard', () => boardsGetActiveBoard());
  ipcMain.handle('db:boards:getBoardById', (_e, boardId) => boardsGetBoardById(boardId));
  ipcMain.handle('db:boards:getBoardItems', (_e, boardId) => boardsGetBoardItems(boardId));
  ipcMain.handle('db:boards:getFirstBoard', () => boardsGetFirstBoard());
  ipcMain.handle('db:boards:getItems', (_e, boardId) => boardsGetItems(boardId));
  ipcMain.handle('db:boards:getList', () => boardsGetList());
  ipcMain.handle('db:boards:getRawBoards', () => boardsGetRawBoards());
  ipcMain.handle('db:boards:getState', () => boardsGetState());
  handleSave('db:boards:importDbFromJSON', (boards) => boardsImportDbFromJSON(boards));
  handleSave('db:boards:moveItemToBoard', (src, dst, itemId) => boardsMoveItemToBoard(src, dst, itemId));
  handleSave('db:boards:moveItemToBottom', (boardId, itemId) => boardsMoveItemToBottom(boardId, itemId));
  handleSave('db:boards:moveItemToTop', (boardId, itemId) => boardsMoveItemToTop(boardId, itemId));
  handleSave('db:boards:removeBoard', (boardId) => boardsRemoveBoard(boardId));
  handleSave('db:boards:renameBoard', (boardId, value) => boardsRenameBoard(boardId, value));
  handleSave('db:boards:saveBoardsArray', (arr, syncSource) => boardsSaveBoardsArray(arr, syncSource));
  handleSave('db:boards:saveItemsArray', (boardId, items) => boardsSaveItemsArray(boardId, items));
  handleSave('db:boards:setActiveBoard', (boardId) => boardsSetActiveBoard(boardId));
  handleSave('db:boards:switchShowDone', (boardId, value) => boardsSwitchShowDone(boardId, value));

  // ── Items ──
  handleSave('db:items:changeItemValue', (boardId, itemId, itemVal) => itemsChangeItemValue(boardId, itemId, itemVal));
  handleSave('db:items:removeItem', (boardId, itemId) => itemsRemoveItem(boardId, itemId));
  handleSave('db:items:switchIsDone', (boardId, itemId, value) => itemsSwitchIsDone(boardId, itemId, value));
  handleSave('db:items:switchPrependNewItem', (boardId, value) => itemsSwitchPrependNewItem(boardId, value));
  handleSave('db:items:switchShowProgress', (boardId, val) => itemsSwitchShowProgress(boardId, val));

  // ── Settings ──
  handleSave('db:settings:addKeyBinding', (keyId, keyCombinations) => settingsAddKeyBinding(keyId, keyCombinations));
  ipcMain.handle('db:settings:getAppSettings', () => settingsGetAppSettings());
  ipcMain.handle('db:settings:getKeyBindings', () => settingsGetKeyBindings());
  ipcMain.handle('db:settings:hasKeyBindingsProperty', () => settingsHasKeyBindingsProperty());
  ipcMain.handle('db:settings:hasLanguageProperty', () => settingsHasLanguageProperty());
  handleSave('db:settings:setupKeyBindings', () => settingsSetupKeyBindings());
  handleSave('db:settings:updateAppSettings', (updateProp) => settingsUpdateAppSettings(updateProp));
  handleSave('db:settings:updateKeyBinding', (keyId, combination, isMac) => settingsUpdateKeyBinding(keyId, combination, isMac));

  // ── Sync ──
  ipcMain.handle('db:sync:isSync', () => _isSync());
  handleSave('db:sync:addAllToSyncQueue', () => _addAllToSyncQueue());
  handleSave('db:sync:addToSyncQueue', (oldBoardVal, newBoardVal) => _addToSyncQueue(oldBoardVal, newBoardVal));
  handleSave('db:sync:resetQueue', () => syncResetQueue());
  handleSave('db:sync:updateLastSync', (syncDate) => syncUpdateLastSync(syncDate));
  ipcMain.handle('db:sync:getSyncQueue', () => syncGetSyncQueue());
}

// Export default key bindings so settings store can reference them
export { defaultKeyBindings };
