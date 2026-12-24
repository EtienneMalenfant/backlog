import { expect } from 'chai';
import NewItemInput from '@/components/board/NewItemInput.vue';
import BoardItem from '@/components/board/item/BoardItem.vue';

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
});
