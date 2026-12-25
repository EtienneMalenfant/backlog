import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { dialog, handlers } from './electronStub';
import {
  BOARD_MISSING, checkForOutsideChanges, initDatabase, registerIpcHandlers,
} from '@/io/ipcHandlers';
import { FILE_UNAVAILABLE } from '@/io/sharedDatabase';

const item = (id) => ({ id, isDone: false, text: `item ${id}` });

const seed = () => ({
  activeBoard: 'a',
  boards: [
    { id: 'a', label: 'A', items: [item('1'), item('2'), item('3')] },
    { id: 'b', label: 'B', items: [] },
  ],
  appSettings: { language: 'en', keyBindings: {}, token: '', username: '' },
  syncQueue: [],
});

describe('ipcHandlers', () => {
  let dir;
  let file;
  let sent;

  const readFile = () => fs.readFileSync(file, 'utf-8');
  const parseFile = () => JSON.parse(readFile());
  const board = (id) => parseFile().boards.find((b) => b.id === id);
  const itemIds = (boardId) => board(boardId).items.map(({ id }) => id);

  // stands in for the other computer; returns the text it wrote
  const edit = (fn) => {
    const state = parseFile();
    fn(state);
    fs.writeFileSync(file, JSON.stringify(state));
    return readFile();
  };
  const addOther = () => edit((state) => state.boards[0].items.push(item('other')));
  const deleteItem2 = () => edit((state) => { state.boards[0].items.splice(1, 1); });
  const deleteBoard = (id) => edit((state) => {
    state.boards = state.boards.filter((b) => b.id !== id);
  });

  const sender = { send(...args) { sent.push(args); } };
  const call = (channel, ...args) => handlers[channel]({ sender }, ...args);

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'backlog-ipc-'));
    file = path.join(dir, 'backlog.json');
    fs.writeFileSync(file, JSON.stringify(seed()));
    sent = [];
    initDatabase(file);
    registerIpcHandlers('0.0.0', file);
  });

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  describe('initDatabase', () => {
    it('does not rewrite a complete file', () => {
      expect(readFile()).to.equal(JSON.stringify(seed()));
    });

    it('creates the defaults on first launch', () => {
      fs.unlinkSync(file);
      initDatabase(file);
      const state = parseFile();
      expect(Object.keys(state)).to.have.members(['activeBoard', 'boards', 'appSettings', 'syncQueue']);
      expect(state.boards.map(({ id }) => id)).to.eql(['default']);
      expect(state.appSettings.keyBindings).to.have.property('newItemFocus');
    });

    it('throws and leaves the file alone when it is unreadable', () => {
      fs.writeFileSync(file, '');
      expect(() => initDatabase(file)).to.throw(FILE_UNAVAILABLE);
      expect(readFile()).to.equal('');
    });
  });

  describe('outside changes survive', () => {
    const texts = () => board('a').items.map(({ text }) => text);
    [
      ['db:boards:addItemToBegin', ['a', 'mine'], () => expect(texts()[0]).to.equal('mine')],
      ['db:boards:addItemToEnd', ['a', 'mine'], () => expect(texts().pop()).to.equal('mine')],
      ['db:items:switchIsDone', ['a', '1', true], () => expect(board('a').items[0].isDone).to.equal(true)],
      ['db:boards:renameBoard', ['a', 'mine'], () => expect(board('a').label).to.equal('mine')],
      ['db:boards:setActiveBoard', ['b'], () => expect(parseFile().activeBoard).to.equal('b')],
      ['db:settings:updateAppSettings', [{ language: 'fr' }],
        () => expect(parseFile().appSettings.language).to.equal('fr')],
    ].forEach(([channel, args, expectOurChange]) => {
      it(channel, () => {
        addOther();
        call(channel, ...args);
        expect(itemIds('a')).to.include('other');
        expectOurChange();
        expect(sent).to.eql([['db:reloaded']]);
      });
    });
  });

  it('sends no event without an outside change', () => {
    call('db:boards:addItemToEnd', 'a', 'one');
    call('db:boards:addItemToEnd', 'a', 'two');
    expect(sent).to.eql([]);
  });

  describe('an item deleted elsewhere', () => {
    it('is restored at the end when edited', () => {
      deleteItem2();
      call('db:items:changeItemValue', 'a', '2', 'text');
      expect(itemIds('a')).to.eql(['1', '3', '2']);
      expect(board('a').items[2]).to.include({ text: 'text', isDone: false });
    });

    [
      ['db:items:switchIsDone', ['a', '2', true]],
      ['db:items:removeItem', ['a', '2']],
      ['db:boards:moveItemToTop', ['a', '2']],
      ['db:boards:moveItemToBottom', ['a', '2']],
      ['db:boards:moveItemToBoard', ['a', 'b', '2']],
    ].forEach(([channel, args]) => {
      it(`is ignored by ${channel}`, () => {
        const theirs = deleteItem2();
        call(channel, ...args);
        expect(itemIds('a')).to.eql(['1', '3']);
        expect(readFile()).to.equal(theirs);
      });

      it(`is ignored by ${channel} when its whole board was deleted`, () => {
        const theirs = deleteBoard('a');
        call(channel, ...args);
        expect(readFile()).to.equal(theirs);
        expect(sent).to.eql([['db:reloaded']]);
      });
    });
  });

  describe('a board deleted elsewhere', () => {
    [
      ['db:boards:addItemToBegin', ['a', 'text']],
      ['db:boards:addItemToEnd', ['a', 'text']],
      ['db:items:changeItemValue', ['a', '1', 'text']],
      ['db:boards:renameBoard', ['a', 'name']],
      ['db:boards:duplicateBoard', ['a', 'copy']],
      ['db:boards:saveItemsArray', ['a', []]],
      ['db:boards:switchShowDone', ['a', true]],
      ['db:items:switchPrependNewItem', ['a', true]],
      ['db:items:switchShowProgress', ['a', true]],
    ].forEach(([channel, args]) => {
      it(`is refused by ${channel}`, () => {
        const theirs = deleteBoard('a');
        expect(() => call(channel, ...args)).to.throw(BOARD_MISSING);
        expect(sent).to.eql([['db:reloaded'], ['db:saveFailed', BOARD_MISSING]]);
        expect(readFile()).to.equal(theirs);
      });
    });

    it('does not receive an item, which stays in its source', () => {
      deleteBoard('b');
      expect(() => call('db:boards:moveItemToBoard', 'a', 'b', '2')).to.throw(BOARD_MISSING);
      expect(itemIds('a')).to.eql(['1', '2', '3']);
    });

    ['db:boards:removeBoard', 'db:boards:setActiveBoard'].forEach((channel) => {
      it(`is ignored by ${channel}`, () => {
        const theirs = deleteBoard('b');
        call(channel, 'b');
        expect(parseFile().activeBoard).to.equal('a');
        expect(readFile()).to.equal(theirs);
      });
    });
  });

  it('moves an item to another board', () => {
    call('db:boards:moveItemToBoard', 'a', 'b', '2');
    expect(itemIds('a')).to.eql(['1', '3']);
    expect(itemIds('b')).to.eql(['2']);
  });

  describe('reordering', () => {
    const moved = { oldIndex: 0, newIndex: 2 };

    [
      ['db:boards:changeItemsOrder', ['a', moved]],
      ['db:boards:changeBoardsOrder', [{ oldIndex: 0, newIndex: 1 }]],
    ].forEach(([channel, args]) => {
      it(`${channel} is cancelled after an outside change`, () => {
        const theirs = addOther();
        call(channel, ...args);
        expect(readFile()).to.equal(theirs);
        expect(sent).to.eql([['db:reloaded']]);
      });
    });

    it('moves items without an outside change', () => {
      call('db:boards:changeItemsOrder', 'a', moved);
      expect(itemIds('a')).to.eql(['2', '3', '1']);
    });

    it('moves boards without an outside change', () => {
      call('db:boards:changeBoardsOrder', { oldIndex: 0, newIndex: 1 });
      expect(parseFile().boards.map(({ id }) => id)).to.eql(['b', 'a']);
    });

    it('ignores a position that no longer exists', () => {
      const before = readFile();
      call('db:boards:changeItemsOrder', 'a', { oldIndex: 5, newIndex: 0 });
      call('db:boards:changeBoardsOrder', { oldIndex: 5, newIndex: 0 });
      expect(readFile()).to.equal(before);
    });
  });

  it('resets key bindings to the defaults after one was changed', () => {
    call('db:settings:setupKeyBindings');
    const defaults = parseFile().appSettings.keyBindings;
    call('db:settings:updateKeyBinding', 'newItemFocus', ['alt', 'x'], false);
    expect(parseFile().appSettings.keyBindings.newItemFocus.win).to.eql(['alt', 'x']);
    call('db:settings:setupKeyBindings');
    expect(parseFile().appSettings.keyBindings).to.eql(defaults);
  });

  // the server that receives these changes is not in this repository: their format must not change
  describe('changes recorded for the sync', () => {
    const LONG = 'A text of more than sixty characters is compared word by word, not replaced as a whole.';

    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-01-02T03:04:05Z') });
      edit((state) => {
        Object.assign(state.appSettings, { token: 't', username: 'u' });
        state.boards[0].items[0].text = LONG;
      });
      checkForOutsideChanges(sender);
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('of a new item', () => {
      const { id } = call('db:boards:addItemToEnd', 'a', 'new');
      expect(JSON.parse(readFile().replaceAll(id, 'new-id')).syncQueue).toMatchInlineSnapshot(`
        [
          {
            "boardId": "a",
            "delta": {
              "items": {
                "3": [
                  {
                    "created": "2026-01-02T03:04:05.000Z",
                    "id": "new-id",
                    "isDone": false,
                    "offline": true,
                    "text": "new",
                    "updated": "2026-01-02T03:04:05.000Z",
                  },
                ],
                "_t": "a",
              },
            },
            "updated": "2026-01-02T03:04:05.000Z",
          },
        ]
      `);
    });

    it('of an item added first', () => {
      const { id } = call('db:boards:addItemToBegin', 'a', 'new');
      expect(JSON.parse(readFile().replaceAll(id, 'new-id')).syncQueue).toMatchInlineSnapshot(`
        [
          {
            "boardId": "a",
            "delta": {
              "items": {
                "0": [
                  {
                    "created": "2026-01-02T03:04:05.000Z",
                    "id": "new-id",
                    "isDone": false,
                    "offline": true,
                    "text": "new",
                    "updated": "2026-01-02T03:04:05.000Z",
                  },
                ],
                "_t": "a",
              },
            },
            "updated": "2026-01-02T03:04:05.000Z",
          },
        ]
      `);
    });

    it('of a moved item', () => {
      call('db:boards:changeItemsOrder', 'a', { oldIndex: 2, newIndex: 0 });
      expect(parseFile().syncQueue).toMatchInlineSnapshot(`
        [
          {
            "boardId": "a",
            "delta": {
              "items": {
                "_2": [
                  "",
                  0,
                  3,
                ],
                "_t": "a",
              },
            },
            "updated": "2026-01-02T03:04:05.000Z",
          },
        ]
      `);
    });

    it('of a removed item', () => {
      call('db:items:removeItem', 'a', '2');
      expect(parseFile().syncQueue).toMatchInlineSnapshot(`
        [
          {
            "boardId": "a",
            "delta": {
              "items": {
                "_1": [
                  {
                    "id": "2",
                    "isDone": false,
                    "text": "item 2",
                  },
                  0,
                  0,
                ],
                "_t": "a",
              },
            },
            "updated": "2026-01-02T03:04:05.000Z",
          },
        ]
      `);
    });

    it('of a short text', () => {
      call('db:items:changeItemValue', 'a', '2', 'other');
      expect(parseFile().syncQueue).toMatchInlineSnapshot(`
        [
          {
            "boardId": "a",
            "delta": {
              "items": {
                "1": {
                  "text": [
                    "item 2",
                    "other",
                  ],
                  "updated": [
                    "2026-01-02T03:04:05.000Z",
                  ],
                },
                "_t": "a",
              },
            },
            "updated": "2026-01-02T03:04:05.000Z",
          },
        ]
      `);
    });

    it('of a long text', () => {
      call('db:items:changeItemValue', 'a', '1', LONG.replace('sixty', '60').replace('whole', 'unit'));
      expect(parseFile().syncQueue).toMatchInlineSnapshot(`
        [
          {
            "boardId": "a",
            "delta": {
              "items": {
                "0": {
                  "text": [
                    "@@ -17,13 +17,10 @@
         han 
        -sixty
        +60
          cha
        @@ -75,10 +75,9 @@
         s a 
        -whole
        +unit
         .
        ",
                    0,
                    2,
                  ],
                  "updated": [
                    "2026-01-02T03:04:05.000Z",
                  ],
                },
                "_t": "a",
              },
            },
            "updated": "2026-01-02T03:04:05.000Z",
          },
        ]
      `);
    });

    it('of the list of boards', () => {
      call('db:boards:renameBoard', 'a', 'Renamed');
      expect(parseFile().syncQueue).toMatchInlineSnapshot(`
        [
          "all",
        ]
      `);
    });
  });

  it('imports boards with their items', () => {
    call('db:boards:importDbFromJSON', [{ label: 'C', prependNewItem: false, items: [item('x'), item('y')] }]);
    const imported = parseFile().boards[2];
    expect(imported.label).to.equal('C');
    expect(imported.items.map(({ text }) => text)).to.eql(['item x', 'item y']);
  });

  it('reports an unavailable file on every channel that saves', () => {
    fs.writeFileSync(file, '');
    const saving = Object.keys(handlers)
      .filter((channel) => /^db:/.test(channel) && !/:(get|has|is)[A-Z]/.test(channel));
    expect(saving).to.have.lengthOf(29);
    saving.forEach((channel) => {
      sent = [];
      expect(() => call(channel), channel).to.throw(FILE_UNAVAILABLE);
      expect(sent, channel).to.eql([['db:saveFailed', FILE_UNAVAILABLE]]);
    });
    expect(readFile()).to.equal('');
  });

  describe('checkForOutsideChanges', () => {
    it('reports an outside change once', () => {
      addOther();
      checkForOutsideChanges(sender);
      checkForOutsideChanges(sender);
      expect(sent).to.eql([['db:reloaded']]);
      expect(call('db:boards:getItems', 'a').map(({ id }) => id)).to.include('other');
    });

    it('ignores a blank file', () => {
      fs.writeFileSync(file, '');
      checkForOutsideChanges(sender);
      expect(sent).to.eql([]);
      expect(readFile()).to.equal('');
    });
  });
});

describe('files chosen by the user', () => {
  let dir;
  const file = (name) => path.join(dir, name);
  const call = (channel, ...args) => handlers[channel]({}, ...args);

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'backlog-files-'));
    registerIpcHandlers('1.0.0', file('backlog.json'));
  });

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('writes the file chosen in the save dialog', async () => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: file('chosen.json') });
    expect((await call('dialog:showSave', {})).filePath).to.equal(file('chosen.json'));
    await call('file:write', file('chosen.json'), 'é');
    expect(fs.readFileSync(file('chosen.json'), 'utf-8')).to.equal('é');
  });

  it('reads the file chosen in the open dialog', async () => {
    fs.writeFileSync(file('chosen.json'), 'content');
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file('chosen.json')] });
    await call('dialog:showOpen', {});
    expect(await call('file:read', file('chosen.json'))).to.equal('content');
  });

  it('refuses any other file', async () => {
    fs.writeFileSync(file('other.json'), 'private');
    dialog.showSaveDialog = async () => ({ canceled: true, filePath: '' });
    await call('dialog:showSave', {});
    const failed = (promise) => promise.then(() => 'done', () => 'refused');
    expect(await failed(call('file:read', file('other.json')))).to.equal('refused');
    expect(await failed(call('file:write', file('other.json'), 'x'))).to.equal('refused');
    expect(await failed(call('file:write', '', 'x'))).to.equal('refused');
    expect(fs.readFileSync(file('other.json'), 'utf-8')).to.equal('private');
  });

  it('does not let a file chosen for reading be written', async () => {
    fs.writeFileSync(file('chosen.json'), 'content');
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file('chosen.json')] });
    await call('dialog:showOpen', {});
    const result = await call('file:write', file('chosen.json'), 'x').then(() => 'done', () => 'refused');
    expect(result).to.equal('refused');
  });
});
