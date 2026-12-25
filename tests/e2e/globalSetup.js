const { ensureBuild } = require('./build');

module.exports = () => {
  // Downloads Electron if it was never started, before several tests start it at once.
  require('electron');
  ensureBuild();
  // The workers inherit this, so they don't check again.
  process.env.BACKLOG_E2E_BUILT = '1';
};
