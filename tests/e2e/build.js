// Keeps a production build of the app up to date for the end-to-end tests.

const { spawnSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '../..');
const OUTPUT_DIR = path.join(ROOT, 'dist_electron');
// Not dist/, which `npm run serve` and `npm run build` write to.
const APP_DIR = path.join(OUTPUT_DIR, 'e2e');
const RESULTS_DIR = path.join(OUTPUT_DIR, 'e2e-results');
const FINGERPRINT_FILE = path.join(OUTPUT_DIR, 'e2e.fingerprint');
const MAIN_FILE = 'main/background.js';
const LOCK_FILE = path.join(OUTPUT_DIR, 'e2e.lock');
const TIME_LIMIT = 5 * 60 * 1000;

const SOURCE_DIRS = ['src', 'public'];
const SOURCE_FILES = [
  'package.json', 'package-lock.json', 'electron.vite.config.mjs', 'index.html'
];

function listFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const entryPath = path.join(dir, entry.name);
    return entry.isDirectory() ? listFiles(entryPath) : [entryPath];
  });
}

// Identifies the content of everything that goes into the build.
function fingerprint(root) {
  const files = [
    ...SOURCE_DIRS.flatMap((dir) => listFiles(path.join(root, dir))),
    ...SOURCE_FILES.map((name) => path.join(root, name)).filter((file) => fs.existsSync(file))
  ].sort();
  const hash = crypto.createHash('sha256');
  files.forEach((file) => {
    const content = fs.readFileSync(file);
    hash.update(`${path.relative(root, file)}\0${content.length}\0`).update(content);
  });
  return hash.digest('hex');
}

function isComplete() {
  return [MAIN_FILE, 'preload/preload.js', 'renderer/index.html'].every((name) => fs.existsSync(path.join(APP_DIR, name)));
}

function isUpToDate(current) {
  return isComplete()
    && fs.existsSync(FINGERPRINT_FILE)
    && fs.readFileSync(FINGERPRINT_FILE, 'utf-8') === current;
}

function buildIfChanged() {
  // Taken before the build, so a source edited during the build triggers another one.
  const current = fingerprint(ROOT);
  if (isUpToDate(current)) return true;

  console.log('Building the app...');
  fs.rmSync(FINGERPRINT_FILE, { force: true });
  fs.rmSync(APP_DIR, { recursive: true, force: true });
  const { status } = spawnSync(
    'npx',
    ['electron-vite', 'build', '--outDir', path.relative(ROOT, APP_DIR)],
    // Playwright Test sets NODE_ENV=test
    { cwd: ROOT, env: { ...process.env, NODE_ENV: 'production' }, stdio: ['ignore', 2, 2] }
  );
  if (status !== 0 || !isComplete()) return false;
  // Electron takes the name of the data folder, the version and the main file from there.
  const { name, productName, version } = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf-8'));
  fs.writeFileSync(path.join(APP_DIR, 'package.json'), JSON.stringify({ name, productName, version, main: MAIN_FILE }));
  fs.writeFileSync(FINGERPRINT_FILE, current);
  return true;
}

function ensureBuild() {
  if (process.env.BACKLOG_E2E_BUILT === '1') return;
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  // The lock makes simultaneous runs wait for each other, and is freed if its holder dies.
  const { status, stderr, error } = spawnSync(
    'flock',
    [LOCK_FILE, process.execPath, __filename],
    { cwd: ROOT, encoding: 'utf-8', stdio: ['ignore', 'inherit', 'pipe'], timeout: TIME_LIMIT, maxBuffer: 64 * 1024 * 1024 }
  );
  if (error || status !== 0) {
    throw new Error(`The app could not be built.\n${error ? error.message : ''}\n${stderr || ''}`);
  }
}

if (require.main === module) {
  // Downloads Electron if it was never started, before several tests start it at once.
  require('electron');
  process.exitCode = buildIfChanged() ? 0 : 1;
}

module.exports = { APP_DIR, RESULTS_DIR, ensureBuild, fingerprint };
