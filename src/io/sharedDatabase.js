// lowdb database for a file that another computer may change at any time.
// The exact text last read or written is remembered, so that outside changes
// are reloaded before a save instead of being overwritten.

import fs from 'fs';
import low from 'lowdb';

// File errors are recognised by this prefix: Electron only passes `message` over IPC.
export const FILE_UNAVAILABLE = 'BACKLOG_FILE_UNAVAILABLE';

// Without O_CREAT: a file that has disappeared is never created again.
const OVERWRITE = fs.constants.O_WRONLY | fs.constants.O_TRUNC;

function fileError(reason) {
  return new Error(`${FILE_UNAVAILABLE}: ${reason}`);
}

function serialize(state) {
  return JSON.stringify(state, null, 2);
}

// lstat, unlike existsSync, also sees a dangling symlink.
function nothingAt(filePath) {
  try {
    fs.lstatSync(filePath);
    return false;
  } catch (error) {
    if (error.code === 'ENOENT') return true;
    throw fileError(error.message);
  }
}

function readText(filePath) {
  try {
    return fs.readFileSync(filePath, 'utf-8');
  } catch (error) {
    throw fileError(error.message);
  }
}

function parse(text) {
  let state;
  try {
    state = JSON.parse(text.trim());
  } catch (error) {
    throw fileError(error.message);
  }
  if (!state || typeof state !== 'object' || Array.isArray(state)) {
    throw fileError('the file does not contain an object');
  }
  return state;
}

// Adds the missing top-level keys to state; returns true if there were any.
function fillMissing(state, defaults) {
  const missing = Object.keys(defaults)
    .filter((key) => !Object.prototype.hasOwnProperty.call(state, key));
  missing.forEach((key) => { state[key] = defaults[key]; });
  return missing.length > 0;
}

export function openSharedDatabase(filePath, createDefaults) {
  let lastText;
  let saving = false;
  let dirty = false;

  function writeFile(text, flag) {
    try {
      fs.writeFileSync(filePath, text, { flag });
    } catch (error) {
      throw fileError(error.message);
    }
    lastText = text;
  }

  // A failed write in place may have truncated the file.
  function restoreFile() {
    try {
      writeFile(lastText, OVERWRITE);
    } catch (error) {
      // the original error is the one to report
    }
  }

  function writeState(state) {
    try {
      writeFile(serialize(state), OVERWRITE);
    } catch (error) {
      restoreFile();
      throw error;
    }
  }

  function open() {
    if (nothingAt(filePath)) {
      const defaults = createDefaults();
      writeFile(serialize(defaults), 'wx');
      return defaults;
    }
    const text = readText(filePath);
    const state = parse(text);
    lastText = text;
    if (fillMissing(state, createDefaults())) writeState(state);
    return state;
  }

  const opened = open();
  const db = low({
    read: () => opened,
    write: (state) => {
      if (saving) dirty = true;
      else writeState(state);
    },
  });

  function load(state) {
    fillMissing(state, createDefaults());
    db.setState(state);
  }

  // Returns true if the file had changed and was reloaded.
  function refresh() {
    const text = readText(filePath);
    if (text === lastText) return false;
    const state = parse(text);
    if (!Array.isArray(state.boards)) throw fileError('the file has no boards');
    load(state);
    lastText = text;
    return true;
  }

  // Runs fn on up-to-date data and writes its changes once. Nothing is kept if
  // fn or the write fails.
  function save(fn, { cancelIfChanged = false, onReload } = {}) {
    if (refresh()) {
      if (onReload) onReload();
      if (cancelIfChanged) return undefined;
    }
    saving = true;
    dirty = false;
    try {
      const result = fn();
      if (dirty) writeState(db.getState());
      return result;
    } catch (error) {
      load(parse(lastText));
      throw error;
    } finally {
      saving = false;
    }
  }

  return { db, refresh, save };
}
