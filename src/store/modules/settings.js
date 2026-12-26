import settingsRepository from './../../repositories/settingsRepository';

export const THEMES = ['light', 'dark', 'system'];

const state = {
  wasImported: true,
  itemCreationDate: true,
  prependNewItems: true,
  stickBoardsOnTop: false,
  markdownMode: true,
  dbLocation: '',
  theme: undefined,
  // saved by older versions, only read when no theme was chosen since
  darkTheme: undefined,
  keyBindings: settingsRepository.keyBindings,
  token: '',
  username: '',
  language: '',
  languages: [
    {
      code: 'ptBR',
      label: 'Brazilian Portuguese',
    },
    {
      code: 'zh',
      label: '中文',
    },
    {
      code: 'en',
      label: 'English',
    }, {
      code: 'hr',
      label: 'Croatian',
    },
    {
      code: 'pl',
      label: 'Polish',
    },
  ],
};

const getters = {
  theme({theme, darkTheme}) {
    if (THEMES.includes(theme)) return theme;
    if (typeof darkTheme === 'boolean') return darkTheme ? 'dark' : 'light';
    return 'system';
  },
};

const mutations = {
  SET_SETTINGS(state, settings) {
    state.keyBindings = {...state.keyBindings, ...settings.keyBindings};
    // files saved by older versions contain the location on one of the computers
    Object.assign(state, settings, {dbLocation: state.dbLocation});
  },
  SET_DB_LOCATION(state, newDbLocation) {
    state.dbLocation = newDbLocation;
  },
  SET_THEME(state, val) {
    state.theme = val;
  },
  SET_ITEM_CREATION_DATE(state, val) {
    state.itemCreationDate = val;
  },
  SET_LANGUAGE(state, val) {
    state.language = val;
  },
};

const actions = {
  async fetchSettings({commit}) {
    const settings = await settingsRepository.getAppSettings();
    commit('SET_CLOUD_TOKEN', settings.token);
    commit('SET_CLOUD_USER', settings.username);
    commit('SET_CLOUD_LAST_SYNC', settings.lastSync);
    commit('SET_SETTINGS', settings);
  },
  // not saved: it differs on each computer sharing the file
  setDbLocation({commit}, dbLocation) {
    commit('SET_DB_LOCATION', dbLocation);
  },
  async setTheme({commit}, theme) {
    await settingsRepository.updateAppSettings({theme});
    commit('SET_THEME', theme);
  },
  async setItemCreationDate({commit}, itemCreationDate) {
    await settingsRepository.updateAppSettings({itemCreationDate});
    commit('SET_ITEM_CREATION_DATE', itemCreationDate);
  },
  async setupKeyBindings() {
    const hasKeyBindings = await settingsRepository.hasKeyBindingsProperty();
    if (!hasKeyBindings) {
      await settingsRepository.setupKeyBindings();
    } else {
      const repoKeys = await settingsRepository.getKeyBindings();
      for (let property in settingsRepository.keyBindings) {
        if (!repoKeys[property]) {
          await settingsRepository.addKeyBinding(property, settingsRepository.keyBindings[property]);
        }
      }
    }
  },
  async changeLanguage({commit}, code) {
    await settingsRepository.updateAppSettings({language: code});
    commit('SET_LANGUAGE', code);
  },
  async resetKeyBindings() {
    await settingsRepository.setupKeyBindings();
  },
  async updateKeyBinding(context, {id, combination, isMac}) {
    await settingsRepository.updateKeyBinding(id, combination, isMac);
  },
};

export default {
  state,
  getters,
  mutations,
  actions,
};
