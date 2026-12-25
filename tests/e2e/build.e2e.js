const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { test, expect } = require('@playwright/test');
const { APP_DIR, fingerprint } = require('./build');

let root;

function write(name, text) {
  const file = path.join(root, name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
}

test.beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'backlog-build-'));
  write('src/a.js', '1');
  write('public/icon.png', 'icon');
  write('package.json', '{}');
});

test.afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

test('fingerprint is stable when nothing changed', () => {
  expect(fingerprint(root)).toMatch(/^[0-9a-f]{64}$/);
  expect(fingerprint(root)).toBe(fingerprint(root));
});

test('fingerprint changes when a source is edited', () => {
  const before = fingerprint(root);
  write('src/a.js', '2');
  expect(fingerprint(root)).not.toBe(before);
});

test('fingerprint changes when a source is added, renamed or deleted', () => {
  const seen = [fingerprint(root)];
  write('src/deep/b.js', '1');
  seen.push(fingerprint(root));
  fs.renameSync(path.join(root, 'src/deep/b.js'), path.join(root, 'src/deep/c.js'));
  seen.push(fingerprint(root));
  fs.unlinkSync(path.join(root, 'src/a.js'));
  seen.push(fingerprint(root));
  expect(new Set(seen).size).toBe(seen.length);
});

test('fingerprint changes when the build settings change', () => {
  const before = fingerprint(root);
  write('electron.vite.config.mjs', 'module.exports = {};');
  expect(fingerprint(root)).not.toBe(before);
});

test('fingerprint ignores files outside the build inputs', () => {
  const before = fingerprint(root);
  write('docs/x.md', 'x');
  write('tests/x.js', 'x');
  expect(fingerprint(root)).toBe(before);
});

test('a build that lacks a file fails, shows why and is not recorded', () => {
  fs.mkdirSync(path.join(root, 'tests/e2e'), { recursive: true });
  fs.copyFileSync(require.resolve('./build'), path.join(root, 'tests/e2e/build.js'));
  const build = (files) => {
    write('node_modules/.bin/electron-vite', `#!/bin/sh
      echo "the reason"
      mkdir -p dist_electron/e2e && cd dist_electron/e2e
      mkdir -p main preload renderer && touch ${files}`);
    fs.chmodSync(path.join(root, 'node_modules/.bin/electron-vite'), 0o755);
    return spawnSync(process.execPath, ['tests/e2e/build.js'], { cwd: root, encoding: 'utf-8' });
  };

  expect(build('main/background.js preload/preload.js renderer/index.html').status).toBe(0);
  write('src/a.js', '2');
  // preload.js is still there from the previous build
  const failed = build('main/background.js renderer/index.html');
  expect(failed.status).toBe(1);
  expect(failed.stderr).toContain('the reason');
  expect(build('main/background.js renderer/index.html').status).toBe(1);
  expect(build('main/background.js preload/preload.js renderer/index.html').status).toBe(0);
});

test('the build uses the real Electron, not the unit test stub', () => {
  const main = fs.readFileSync(path.join(APP_DIR, 'main/background.js'), 'utf-8');
  expect(main).toContain('require("electron")');
});
