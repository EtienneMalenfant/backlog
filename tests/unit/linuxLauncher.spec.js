import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { execFileSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import linuxLauncher from '../../build/linuxLauncher';

describe.runIf(process.platform === 'linux')('linuxLauncher', () => {
  let dir;
  let previous;

  const pack = (electronPlatformName = 'linux') => linuxLauncher({
    appOutDir: dir, electronPlatformName, packager: { executableName: 'backlog' },
  });
  // the arguments the app receives
  const start = (command, args = [], env = { DISPLAY: ':0' }) => execFileSync(command, args, {
    env: { PATH: process.env.PATH, ...env }, encoding: 'utf-8',
  }).trim().split('\n');
  const app = () => path.join(dir, 'backlog');

  beforeEach(() => {
    previous = process.env.BACKLOG_LINUX_DISPLAY;
    delete process.env.BACKLOG_LINUX_DISPLAY;
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'backlog launcher-'));
    fs.writeFileSync(app(), '#!/bin/sh\nprintf "%s\\n" app "$@"\n', { mode: 0o755 });
  });

  afterEach(() => {
    if (previous === undefined) delete process.env.BACKLOG_LINUX_DISPLAY;
    else process.env.BACKLOG_LINUX_DISPLAY = previous;
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('starts the app on X11, before the arguments of the user', () => {
    pack();
    expect(start(app(), ['--one', 'two words'])).to.eql(['app', '--ozone-platform=x11', '--one', 'two words']);
  });

  it('works through a link', () => {
    pack();
    fs.symlinkSync(app(), path.join(dir, 'link'));
    expect(start(path.join(dir, 'link'))).to.eql(['app', '--ozone-platform=x11']);
  });

  it('leaves the choice to Electron without an X11 display', () => {
    pack();
    expect(start(app(), ['--one'], {})).to.eql(['app', '--one']);
  });

  it('changes nothing in a build for Wayland', () => {
    process.env.BACKLOG_LINUX_DISPLAY = 'wayland';
    pack();
    expect(fs.readdirSync(dir)).to.eql(['backlog']);
    expect(start(app())).to.eql(['app']);
  });

  it('changes nothing on other systems', () => {
    pack('win32');
    expect(fs.readdirSync(dir)).to.eql(['backlog']);
  });

  it('refuses an unknown value', () => {
    process.env.BACKLOG_LINUX_DISPLAY = 'waylnd';
    expect(() => pack()).to.throw('BACKLOG_LINUX_DISPLAY');
  });
});
