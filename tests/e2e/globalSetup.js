const { ensureBuild } = require('./build');

module.exports = () => {
  ensureBuild();
  // The workers inherit this, so they don't check again.
  process.env.BACKLOG_E2E_BUILT = '1';
};
