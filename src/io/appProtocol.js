// Serves the page's files at app://./ in the built app.

import path from 'path';
import { protocol } from 'electron';

const FILE_NOT_FOUND = -6;

// Returns null for anything outside the folder.
export function resolveAppFile(folder, url) {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(url).pathname);
  } catch (error) {
    return null;
  }
  const file = path.join(folder, pathname);
  return file.startsWith(folder + path.sep) ? file : null;
}

export function registerAppProtocol(folder) {
  protocol.registerFileProtocol('app', ({ url }, respond) => {
    const file = resolveAppFile(folder, url);
    respond(file ? { path: file } : { error: FILE_NOT_FOUND });
  });
}
