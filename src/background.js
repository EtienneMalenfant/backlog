'use strict';

import {app, BrowserWindow, dialog, Menu, protocol} from 'electron';
import { registerAppProtocol } from './io/appProtocol';
import windowRepository from './io/windowRepository';
import { checkForOutsideChanges, initDatabase, registerIpcHandlers } from './io/ipcHandlers'
import { FILE_UNAVAILABLE } from './io/sharedDatabase';
import en from './i18n/en.json';


import path from 'path';
import icon from '../public/icon.png?asset';
import electronContextMenu from 'electron-context-menu';
electronContextMenu();

const isDevelopment = import.meta.env.DEV;

const windowSettings = windowRepository(path.join(app.getPath('userData'), 'window.json'));

// Keep a global reference of the window object, if you don't, the window will
// be closed automatically when the JavaScript object is garbage collected.
let win;
let userDataPath;

// Standard scheme must be registered before the app is ready
protocol.registerSchemesAsPrivileged([{scheme: 'app', privileges: {standard: true, secure: true}}]);


function createWindow(userDataPath) {
  windowSettings.updateWindowState({minWidth: 600});
  const windowConfig = windowSettings.getWindowState();
  windowConfig.icon = icon;
  windowConfig.frame = false;
  windowConfig.webPreferences = {
    nodeIntegration: false,
    contextIsolation: true,
    preload: path.join(__dirname, '../preload/preload.js')
  };

  // Create the browser window.
  win = new BrowserWindow(windowConfig);
  win.userDataPath = userDataPath;

  if (process.platform === 'darwin') {
    Menu.setApplicationMenu(createMenuOnMac());
  } else {
    win.removeMenu();
  }

  if (process.env.ELECTRON_RENDERER_URL) {
    // Load the url of the dev server if in development mode
    win.loadURL(process.env.ELECTRON_RENDERER_URL);
    if (!process.env.IS_TEST) win.webContents.openDevTools();
  } else {
    // Load the index.html when not in development
    win.loadURL('app://./index.html');
  }

  win.on('closed', () => {
    win = null;
  });

  win.on('ready-to-show', () => {
    win.show();
    win.focus();
  });

  win.on('focus', () => checkForOutsideChanges(win.webContents));
  win.on('resize', () => windowSettings.updateWindowState(win.getBounds()));
  win.on('move', () => windowSettings.updateWindowState(win.getBounds()));
  win.on('close', () => windowSettings.updateWindowState(win.getBounds()));
}

// Quit when all windows are closed.
app.on('window-all-closed', () => {
  // On macOS it is common for applications and their menu bar
  // to stay active until the user quits explicitly with Cmd + Q
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  // On macOS it's common to re-create a window in the app when the
  // dock icon is clicked and there are no other windows open.
  if (win === null) {
    createWindow(userDataPath);
  }
});

// This method will be called when Electron has finished
// initialization and is ready to create browser windows.
// Some APIs can only be used after this event occurs.
app.on('ready', async() => {
  userDataPath = path.join(app.getPath('userData'), 'backlog.json');
  process.env.BACKLOG_APP_VERSION = app.getVersion();
  process.env.BACKLOG_USER_DATA_PATH = userDataPath;

  // Initialise the database and register all IPC handlers before creating the window.
  try {
    initDatabase(userDataPath);
  } catch (error) {
    if (!error.message.includes(FILE_UNAVAILABLE)) throw error;
    // English only: the language setting is in the file that can't be read.
    dialog.showErrorBox('Backlog', `${en.database.startup_unavailable}\n\n${userDataPath}`);
    app.quit();
    return;
  }
  registerIpcHandlers(app.getVersion(), userDataPath);
  // Once only: on macOS, createWindow is called again for each new window.
  registerAppProtocol(path.join(__dirname, '../renderer'));

  createWindow(userDataPath);
});

// Exit cleanly on request from parent process in development mode.
if (isDevelopment) {
  if (process.platform === 'win32') {
    process.on('message', data => {
      if (data === 'graceful-exit') {
        app.quit();
      }
    });
  } else {
    process.on('SIGTERM', () => {
      app.quit();
    });
  }
}


function createMenuOnMac() {
  return Menu.buildFromTemplate([
    {
      label: app.getName(),
      submenu: [
        {role: 'undo'},
        {role: 'redo'},
        {type: 'separator'},
        {role: 'cut'},
        {role: 'copy'},
        {role: 'paste'},
        {role: 'pasteandmatchstyle'},
        {role: 'delete'},
        {role: 'selectall'},
        {role: 'quit'},
        {role: 'hide'},
        {role: 'hideothers'},
        {role: 'unhide'},
      ],
    },
  ]);
}
