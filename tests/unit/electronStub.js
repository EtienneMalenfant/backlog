// Stand-in for `electron` in specs (aliased in vitest.config.mjs).

// Functions registered with ipcMain.handle, by channel.
export const handlers = {};

export const ipcMain = {
  handle(channel, fn) { handlers[channel] = fn; },
  on() {},
};

export const shell = {};
