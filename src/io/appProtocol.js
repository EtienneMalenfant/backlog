// Serves the page's files at app://./ in the built app.

import path from 'path';
import { pathToFileURL } from 'url';
import { net, protocol } from 'electron';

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
  protocol.handle('app', ({ url }) => {
    const file = resolveAppFile(folder, url);
    return file ? net.fetch(pathToFileURL(file).href) : new Response(null, { status: 404 });
  });
}
