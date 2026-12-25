import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { openSharedDatabase, FILE_UNAVAILABLE } from '@/io/sharedDatabase';

const createDefaults = () => ({ activeBoard: 'default', boards: [{ id: 'default', items: [] }], syncQueue: [] });

describe('sharedDatabase', () => {
  let dir;
  let file;

  const readFile = () => fs.readFileSync(file, 'utf-8');
  const parseFile = () => JSON.parse(readFile());
  const fileIds = () => parseFile().boards[0].items.map((item) => item.id);

  // stands in for the other computer
  const edit = (fn) => {
    const state = parseFile();
    fn(state);
    fs.writeFileSync(file, JSON.stringify(state, null, 2));
  };

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'backlog-shared-'));
    file = path.join(dir, 'backlog.json');
  });

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  describe('opening', () => {
    it('creates defaults on first launch', () => {
      openSharedDatabase(file, createDefaults);
      expect(parseFile()).to.eql(createDefaults());
    });

    it('fills missing top-level keys on open and after reload', () => {
      const partial = JSON.stringify({ activeBoard: 'default', boards: [] });
      fs.writeFileSync(file, partial);
      const shared = openSharedDatabase(file, createDefaults);
      expect(shared.db.data.syncQueue).to.eql([]);
      expect(parseFile().syncQueue).to.eql([]);

      fs.writeFileSync(file, partial);
      expect(shared.refresh()).to.equal(true);
      expect(shared.db.data.syncQueue).to.eql([]);
      expect(readFile()).to.equal(partial);
    });

    it('does not rewrite a complete file', () => {
      const compact = JSON.stringify(createDefaults());
      fs.writeFileSync(file, compact);
      openSharedDatabase(file, createDefaults);
      expect(readFile()).to.equal(compact);
    });

    it('opens an empty object and gives it the defaults', () => {
      fs.writeFileSync(file, '{}');
      openSharedDatabase(file, createDefaults);
      expect(parseFile()).to.eql(createDefaults());
    });

    [['blank', '  \n'], ['invalid JSON', '{"boards": ['], ['null', 'null'], ['an array', '[]'], ['a number', '3']]
      .forEach(([name, text]) => {
        it(`refuses to open a file that is ${name}`, () => {
          fs.writeFileSync(file, text);
          expect(() => openSharedDatabase(file, createDefaults)).to.throw(FILE_UNAVAILABLE);
          expect(readFile()).to.equal(text);
        });
      });

    it('refuses to open a dangling symlink', () => {
      const target = path.join(dir, 'unmounted', 'backlog.json');
      fs.symlinkSync(target, file);
      expect(() => openSharedDatabase(file, createDefaults)).to.throw(FILE_UNAVAILABLE);
      expect(fs.readlinkSync(file)).to.equal(target);
      expect(fs.existsSync(target)).to.equal(false);
    });
  });

  describe('once open', () => {
    let shared;
    const add = (id) => () => {
      shared.db.data.boards[0].items.push({ id });
      shared.db.write();
    };
    const memoryItems = () => shared.db.data.boards[0].items;

    beforeEach(() => {
      shared = openSharedDatabase(file, createDefaults);
    });

    it('refresh returns false when unchanged, including after our own save', () => {
      expect(shared.refresh()).to.equal(false);
      shared.save(add('mine'));
      expect(shared.refresh()).to.equal(false);
    });

    it('refresh loads an outside change', () => {
      edit((state) => state.boards[0].items.push({ id: 'other' }));
      expect(shared.refresh()).to.equal(true);
      expect(memoryItems()).to.eql([{ id: 'other' }]);
    });

    it('detects a same-size edit with the original mtime restored', () => {
      const { atime, mtime, size } = fs.statSync(file);
      edit((state) => { state.activeBoard = 'defaulx'; });
      fs.utimesSync(file, atime, mtime);
      expect(fs.statSync(file).size).to.equal(size);
      expect(shared.refresh()).to.equal(true);
    });

    it('save keeps the outside change and ours', () => {
      let reloads = 0;
      edit((state) => state.boards[0].items.push({ id: 'other' }));
      shared.save(add('mine'), { onReload: () => { reloads += 1; } });
      expect(fileIds()).to.eql(['other', 'mine']);
      expect(reloads).to.equal(1);
    });

    it('save returns the result of fn', () => {
      expect(shared.save(() => 'result')).to.equal('result');
    });

    it('cancelIfChanged skips fn after an outside change', () => {
      let calls = 0;
      let reloads = 0;
      edit((state) => state.boards[0].items.push({ id: 'other' }));
      const before = readFile();
      const result = shared.save(() => { calls += 1; return 'result'; }, {
        cancelIfChanged: true,
        onReload: () => { reloads += 1; },
      });
      expect(calls).to.equal(0);
      expect(result).to.equal(undefined);
      expect(reloads).to.equal(1);
      expect(readFile()).to.equal(before);
    });

    it('cancelIfChanged runs fn when unchanged', () => {
      shared.save(add('mine'), { cancelIfChanged: true });
      expect(fileIds()).to.eql(['mine']);
    });

    it('writes to disk once, after fn, however often fn writes', () => {
      const before = readFile();
      const original = fs.writeFileSync;
      let writes = 0;
      fs.writeFileSync = (...args) => { writes += 1; return original(...args); };
      try {
        shared.save(() => {
          add('one')();
          add('two')();
          expect(readFile()).to.equal(before);
        });
      } finally {
        fs.writeFileSync = original;
      }
      expect(writes).to.equal(1);
      expect(fileIds()).to.eql(['one', 'two']);
    });

    it('leaves the file untouched when fn writes nothing new', () => {
      shared.save(add('mine'));
      const past = new Date('2020-01-01T00:00:00Z');
      fs.utimesSync(file, past, past);
      const before = readFile();

      const result = shared.save(() => {
        shared.db.data.activeBoard = 'default';
        shared.db.write();
        return shared.db.data;
      });

      expect(result.activeBoard).to.equal('default');
      expect(fs.statSync(file).mtimeMs).to.equal(past.getTime());
      expect(readFile()).to.equal(before);
    });

    it('a throwing fn rolls memory back', () => {
      const before = readFile();
      const failure = new Error('boom');
      expect(() => shared.save(() => {
        add('mine')();
        throw failure;
      })).to.throw(failure);
      expect(memoryItems()).to.eql([]);
      expect(readFile()).to.equal(before);
    });

    it('a failed disk write rolls memory back', function () {
      if (process.getuid && process.getuid() === 0) this.skip();
      fs.chmodSync(file, 0o444);
      try {
        expect(() => shared.save(add('mine'))).to.throw(FILE_UNAVAILABLE);
        expect(memoryItems()).to.eql([]);
      } finally {
        fs.chmodSync(file, 0o644);
      }
      shared.save(add('mine'));
      expect(fileIds()).to.eql(['mine']);
    });

    it('restores the file when a write fails after truncating it', () => {
      const before = readFile();
      const original = fs.writeFileSync;
      let failed = false;
      fs.writeFileSync = (target, data, options) => {
        if (failed) return original(target, data, options);
        failed = true;
        original(target, data.slice(0, 10), options);
        throw new Error('ENOSPC');
      };
      try {
        expect(() => shared.save(add('mine'))).to.throw(FILE_UNAVAILABLE);
      } finally {
        fs.writeFileSync = original;
      }
      expect(readFile()).to.equal(before);
      expect(memoryItems()).to.eql([]);
    });

    it('does not create a file that disappears before the write', () => {
      expect(() => shared.save(() => {
        add('mine')();
        fs.unlinkSync(file);
      })).to.throw(FILE_UNAVAILABLE);
      expect(fs.existsSync(file)).to.equal(false);
    });

    it('saves through a symlink', () => {
      const target = path.join(dir, 'target.json');
      fs.renameSync(file, target);
      fs.symlinkSync(target, file);
      shared.save(add('mine'));
      expect(fs.lstatSync(file).isSymbolicLink()).to.equal(true);
      expect(JSON.parse(fs.readFileSync(target, 'utf-8')).boards[0].items).to.eql([{ id: 'mine' }]);
    });

    describe('when a failed write cannot be restored', () => {
      // Each of the next writes leaves only the first `length(bytes)` bytes on disk.
      const failWrites = (count, length, fn) => {
        const original = fs.writeFileSync;
        let remaining = count;
        fs.writeFileSync = (target, data, options) => {
          if (remaining === 0) return original(target, data, options);
          remaining -= 1;
          const bytes = Buffer.from(data);
          original(target, bytes.subarray(0, length(bytes)), options);
          throw new Error('ENOSPC');
        };
        try {
          fn();
        } finally {
          fs.writeFileSync = original;
        }
      };
      const failingSave = () => expect(() => shared.save(add('mine'))).to.throw(FILE_UNAVAILABLE);

      [
        ['blank', () => 0],
        ['partial', () => 10],
        ['cut inside a character', (bytes) => bytes.indexOf(Buffer.from('é')) + 1],
      ].forEach(([name, length]) => {
        it(`repairs a file left ${name}, so that a retried save succeeds`, () => {
          shared.save(add('été'));
          failWrites(2, length, failingSave);
          shared.save(add('mine'));
          expect(fileIds()).to.eql(['été', 'mine']);
          expect(memoryItems()).to.eql([{ id: 'été' }, { id: 'mine' }]);
        });
      });

      it('repairs on refresh without reporting a reload', () => {
        const good = readFile();
        failWrites(2, () => 10, failingSave);
        expect(shared.refresh()).to.equal(false);
        expect(readFile()).to.equal(good);
      });

      it('keeps trying while the repair itself fails', () => {
        failWrites(2, () => 10, failingSave);
        failWrites(1, () => 0, failingSave);
        expect(readFile()).to.equal('');
        shared.save(add('mine'));
        expect(parseFile().boards[0].items).to.eql([{ id: 'mine' }]);
      });

      it('loads a valid file from the other computer instead of repairing', () => {
        const state = parseFile();
        failWrites(2, () => 0, failingSave);
        state.boards[0].items.push({ id: 'other' });
        fs.writeFileSync(file, JSON.stringify(state, null, 2));
        shared.save(add('mine'));
        expect(fileIds()).to.eql(['other', 'mine']);
      });

      it('refuses damaged text that is not the start of ours', () => {
        failWrites(2, () => 10, failingSave);
        fs.writeFileSync(file, '{"boards": [');
        expect(() => shared.refresh()).to.throw(FILE_UNAVAILABLE);
        failingSave();
        expect(readFile()).to.equal('{"boards": [');
      });

      it('forgets the failure after a valid read', () => {
        const good = readFile();
        failWrites(2, () => 0, failingSave);
        fs.writeFileSync(file, good);
        shared.refresh();
        fs.writeFileSync(file, '');
        failingSave();
        expect(readFile()).to.equal('');
      });

      it('never recreates a missing file', () => {
        failWrites(2, () => 0, failingSave);
        fs.unlinkSync(file);
        failingSave();
        expect(fs.existsSync(file)).to.equal(false);
      });
    });

    [['missing', null], ['blank', '  \n'], ['half-synced', '{"boards": ['], ['no boards', '{}'], ['null', 'null']]
      .forEach(([name, text]) => {
        it(`refuses to save when the file is ${name}, then recovers`, () => {
          const good = fs.readFileSync(file, 'utf-8');
          if (text === null) fs.unlinkSync(file); else fs.writeFileSync(file, text);
          expect(() => shared.refresh()).to.throw(FILE_UNAVAILABLE);
          expect(() => shared.save(add('mine'))).to.throw(FILE_UNAVAILABLE);
          expect(fs.existsSync(file) ? fs.readFileSync(file, 'utf-8') : null).to.equal(text);
          expect(shared.db.data.boards[0].items).to.eql([]);
          fs.writeFileSync(file, good);
          shared.save(add('mine'));
          expect(shared.db.data.boards[0].items).to.eql([{ id: 'mine' }]);
        });
      });
  });
});
