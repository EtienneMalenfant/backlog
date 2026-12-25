import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import Vue from 'vue';
import Vuex from 'vuex';
import boards from '@/store/modules/boards';
import cloud from '@/store/modules/cloud';
import reload from '@/store/modules/reload';
import settings from '@/store/modules/settings';

Vue.use(Vuex);

const clone = (value) => JSON.parse(JSON.stringify(value));
const fresh = (module) => ({ ...module, state: clone(module.state) });

const item = (id) => ({ id, isDone: false, text: `item ${id}` });
const ids = (list) => list.map(({ id }) => id);

describe('reload store module', () => {
  let store;
  let file;
  let writes;
  let previousApi;

  const boardOf = (id) => file.boards.find((b) => b.id === id);
  const metadata = (board) => ({ id: board.id, label: board.label });

  // stands in for the database as the main process serves it after a reload
  const stubApi = () => {
    const write = (name) => async (...args) => { writes.push([name, ...args]); };
    const read = (fn) => async (...args) => clone(fn(...args));
    return {
      db: {
        boards: {
          getList: read(() => file.boards.map(metadata)),
          getBoardItems: read((id) => (boardOf(id) ? boardOf(id).items : [])),
          getBoardById: read((id) => boardOf(id)),
          getRawBoards: read(() => file.boards),
          setActiveBoard: write('setActiveBoard'),
          changeItemsOrder: write('changeItemsOrder'),
          changeBoardsOrder: write('changeBoardsOrder'),
        },
        settings: {
          getAppSettings: read(() => file.appSettings),
          updateAppSettings: write('updateAppSettings'),
        },
      },
    };
  };

  const busy = (source, value = true) => store.commit('SET_BUSY', { source, value });
  const pending = () => store.commit('SET_RELOAD_PENDING', true);
  const refresh = (id) => store.dispatch('refreshFromDatabase', id);

  // the screen as loaded before the other computer's changes: board a is shown
  const show = async (boardId = 'a') => {
    await store.dispatch('fetchBoards');
    await store.dispatch('fetchRawBoards');
    store.commit('SET_ACTIVE_BOARD', { id: boardId });
    await store.dispatch('fetchBoardItems', boardId);
  };

  beforeEach(async () => {
    previousApi = window.electronAPI;
    writes = [];
    file = {
      activeBoard: 'a',
      boards: [
        { id: 'a', label: 'A', items: [item('1'), item('2'), item('3')] },
        { id: 'b', label: 'B', items: [item('4')] },
      ],
      appSettings: { darkTheme: false, keyBindings: {}, token: '', username: '' },
    };
    window.electronAPI = stubApi();
    store = new Vuex.Store({
      modules: {
        boards: fresh(boards),
        cloud: fresh(cloud),
        reload: fresh(reload),
        settings: fresh(settings),
      },
    });
    await show();
  });

  afterEach(() => {
    window.electronAPI = previousApi;
  });

  it('can refresh only when pending and nothing is busy', () => {
    expect(store.getters.canRefresh).to.equal(false);
    pending();
    expect(store.getters.canRefresh).to.equal(true);
    busy('newItem');
    busy('dragItems');
    expect(store.getters.canRefresh).to.equal(false);
    busy('newItem', false);
    expect(store.getters.canRefresh).to.equal(false);
    busy('dragItems', false);
    expect(store.getters.canRefresh).to.equal(true);
  });

  it('counts failed saves', () => {
    store.commit('ADD_FAILED_SAVE');
    store.commit('ADD_FAILED_SAVE');
    expect(store.state.reload.failedSaves).to.equal(2);
  });

  it('refreshes boards, items, search data and settings', async () => {
    boardOf('a').items.push(item('5'));
    file.boards.push({ id: 'c', label: 'C', items: [item('6')] });
    file.appSettings.darkTheme = true;
    pending();

    await refresh('a');

    expect(store.state.boards.boardsList).to.deep.equal(file.boards.map(metadata));
    expect(store.state.boards.boardItems).to.deep.equal(boardOf('a').items);
    expect(store.state.boards.rawBoards).to.deep.equal(file.boards);
    expect(store.state.settings.darkTheme).to.equal(true);
    expect(store.state.reload.isPending).to.equal(false);
  });

  it('stays on the current board', async () => {
    file.activeBoard = 'b';
    pending();

    expect(await refresh('a')).to.equal('a');
    expect(store.state.boards.activeBoard.id).to.equal('a');
  });

  it('opens the first board if the current one was deleted', async () => {
    file.boards = [{ id: 'c', label: 'C', items: [] }, boardOf('b')];
    pending();

    expect(await refresh('a')).to.equal('c');
    expect(store.state.boards.activeBoard.id).to.equal('c');
    expect(store.state.reload.isPending).to.equal(false);
  });

  it('resolves undefined when no boards are left', async () => {
    file.boards = [];
    pending();

    expect(await refresh('a')).to.equal(undefined);
    expect(store.state.boards.activeBoard).to.deep.equal({});
    expect(store.state.boards.boardItems).to.deep.equal([]);
  });

  it('never writes', async () => {
    file.boards.shift();
    pending();

    await refresh('a');

    expect(writes).to.deep.equal([]);
  });

  it('keeps a deleted board on screen while busy', async () => {
    file.boards.shift();
    busy('newItem');
    pending();

    expect(await refresh('a')).to.equal('a');
    expect(store.state.boards.activeBoard.id).to.equal('a');
    expect(ids(store.state.boards.boardItems)).to.deep.equal(['1', '2', '3']);
    expect(store.state.reload.isPending).to.equal(true);
  });

  it('keeps an item being edited after its deletion', async () => {
    boardOf('a').items.splice(1, 1);
    busy('item:2', { boardId: 'a', itemId: '2' });

    await store.dispatch('fetchBoardItems', 'a');
    expect(ids(store.state.boards.boardItems)).to.deep.equal(['1', '2', '3']);

    pending();
    await refresh('a');
    expect(ids(store.state.boards.boardItems)).to.deep.equal(['1', '2', '3']);
    expect(store.state.reload.isPending).to.equal(true);
  });

  it('keeps an item being edited when its whole board is gone', async () => {
    file.boards.shift();
    busy('item:2', { boardId: 'a', itemId: '2' });

    await store.dispatch('fetchBoardItems', 'a');

    expect(ids(store.state.boards.boardItems)).to.deep.equal(['2']);
  });

  it('does not add the edited item to another board', async () => {
    busy('item:2', { boardId: 'a', itemId: '2' });

    await store.dispatch('fetchBoardItems', 'b');

    expect(ids(store.state.boards.boardItems)).to.deep.equal(['4']);
  });

  // vuedraggable emits `change`, then `end` right after it
  const drop = (source, action, payload) => {
    const moving = store.dispatch(action, payload);
    busy(source, false);
    return moving;
  };

  it('cancels an item move during a pending reload', async () => {
    boardOf('a').items.unshift(item('5'));
    busy('dragItems');
    pending();

    await drop('dragItems', 'itemsOrderChanged', { boardId: 'a', moved: { oldIndex: 0, newIndex: 1 } });

    expect(writes).to.deep.equal([]);
    expect(ids(store.state.boards.boardItems)).to.deep.equal(['5', '1', '2', '3']);
  });

  it('cancels a board move during a pending reload', async () => {
    file.boards.reverse();
    busy('dragBoards');
    pending();

    await drop('dragBoards', 'changeBoardsOrder', { oldIndex: 0, newIndex: 1 });

    expect(writes).to.deep.equal([]);
    expect(ids(store.state.boards.boardsList)).to.deep.equal(['b', 'a']);
    expect(store.state.boards.activeBoard.id).to.equal('a');
  });

  // starts a refresh and reports the source while it is still in flight
  const refreshWhileStarting = async (source, value = true) => {
    pending();
    const refreshing = refresh('a');
    busy(source, value);
    await refreshing;
  };

  const drags = { dragItems: 'itemsOrderChanged', dragBoards: 'changeBoardsOrder' };
  Object.entries(drags).forEach(([source, action]) => {
    it(`stays pending when ${source} starts during a refresh`, async () => {
      const moved = { oldIndex: 0, newIndex: 1 };

      await refreshWhileStarting(source);
      expect(store.state.reload.isPending).to.equal(true);

      await drop(source, action, action === 'itemsOrderChanged' ? { boardId: 'a', moved } : moved);
      expect(writes).to.deep.equal([]);
    });
  });

  it('stays pending when a drag starts and no boards are left', async () => {
    file.boards = [];

    await refreshWhileStarting('dragBoards');

    expect(store.state.reload.isPending).to.equal(true);
  });

  it('does not replace the items while one is being dragged', async () => {
    boardOf('a').items.unshift(item('5'));
    const fetching = store.dispatch('fetchBoardItems', 'a');
    busy('dragItems');
    await fetching;

    expect(ids(store.state.boards.boardItems)).to.deep.equal(['1', '2', '3']);
    expect(store.state.reload.isPending).to.equal(true);

    busy('dragItems', false);
    await refresh('a');
    expect(ids(store.state.boards.boardItems)).to.deep.equal(['5', '1', '2', '3']);
    expect(store.state.reload.isPending).to.equal(false);
  });

  it('does not replace the boards while one is being dragged', async () => {
    file.boards.reverse();
    const fetching = store.dispatch('fetchBoards');
    busy('dragBoards');
    await fetching;

    expect(ids(store.state.boards.boardsList)).to.deep.equal(['a', 'b']);
    expect(store.state.reload.isPending).to.equal(true);
  });

  it('leaves the board as it is when an item drag starts during a refresh', async () => {
    const { activeBoard } = store.state.boards;
    boardOf('a').items.unshift(item('5'));

    await refreshWhileStarting('dragItems');

    expect(store.state.boards.activeBoard).to.equal(activeBoard);
    expect(ids(store.state.boards.boardItems)).to.deep.equal(['1', '2', '3']);
  });

  it('does not blank a deleted board while a board is being dragged', async () => {
    file.boards.shift();

    await refreshWhileStarting('dragBoards');

    expect(ids(store.state.boards.boardItems)).to.deep.equal(['1', '2', '3']);
    expect(store.state.reload.isPending).to.equal(true);
  });

  it('opens a board even when remembering it fails, and still rejects', async () => {
    window.electronAPI.db.boards.setActiveBoard = () => Promise.reject(new Error('BACKLOG_FILE_UNAVAILABLE'));
    let error;

    await store.dispatch('setActiveBoard', 'b').catch((e) => { error = e; });

    expect(error.message).to.equal('BACKLOG_FILE_UNAVAILABLE');
    expect(store.state.boards.activeBoard.id).to.equal('b');
  });

  it('does not stay pending when new-item text is typed during a refresh', async () => {
    await refreshWhileStarting('newItem');

    expect(store.state.reload.isPending).to.equal(false);
  });

  it('keeps a reload that arrives during a refresh', async () => {
    pending();
    const refreshing = refresh('a');
    pending();
    await refreshing;

    expect(store.state.reload.isPending).to.equal(true);
  });

  const moves = {
    itemsOrderChanged: (moved) => ({ boardId: 'a', moved }),
    changeBoardsOrder: (moved) => moved,
  };
  Object.entries(moves).forEach(([action, payload]) => {
    it(`${action} cancelled on a deleted board leaves it active`, async () => {
      file.boards.shift();
      pending();

      await store.dispatch(action, payload({ oldIndex: 0, newIndex: 1 }));

      expect(writes).to.deep.equal([]);
      expect(ids(store.state.boards.boardsList)).to.deep.equal(['b']);
      expect(store.state.boards.activeBoard.id).to.equal('a');
      expect(store.state.reload.isPending).to.equal(true);

      expect(await refresh('a')).to.equal('b');
      expect(store.state.reload.isPending).to.equal(false);
    });
  });

  it('asks to save an item whose board is no longer listed, so that the save fails visibly', async () => {
    file.boards.shift();
    await store.dispatch('fetchBoards');
    window.electronAPI.db.boards.addItemToEnd = async (boardId, text) => { writes.push([boardId, text]); };

    await store.dispatch('addItem', { boardId: 'a', newItem: 'milk' });

    expect(writes).to.deep.equal([['a', 'milk']]);
  });

  it('adds to the top after a board reorder and a switch to Head', async () => {
    const added = [];
    const add = (end) => async (boardId, text) => { added.push([end, boardId, text]); };
    Object.assign(window.electronAPI.db.boards, {
      addItemToBegin: add('top'),
      addItemToEnd: add('bottom'),
    });
    window.electronAPI.db.items = { switchPrependNewItem: async () => {} };

    await store.dispatch('changeBoardsOrder', { oldIndex: 0, newIndex: 1 });
    file.boards.reverse();
    await store.dispatch('fetchBoards');
    await store.dispatch('switchPrependNewItem', { boardId: 'a', prependNewItem: true });
    await store.dispatch('addItem', { boardId: 'a', newItem: 'milk' });

    expect(added).to.deep.equal([['top', 'a', 'milk']]);
    expect(store.state.boards.activeBoard).to.equal(store.state.boards.boardsList[1]);
  });

  it('keeps the active board when the fetched list lacks it', async () => {
    const { activeBoard } = store.state.boards;
    file.boards.shift();

    await store.dispatch('fetchBoards');

    expect(store.state.boards.activeBoard).to.equal(activeBoard);
  });

  it('does not let typed new-item text block later moves', async () => {
    const moved = { oldIndex: 0, newIndex: 1 };
    busy('newItem');
    pending();

    await store.dispatch('itemsOrderChanged', { boardId: 'a', moved });
    expect(writes).to.deep.equal([]);

    await store.dispatch('itemsOrderChanged', { boardId: 'a', moved });
    expect(writes).to.deep.equal([['changeItemsOrder', 'a', moved]]);
  });
});
