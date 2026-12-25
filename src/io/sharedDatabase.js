// lowdb database for a file that another computer may change at any time.
// The exact text last read or written is remembered, so that outside changes
// are reloaded before a save instead of being overwritten.

import fs from 'fs';
import { LowSync } from 'lowdb';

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

function readBytes(filePath) {
  try {
    return fs.readFileSync(filePath);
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

function isDatabase(text) {
  try {
    return Array.isArray(parse(text).boards);
  } catch (error) {
    return false;
  }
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
  // Set when a failed write could not be undone: the texts that may be partly on disk.
  let unrestored = null;

  function writeFile(text, flag) {
    try {
      fs.writeFileSync(filePath, text, { flag });
    } catch (error) {
      throw fileError(error.message);
    }
    lastText = text;
    unrestored = null;
  }

  // A failed write in place may have truncated the file.
  function restoreFile(attemptedText) {
    try {
      writeFile(lastText, OVERWRITE);
    } catch (error) {
      // the original error is the one to report
      unrestored = [attemptedText, lastText];
    }
  }

  // Compares bytes: a write can stop in the middle of a character.
  function isOwnDamage(bytes) {
    if (!unrestored || isDatabase(bytes.toString('utf-8'))) return false;
    return unrestored.some((text) => Buffer.from(text).subarray(0, bytes.length).equals(bytes));
  }

  function writeText(text) {
    try {
      writeFile(text, OVERWRITE);
    } catch (error) {
      restoreFile(text);
      throw error;
    }
  }

  function open() {
    if (nothingAt(filePath)) {
      const defaults = createDefaults();
      writeFile(serialize(defaults), 'wx');
      return defaults;
    }
    const text = readBytes(filePath).toString('utf-8');
    const state = parse(text);
    lastText = text;
    if (fillMissing(state, createDefaults())) writeText(serialize(state));
    return state;
  }

  const db = new LowSync({
    // reloading is done by refresh()
    read: () => null,
    write: (state) => {
      if (saving) dirty = true;
      else writeText(serialize(state));
    },
  }, open());

  function load(state) {
    fillMissing(state, createDefaults());
    db.data = state;
  }

  // Returns true if the file had changed and was reloaded.
  function refresh() {
    const bytes = readBytes(filePath);
    const text = bytes.toString('utf-8');
    if (text === lastText) {
      unrestored = null;
      return false;
    }
    // Damage left by our own failed write is the one invalid text we overwrite.
    if (isOwnDamage(bytes)) {
      writeFile(lastText, OVERWRITE);
      return false;
    }
    const state = parse(text);
    if (!Array.isArray(state.boards)) throw fileError('the file has no boards');
    load(state);
    lastText = text;
    unrestored = null;
    return true;
  }

  // Runs fn on up-to-date data and writes its changes, if any, once. Nothing is kept if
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
      if (dirty) {
        const newText = serialize(db.data);
        // rewriting the same text would make an old copy look newer to sync tools
        if (newText !== lastText) writeText(newText);
      }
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
