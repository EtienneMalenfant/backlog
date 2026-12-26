import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createStore } from 'vuex';
import { mount } from '@vue/test-utils';
import { Checkbox } from 'view-ui-plus';
import boards from '@/store/modules/boards';
import cloud from '@/store/modules/cloud';
import reload from '@/store/modules/reload';
import settings from '@/store/modules/settings';
import DatabaseLocation from '@/components/modals/settings/DatabaseLocation.vue';
import GeneralSettings from '@/components/modals/settings/GeneralSettings.vue';
import SettingsModal from '@/components/modals/settings/SettingsModal.vue';
import KeyMapModal from '@/components/modals/keyBindings/KeyMapModal.vue';
import LanguageModal from '@/components/modals/LanguageModal.vue';

const clone = (value) => JSON.parse(JSON.stringify(value));
const fresh = (module) => ({ ...module, state: clone(module.state) });
const flush = () => new Promise((resolve) => setTimeout(resolve));

const UNAVAILABLE = 'BACKLOG_FILE_UNAVAILABLE: ENOENT';

describe('settings', () => {
  let store;
  let file;
  let writes;
  let messages;
  let locale;
  let previousApi;
  let mounted;
  // called at each save; rejects to make it fail
  let onSave;

  const save = (name, change) => async (...args) => {
    await onSave();
    writes.push([name, ...args]);
    change(...args);
  };

  // like the main process, which reports the failure before the save rejects
  const failSave = async () => {
    store.commit('ADD_FAILED_SAVE');
    throw new Error(UNAVAILABLE);
  };

  beforeEach(async () => {
    previousApi = window.electronAPI;
    writes = [];
    messages = [];
    locale = { locale: 'en' };
    onSave = async () => {};
    file = {
      dbLocation: '/other/computer/backlog.json',
      darkTheme: false,
      itemCreationDate: true,
      language: 'en',
      keyBindings: {},
      token: '',
      username: '',
    };
    window.electronAPI = {
      app: { getUserDataPath: () => '/this/computer/backlog.json' },
      dialog: { showOpen: async () => ({ filePaths: ['backup.json'] }) },
      fs: { readFile: async () => '{"boards": []}' },
      db: {
        boards: {
          getList: async () => [],
          importDbFromJSON: save('importDbFromJSON', () => {}),
        },
        settings: {
          getAppSettings: async () => clone(file),
          updateAppSettings: save('updateAppSettings', (props) => Object.assign(file, props)),
          setupKeyBindings: save('setupKeyBindings', () => {}),
        },
      },
    };
    store = createStore({
      modules: {
        boards: fresh(boards),
        cloud: fresh(cloud),
        reload: fresh(reload),
        settings: fresh(settings),
      },
    });
  });

  afterEach(() => {
    if (mounted) mounted.unmount();
    mounted = null;
    window.electronAPI = previousApi;
  });

  const mocks = () => ({
    $store: store,
    $t: (key) => key,
    $i18n: locale,
    $Message: {
      success: (text) => messages.push(['success', text]),
      error: ({ content }) => messages.push(['error', content]),
    },
  });
  // in the page, or its checkboxes would not react to clicks
  const mountWith = (component) => {
    mounted = mount(component, {
      global: { mocks: mocks(), stubs: ['Input', 'Button'], components: { Checkbox } },
      attachTo: document.body,
    });
    return mounted;
  };

  describe('database location', () => {
    const shown = () => store.state.settings.dbLocation;

    it('is never saved', async () => {
      mountWith(DatabaseLocation);
      await flush();
      expect(writes).to.deep.equal([]);
      expect(shown()).to.equal('/this/computer/backlog.json');
    });

    it('is the one of this computer when the settings load first', async () => {
      await store.dispatch('fetchSettings');
      mountWith(DatabaseLocation);
      expect(shown()).to.equal('/this/computer/backlog.json');
    });

    it('is the one of this computer when the settings load later and again', async () => {
      mountWith(DatabaseLocation);
      await store.dispatch('fetchSettings');
      expect(shown()).to.equal('/this/computer/backlog.json');
      file.darkTheme = true;
      await store.dispatch('fetchSettings');
      expect(shown()).to.equal('/this/computer/backlog.json');
      expect(store.state.settings.darkTheme).to.equal(true);
    });
  });

  [
    ['itemCreationDate', GeneralSettings, 0, ['success', 'modals.setting_updated']],
  ].forEach(([name, component, index, message]) => {
    describe(`${name} checkbox`, () => {
      let wrapper;
      const input = () => wrapper.findAll('input[type="checkbox"]')[index].element;

      beforeEach(async () => {
        await store.dispatch('fetchSettings');
        wrapper = mountWith(component);
      });

      it('changes the setting and reports it only once saved', async () => {
        const before = file[name];
        let finish;
        onSave = () => new Promise((resolve) => { finish = resolve; });

        input().click();
        await flush();
        expect(store.state.settings[name]).to.equal(before);
        expect(messages).to.deep.equal([]);

        finish();
        await flush();
        expect(store.state.settings[name]).to.equal(!before);
        expect(input().checked).to.equal(!before);
        expect(messages).to.deep.equal(message ? [message] : []);
      });

      it('shows the saved value and no success after a failed save', async () => {
        const before = file[name];
        onSave = failSave;

        input().click();
        await flush();

        expect(store.state.settings[name]).to.equal(before);
        expect(input().checked).to.equal(before);
        expect(messages).to.deep.equal([]);
      });
    });
  });

  describe('theme', () => {
    let wrapper;
    const selected = () => wrapper.findAll('.theme-button')
      .filter((button) => button.attributes('aria-pressed') === 'true')
      .map((button) => button.attributes('data-theme'));
    const load = async (saved) => {
      delete file.darkTheme;
      Object.assign(file, saved);
      await store.dispatch('fetchSettings');
      wrapper = mountWith(GeneralSettings);
    };
    const choose = async (theme) => {
      await wrapper.find(`[data-theme="${theme}"]`).trigger('click');
      await flush();
    };

    [
      ['system by default', {}, 'system'],
      ['dark when the old checkbox was checked', { darkTheme: true }, 'dark'],
      ['light when the old checkbox was unchecked', { darkTheme: false }, 'light'],
      ['the chosen one, whatever the old checkbox was', { darkTheme: true, theme: 'system' }, 'system'],
      ['system when the saved value is unknown', { theme: 'sepia' }, 'system'],
    ].forEach(([title, saved, expected]) => {
      it(`is ${title}`, async () => {
        await load(saved);
        expect(store.getters.theme).to.equal(expected);
        expect(selected()).to.deep.equal([expected]);
      });
    });

    it('changes and reports it once saved', async () => {
      await load({});
      await choose('dark');
      expect(writes).to.deep.equal([['updateAppSettings', { theme: 'dark' }]]);
      expect(selected()).to.deep.equal(['dark']);
      expect(messages).to.deep.equal([['success', 'modals.setting_updated']]);
    });

    it('saves nothing when the selected theme is chosen again', async () => {
      await load({ theme: 'dark' });
      await choose('dark');
      expect(writes).to.deep.equal([]);
      expect(messages).to.deep.equal([]);
    });

    it('stays the same after a failed save', async () => {
      await load({ theme: 'light' });
      onSave = failSave;
      await choose('dark');
      expect(selected()).to.deep.equal(['light']);
      expect(messages).to.deep.equal([]);
    });
  });

  describe('language', () => {
    const change = async () => {
      LanguageModal.methods.changeLocale.call(mocks(), 'pl');
      await flush();
    };

    it('changes once saved', async () => {
      await change();
      expect(locale.locale).to.equal('pl');
      expect(store.state.settings.language).to.equal('pl');
    });

    it('stays the same after a failed save', async () => {
      onSave = failSave;
      await change();
      expect(locale.locale).to.equal('en');
    });
  });

  describe('resetting the key bindings', () => {
    const reset = async () => {
      let confirm;
      KeyMapModal.methods.resetToDefaults.call({
        ...mocks(), $Modal: { confirm: (options) => { confirm = options.onOk; } },
      });
      confirm();
      await flush();
    };

    it('reports success once saved', async () => {
      await reset();
      expect(messages).to.deep.equal([['success', 'modals.key_bindings_cleared_out']]);
    });

    it('does not report success after a failed save', async () => {
      onSave = failSave;
      await reset();
      expect(messages).to.deep.equal([]);
    });
  });

  describe('importing a backup', () => {
    const importBackup = async () => {
      SettingsModal.methods.importBackup.call(mocks());
      await flush();
    };

    it('leaves the message to MainPage when the file is unavailable', async () => {
      // as Electron passes it on
      onSave = async () => {
        throw new Error(`Error invoking remote method 'db:boards:importDbFromJSON': Error: ${UNAVAILABLE}`);
      };
      await importBackup();
      expect(messages).to.deep.equal([]);
    });

    it('shows other errors, such as invalid JSON', async () => {
      window.electronAPI.fs.readFile = async () => '{"boards": [';
      await importBackup();
      expect(messages).to.have.length(1);
      expect(messages[0][0]).to.equal('error');
      expect(messages[0][1]).to.include('JSON');
    });

    it('reports a successful import', async () => {
      await importBackup();
      expect(messages).to.deep.equal([['success', 'modals.file_imported_success']]);
    });
  });
});
