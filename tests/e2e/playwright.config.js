const path = require('path');
const { RESULTS_DIR } = require('./build');

module.exports = {
  testDir: __dirname,
  testMatch: '*.e2e.js',
  globalSetup: require.resolve('./globalSetup'),
  outputDir: path.join(RESULTS_DIR, 'playwright'),
  fullyParallel: true,
  workers: 3,
  retries: 0,
  timeout: 60000,
  expect: { timeout: 5000 },
  reporter: 'list'
};
