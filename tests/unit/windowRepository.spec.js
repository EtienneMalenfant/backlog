import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import windowRepository from '@/io/windowRepository';

const DEFAULTS = { height: 800, useContentSize: true, width: 600, show: false, minWidth: 600 };

describe('windowRepository', () => {
  let dir;
  let file;
  const parseFile = () => JSON.parse(fs.readFileSync(file, 'utf-8'));

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'backlog-window-'));
    file = path.join(dir, 'window.json');
  });

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('creates its folder and its defaults', () => {
    file = path.join(dir, 'Backlog', 'window.json');
    expect(windowRepository(file).getWindowState()).to.deep.include(DEFAULTS);
    expect(parseFile()).to.eql({ windowState: DEFAULTS });
  });

  it.each(['', '\n'])('replaces a blank file (%j) by the defaults', (text) => {
    fs.writeFileSync(file, text);
    expect(windowRepository(file).getWindowState()).to.deep.include(DEFAULTS);
    expect(parseFile()).to.eql({ windowState: DEFAULTS });
  });

  it('keeps what was saved, and only changes what is updated', () => {
    fs.writeFileSync(file, JSON.stringify({ windowState: { width: 700, x: 5, other: 1 }, unknown: true }));
    const repository = windowRepository(file);
    expect(repository.getWindowState()).to.eql({ width: 700, x: 5, other: 1 });
    repository.updateWindowState({ x: 10, y: 20 });
    expect(parseFile()).to.eql({ windowState: { width: 700, x: 10, y: 20, other: 1 }, unknown: true });
    expect(windowRepository(file).getWindowState()).to.eql({ width: 700, x: 10, y: 20, other: 1 });
  });

  it('returns a copy of the state', () => {
    const repository = windowRepository(file);
    repository.getWindowState().width = 1;
    expect(repository.getWindowState().width).to.equal(600);
  });
});
