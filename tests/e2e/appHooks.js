// Loaded by Electron before the app, so that it also covers the app's startup.

const fs = require('fs');
const { app, dialog, shell } = require('electron');

const LOG_FILE = process.env.BACKLOG_E2E_LOG;

const log = (text) => fs.appendFileSync(LOG_FILE, text);

[process.stdout, process.stderr].forEach((stream) => {
  const write = stream.write;
  stream.write = (data, ...rest) => {
    log(data);
    return write.call(stream, data, ...rest);
  };
});

// One line per error, which the launcher looks for. With a listener, Electron does not
// open its own error window, which would wait for an answer.
const reportError = (error) => log(`\nE2E_MAIN_ERROR ${JSON.stringify(String((error && error.stack) || error))}\n`);
process.on('uncaughtException', reportError);
process.on('unhandledRejection', reportError);
app.on('render-process-gone', (event, webContents, { reason }) => {
  if (reason !== 'clean-exit') reportError(`The page crashed: ${reason}`);
});

// Nothing may wait for an answer or open another program.
// Cancelled, unless the script gave a path with answerDialogs().
global.e2eDialogAnswers = {};
dialog.showSaveDialog = async () => {
  const { save } = global.e2eDialogAnswers;
  return { canceled: !save, filePath: save };
};
dialog.showOpenDialog = async () => {
  const { open } = global.e2eDialogAnswers;
  return { canceled: !open, filePaths: open ? [open] : [] };
};
dialog.showErrorBox = (title, content) => reportError(`${title}: ${content}`);
global.e2eOpenedLinks = [];
shell.openExternal = async (url) => { global.e2eOpenedLinks.push(url); };
