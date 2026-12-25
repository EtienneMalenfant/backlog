import { describe, it, expect } from 'vitest';
import Vue from 'vue';
import { createLocalVue, shallowMount } from '@vue/test-utils';
import BoardContent from '@/components/board/BoardContent.vue';
import NewItemInput from '@/components/board/NewItemInput.vue';
import BoardItem from '@/components/board/item/BoardItem.vue';
import Menu from '@/components/menu/Menu.vue';

const unavailable = () => Promise.reject(new Error('BACKLOG_FILE_UNAVAILABLE'));

// A stand-in for the component, recording in `calls` what the method does.
// `results` maps an action name to a function returning its result.
function fakeComponent(data, results = {}) {
  const calls = [];
  const record = (name) => (...args) => { calls.push([name, ...args]); };
  return {
    calls,
    names: () => calls.map(([name]) => name),
    count: (name) => calls.filter((call) => call[0] === name).length,
    boardId: 'a',
    $store: {
      dispatch: async (action, payload) => {
        calls.push([action, payload]);
        return results[action] ? results[action]() : undefined;
      },
    },
    $Message: { success: record('success') },
    $t: (key) => key,
    $emit: record('$emit'),
    $bus: { $emit: record('$bus.$emit') },
    $nextTick: (cb) => Promise.resolve().then(cb),
    ...data,
  };
}

describe('keeping text when a save fails', () => {
  describe('NewItemInput.submitNewItem', () => {
    const submit = (vm) => NewItemInput.methods.submitNewItem.call(vm);
    const input = (results) => fakeComponent({ newItem: 'milk', isSubmittingNewItem: false }, results);

    it('keeps the text when the save fails', async () => {
      const vm = input({ addItem: unavailable });
      await submit(vm);
      expect(vm.newItem).to.equal('milk');
      expect(vm.count('success')).to.equal(0);
      expect(vm.isSubmittingNewItem).to.equal(false);
    });

    it('clears the text once the item is saved', async () => {
      const added = { id: 'new' };
      const vm = input({ addItem: () => added });
      await submit(vm);
      expect(vm.newItem).to.equal('');
      expect(vm.count('success')).to.equal(1);
      expect(vm.calls).to.deep.include(['addItem', { boardId: 'a', newItem: 'milk' }]);
      expect(vm.calls).to.deep.include(['$emit', 'itemAdded', added]);
      expect(vm.isSubmittingNewItem).to.equal(false);
    });

    it('adds the item once when submitted twice', async () => {
      const vm = input({ addItem: () => ({ id: 'new' }) });
      await Promise.all([submit(vm), submit(vm)]);
      expect(vm.count('addItem')).to.equal(1);
    });

    it('keeps what was typed during the save', async () => {
      const vm = input({ addItem: () => { vm.newItem = 'milk and eggs'; return { id: 'new' }; } });
      await submit(vm);
      expect(vm.newItem).to.equal('milk and eggs');
      expect(vm.count('success')).to.equal(1);
    });
  });

  describe('NewItemInput keys', () => {
    const press = (type, init) => {
      let submits = 0;
      const localVue = createLocalVue();
      localVue.directive('shortkey', {});
      const wrapper = shallowMount(NewItemInput, {
        localVue,
        stubs: ['Tooltip'],
        methods: { submitNewItem() { submits += 1; } },
        mocks: {
          $t: (key) => key,
          $bus: { $on() {} },
          $route: { params: { boardId: 'a' } },
          $store: {
            commit() {},
            state: {
              boards: { activeBoard: {}, isSubmittingNewItem: false },
              reload: { failedSaves: 0 },
              settings: { keyBindings: { newItemFocus: { mac: [], win: [] } } },
              modals: { keymap: { system: 'linux' } },
            },
          },
        },
      });
      const event = new window.KeyboardEvent(type, { key: 'Enter', ...init });
      wrapper.find('input').element.dispatchEvent(event);
      wrapper.destroy();
      return submits;
    };

    it('submits when Enter is pressed', () => {
      expect(press('keydown')).to.equal(1);
    });

    it('ignores the release of an Enter pressed in another field', () => {
      expect(press('keyup')).to.equal(0);
    });

    it('ignores a held Enter', () => {
      expect(press('keydown', { repeat: true })).to.equal(0);
    });

    it('ignores the Enter that ends a text composition', () => {
      expect(press('keydown', { isComposing: true })).to.equal(0);
    });
  });

  describe('BoardItem.saveAndClose', () => {
    const save = (vm) => BoardItem.methods.saveAndClose.call(vm);
    const editor = (draftText, results) => {
      const vm = fakeComponent({ itemId: '1', draftText }, results);
      vm.turnOffEditing = () => { vm.calls.push(['turnOffEditing']); };
      return vm;
    };

    it('stays open with its text when the save fails', async () => {
      const vm = editor('new text', { changeItemVal: unavailable });
      await save(vm);
      expect(vm.count('turnOffEditing')).to.equal(0);
      expect(vm.draftText).to.equal('new text');
    });

    it('closes after the saved text is fetched', async () => {
      const vm = editor('new text');
      await save(vm);
      expect(vm.names()).to.deep.equal(['changeItemVal', 'fetchBoardItems', 'turnOffEditing']);
      expect(vm.calls[0][1]).to.deep.equal({ boardId: 'a', itemId: '1', newVal: 'new text' });
    });

    it('stays open with what was typed during the save', async () => {
      const vm = editor('new text', { changeItemVal: () => { vm.draftText = 'newer text'; } });
      await save(vm);
      expect(vm.names()).to.deep.equal(['changeItemVal', 'fetchBoardItems']);
      expect(vm.draftText).to.equal('newer text');
    });

    it('closes without saving when the text is blank', async () => {
      const vm = editor('  ');
      await save(vm);
      expect(vm.names()).to.deep.equal(['turnOffEditing']);
    });
  });

  describe('BoardItem.removeItem', () => {
    it('does not report success when the save fails', async () => {
      const vm = fakeComponent({ itemId: '1' }, { removeItem: unavailable });
      await BoardItem.methods.removeItem.call(vm);
      expect(vm.names()).to.deep.equal(['removeItem']);
    });
  });

  describe('BoardContent', () => {
    const board = ({ busy = {}, filter = '' } = {}) => new Vue({
      ...BoardContent,
      created() {},
      render: (h) => h(),
      beforeCreate() {
        this.$store = {
          state: {
            boards: {
              activeBoard: { showDone: false },
              boardItems: [{ id: '1', text: 'milk', isDone: true }, { id: '2', text: 'eggs', isDone: false }],
              findItem: { itemText: filter },
            },
            reload: { busy },
          },
        };
      },
    });
    const displayed = (vm) => vm.filteredBoardItems.filter(vm.shouldBeDisplayed).map(({ id }) => id);
    const editing = { 'item:1': { boardId: 'a', itemId: '1' } };

    it('hides done items', () => {
      expect(displayed(board())).to.deep.equal(['2']);
    });

    it('keeps showing an item being edited once it is done', () => {
      expect(displayed(board({ busy: editing }))).to.deep.equal(['1', '2']);
    });

    it('keeps showing an item being edited that the filter excludes', () => {
      expect(displayed(board({ busy: editing, filter: 'eggs' }))).to.deep.equal(['1', '2']);
    });
  });

  describe('Menu.boardsRearranged', () => {
    const rearrange = async (results) => {
      const vm = fakeComponent({}, results);
      await Menu.methods.boardsRearranged.call(vm, { moved: {} });
      return vm.names();
    };

    // the main process resolves a cancelled move like a saved one
    it('fetches the boards after a move', async () => {
      expect(await rearrange()).to.deep.equal(['changeBoardsOrder', 'fetchBoards']);
    });

    it('fetches the boards after a failed move', async () => {
      expect(await rearrange({ changeBoardsOrder: unavailable })).to.deep.equal(['changeBoardsOrder', 'fetchBoards']);
    });
  });
});
