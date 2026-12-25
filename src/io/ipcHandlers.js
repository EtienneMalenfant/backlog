'use strict';

import { randomUUID } from 'crypto';
import fs from 'fs';
import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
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

// ─── Internal helpers ──────────────────────────────────────────────────────────

function findById(list, id) {
  return list.find((element) => element.id === id);
}

function removeById(list, id) {
  list.splice(list.findIndex((element) => element.id === id), 1);
}

function findBoard(boardId) {
  return findById(db.data.boards, boardId);
}

// Boards and items may have been deleted by another computer.

function requireBoard(boardId) {
  const board = findBoard(boardId);
  if (!board) throw new Error(BOARD_MISSING);
  return board;
}

// False too when the whole board is gone.
function itemExists(boardId, itemId) {
  const board = findBoard(boardId);
  return !!board && !!findById(board.items, itemId);
}

function createItem(props) {
  return {
    id: randomUUID(),
    isDone: false,
    created: new Date(),
    updated: new Date(),
    offline: true,
    ...props,
  };
}

// ─── Internal helper: sync queue ───────────────────────────────────────────────

function _isSync() {
  const { token, username } = db.data.appSettings;
  return !!token && !!username;
}

function _addAllToSyncQueue() {
  if (!_isSync()) return;
  db.data.syncQueue.push('all');
  db.write();
}

function _addToSyncQueue(oldBoardVal, newBoardVal) {
  if (!_isSync()) return;
  const delta = jsDiff.diff(oldBoardVal, newBoardVal);
  if (delta) {
    db.data.syncQueue.push({
      boardId: oldBoardVal.id,
      updated: new Date(),
      delta,
    });
    db.write();
  }
}

// Applies change to a board, then saves it and records the difference for the sync.
function changeBoard(board, change) {
  const oldBoardVal = structuredClone(board);
  change();
  db.write();
  _addToSyncQueue(oldBoardVal, structuredClone(board));
}

// ─── Boards repository (main-process) ──────────────────────────────────────────

function boardsAddItemToBegin(boardId, text) {
  const board = requireBoard(boardId);
  const newItem = createItem({ text });
  board.updated = new Date();
  changeBoard(board, () => board.items.unshift(newItem));
  return newItem;
}

function boardsAddItemToEnd(boardId, text, created, isDone) {
  const board = requireBoard(boardId);
  const newItem = createItem({ text, isDone: isDone || false, created: created || new Date() });
  board.updated = new Date();
  changeBoard(board, () => board.items.push(newItem));
  return newItem;
}

function insertBoard(props) {
  const board = { id: randomUUID(), showDone: false, showProgress: false, offline: true, ...props };
  db.data.boards.push(board);
  db.write();
  _addAllToSyncQueue();
  return board;
}

function boardsAddNewBoard(boardName, defaults) {
  return insertBoard({
    label: boardName,
    prependNewItem: defaults.prependNewItems,
    items: [],
    updated: new Date(),
    created: new Date(),
  });
}

function boardsSaveBoardsArray(boardsArray, syncSource) {
  boardsArray.forEach((board) => { board.updated = new Date(); });
  db.data.boards = boardsArray;
  db.write();
  if (!syncSource) _addAllToSyncQueue();
}

function boardsSaveItemsArray(boardId, items) {
  const board = requireBoard(boardId);
  changeBoard(board, () => { board.items = items; });
  return board;
}

function boardsChangeBoardsOrder(movedElement) {
  const allBoards = structuredClone(db.data.boards);
  const movedItem = allBoards.splice(movedElement.oldIndex, 1)[0];
  if (!movedItem) return;
  allBoards.splice(movedElement.newIndex, 0, movedItem);
  boardsSaveBoardsArray(allBoards);
}

function boardsChangeItemsOrder(boardId, movedElement) {
  const items = structuredClone(requireBoard(boardId).items);
  const movedItem = items.splice(movedElement.oldIndex, 1)[0];
  if (!movedItem) return;
  items.splice(movedElement.newIndex, 0, movedItem);
  boardsSaveItemsArray(boardId, items);
}

function boardsDuplicateBoard(boardId, newName) {
  requireBoard(boardId);
  return insertBoard({
    label: newName,
    prependNewItem: false,
    items: boardsGetBoardItems(boardId),
  });
}

function boardsGetActiveBoard() {
  return db.data.activeBoard;
}

function boardsGetBoardById(boardId) {
  return structuredClone(findBoard(boardId));
}

function boardsGetBoardItems(boardId) {
  return boardsGetItems(boardId) || [];
}

function boardsGetFirstBoard() {
  return structuredClone(db.data.boards[0]);
}

function boardsGetItems(boardId) {
  const board = findBoard(boardId);
  return board && structuredClone(board.items);
}

function boardsGetList() {
  function doneItemsCount(boardItems) {
    return boardItems.filter((item) => item.isDone === true).length;
  }
  function progressCount(board) {
    const res = Math.round((doneItemsCount(board.items) / board.items.length) * 100);
    return isNaN(res) ? 0 : res;
  }
  return db.data.boards.map((board) => ({
    id: board.id,
    label: board.label,
    progress: progressCount(board),
    prependNewItem: board.prependNewItem,
    showDone: board.showDone,
    showProgress: board.showProgress,
  }));
}

function boardsGetRawBoards() {
  return structuredClone(db.data.boards);
}

function boardsGetState() {
  return db.data;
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
  const srcItems = structuredClone(requireBoard(srcBoardId).items);
  const dstItems = structuredClone(requireBoard(dstBoardId).items);
  const item = findById(srcItems, itemId);
  item.updated = new Date();
  removeById(srcItems, itemId);
  dstItems.push(item);
  boardsSaveItemsArray(srcBoardId, srcItems);
  boardsSaveItemsArray(dstBoardId, dstItems);
}

function boardsMoveItemToBottom(boardId, itemId) {
  if (!itemExists(boardId, itemId)) return;
  const { items } = requireBoard(boardId);
  const item = findById(items, itemId);
  item.updated = new Date();
  removeById(items, itemId);
  items.push(item);
  boardsSaveItemsArray(boardId, items);
}

function boardsMoveItemToTop(boardId, itemId) {
  if (!itemExists(boardId, itemId)) return;
  const { items } = requireBoard(boardId);
  const item = findById(items, itemId);
  item.updated = new Date();
  removeById(items, itemId);
  items.unshift(item);
  boardsSaveItemsArray(boardId, items);
}

function boardsRemoveBoard(boardId) {
  if (!findBoard(boardId)) return;
  removeById(db.data.boards, boardId);
  db.write();
  _addAllToSyncQueue();
}

function boardsRenameBoard(boardId, value) {
  const board = requireBoard(boardId);
  Object.assign(board, { label: value, updated: new Date() });
  db.write();
  _addAllToSyncQueue();
  return board;
}

function boardsSetActiveBoard(boardId) {
  if (!findBoard(boardId)) return;
  db.data.activeBoard = boardId;
  db.write();
}

function boardsSwitchShowDone(boardId, value) {
  const board = requireBoard(boardId);
  changeBoard(board, () => { board.showDone = value; });
  return board;
}

// ─── Items repository (main-process) ───────────────────────────────────────────

function itemsChangeItemValue(boardId, itemId, itemVal) {
  const board = requireBoard(boardId);
  board.updated = new Date();
  changeBoard(board, () => {
    const item = findById(board.items, itemId);
    if (item) {
      Object.assign(item, { text: itemVal, updated: new Date() });
    } else {
      // Deleted by another computer during the edit: add it back.
      board.items.push(createItem({ id: itemId, text: itemVal }));
    }
  });
}

function itemsRemoveItem(boardId, itemId) {
  if (!itemExists(boardId, itemId)) return;
  const board = requireBoard(boardId);
  board.updated = new Date();
  changeBoard(board, () => removeById(board.items, itemId));
}

function itemsSwitchIsDone(boardId, itemId, value) {
  if (!itemExists(boardId, itemId)) return;
  const board = requireBoard(boardId);
  const item = findById(board.items, itemId);
  board.updated = new Date();
  changeBoard(board, () => Object.assign(item, { isDone: value, updated: new Date() }));
  return item;
}

function itemsSwitchPrependNewItem(boardId, value) {
  const board = requireBoard(boardId);
  changeBoard(board, () => { board.prependNewItem = value; });
  return board;
}

function itemsSwitchShowProgress(boardId, val) {
  const board = requireBoard(boardId);
  changeBoard(board, () => { board.showProgress = val; });
  return board;
}

// ─── Settings repository (main-process) ────────────────────────────────────────

function settingsAddKeyBinding(keyId, keyCombinations) {
  db.data.appSettings.keyBindings[keyId] = keyCombinations;
  db.write();
}

function settingsGetAppSettings() {
  return structuredClone(db.data.appSettings);
}

function settingsGetKeyBindings() {
  return structuredClone(db.data.appSettings.keyBindings);
}

function settingsHasKeyBindingsProperty() {
  return Object.hasOwn(db.data.appSettings, 'keyBindings');
}

function settingsHasLanguageProperty() {
  return Object.hasOwn(db.data.appSettings, 'language');
}

function settingsSetupKeyBindings() {
  settingsUpdateAppSettings({ keyBindings: copyDefaultKeyBindings() });
}

function settingsUpdateAppSettings(updateProp) {
  Object.assign(db.data.appSettings, updateProp);
  db.write();
}

function settingsUpdateKeyBinding(keyId, combination, isMac) {
  db.data.appSettings.keyBindings[keyId][isMac ? 'mac' : 'win'] = combination;
  db.write();
}

// ─── Sync repository (main-process, queue operations only) ─────────────────────

function syncResetQueue() {
  db.data.syncQueue = [];
  db.write();
}

function syncUpdateLastSync(syncDate) {
  settingsUpdateAppSettings({ lastSync: syncDate });
}

function syncGetSyncQueue() {
  return db.data.syncQueue;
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
