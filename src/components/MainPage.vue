<template>
  <div class="main-page">
    <BoardsMenu/>
    <router-view v-slot="{Component}">
      <transition
          name="fade"
          mode="out-in"
          :duration="50"
      >
        <component :is="Component" :key="activeBoardId"/>
      </transition>
    </router-view>
    <new-board-modal/>
    <rename-board-modal/>
    <duplicate-board-modal/>
    <find-item-modal/>
    <settings-modal/>
    <key-map-modal/>
    <cloud-modal/>
    <language-modal/>
  </div>
</template>

<script>
  import BoardsMenu from './menu/Menu.vue';
  import NewBoardModal from './modals/NewBoardModal.vue';
  import RenameBoardModal from './modals/RenameBoardModal.vue';
  import SettingsModal from './modals/settings/SettingsModal.vue';
  import FindItemModal from './modals/FindItemModal.vue';
  import KeyMapModal from './modals/keyBindings/KeyMapModal.vue';
  import DuplicateBoardModal from './modals/DuplicateBoardModal.vue';
  import CloudModal from './modals/CloudModal.vue';
  import cloudMixin from './../cloudMixin';
  import LanguageModal from './modals/LanguageModal.vue';


  export default {
    name: 'MainPage',
    mixins: [cloudMixin],
    components: {
      LanguageModal,
      CloudModal,
      DuplicateBoardModal,
      FindItemModal, SettingsModal, RenameBoardModal, NewBoardModal, BoardsMenu, KeyMapModal,
    },
    data() {
      return {
        isStarted: false,
      };
    },
    async created() {
      const {events} = window.electronAPI.db;
      events.onReloaded(() => this.$store.commit('SET_RELOAD_PENDING', true));
      events.onSaveFailed(this.showSaveError);

      this.$store.dispatch('setSystem', window.navigator.platform.toLowerCase());
      await this.$store.dispatch('fetchSettings');
      await this.$store.dispatch('setupKeyBindings');

      // this.versionCheck()
      await this.$store.dispatch('fetchBoards');
      if (this.$store.state.settings.token && this.$store.state.settings.username) {
        this.initialSyncBoards();
        setTimeout(this.patchSyncBoards, 1000 * 30);
      }
      if (!this.$store.state.settings.language) {
        this.$store.dispatch('showLanguageModal');
      } else {
        this.$i18n.locale = this.$store.state.settings.language;
      }
      await this.$store.dispatch('fetchActiveBoard');
      const target = `/board/${this.activeBoardId}`;
      if (this.$route.path !== target) {
        await this.$router.push({path: target});
      }
      this.$nextTick().then(() => this.$bus.$emit('appInit', this.selectedTab));
      this.isStarted = true;
    },
    computed: {
      activeBoardId() {
        return this.$store.state.boards.activeBoard.id;
      },
      shouldRefresh() {
        return this.isStarted && this.$store.getters.canRefresh;
      },
    },
    watch: {
      shouldRefresh(shouldRefresh) {
        if (shouldRefresh) {
          this.refreshScreen();
        }
      },
    },
    methods: {
      showSaveError(code) {
        this.$store.commit('ADD_FAILED_SAVE');
        const key = code === 'BACKLOG_BOARD_MISSING' ? 'board_missing' : 'file_unavailable';
        // the default 1.5 seconds is too short to read these
        this.$Message.error({content: this.$t(`database.${key}`), duration: 6});
      },
      async refreshScreen() {
        const shownBoardId = this.$route.params.boardId;
        const boardId = await this.$store.dispatch('refreshFromDatabase', shownBoardId);
        const {language} = this.$store.state.settings;
        if (language) {
          this.$i18n.locale = language;
        }
        if (this.$route.params.boardId !== shownBoardId) {
          // another board was opened during the refresh, which loaded the previous one
          this.$store.commit('SET_RELOAD_PENDING', true);
          return;
        }
        // undefined when no boards are left
        if (boardId && boardId !== shownBoardId) {
          this.$router.replace({path: `/board/${boardId}`});
        }
      },
    },
  };
</script>

<style>
  .main-page {
    display: flex;
    margin-top: 32px;
  }

  .text-uppercase {
    text-transform: uppercase;
  }
</style>
