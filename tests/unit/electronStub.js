// Stand-in for `electron` in specs (aliased in vitest.config.mjs).

// Functions registered with ipcMain.handle, by channel.
export const handlers = {};

export const ipcMain = {
  handle(channel, fn) { handlers[channel] = fn; },
  on() {},
};

// Specs give it the functions they need.
export const dialog = {};

export const app = {};
export const BrowserWindow = {};
export const net = {};
export const shell = {};
export const protocol = {};
