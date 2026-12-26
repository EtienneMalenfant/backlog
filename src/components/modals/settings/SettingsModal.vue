<template>
  <Modal :model-value="isVisible"
         :title="$t('modals.settings')"
         @on-ok="closeModal"
         @on-visible-change="visibleChange"
         :okText="$t('common.add')"
         :scrollable="true"
  >
    <div class="settings">
      <div class="title">
        <h2>Backlog</h2>
        <h6>v{{currentVersion}}</h6>
      </div>

      <h2>
        {{$t('modals.general_settings')}}
      </h2>
      <div>
        <Button @click="changeLanguage" icon="md-globe">
          {{$t('modals.change_app_lang')}}
        </Button>
      </div>
      <general-settings/>

      <h2>
        {{$t('modals.data')}}
      </h2>
      <database-location/>
      <div class="buttons">
        <Button @click="createBackup"
                icon="ios-download-outline"
        >
          {{$t('modals.create_backup')}}
        </Button>
        <Button @click="importBackup"
                icon="ios-arrow-round-up"
        >
          {{$t('modals.import_backup')}}
        </Button>
      </div>
    </div>

    <template #footer>
      <Button size="large" @click="closeModal">
        {{$t('common.close')}}
      </Button>
    </template>
  </Modal>
</template>

<script>
  import boardsRepository from "@/repositories/boardsRepository";
  import GeneralSettings from "./GeneralSettings.vue";
  import DatabaseLocation from "./DatabaseLocation.vue";

  export default {
    name: "settings-modal",
    components: {
      DatabaseLocation,
      GeneralSettings,
    },
    computed: {
      isVisible() {
        return this.$store.state.modals.settings.isVisible;
      },
      currentVersion() {
        return this.$store.state.modals.settings.currentVersion;
      },
    },
    data() {
      return {};
    },
    methods: {
      changeLanguage() {
        this.$store.dispatch("showLanguageModal");
      },
      createBackup() {
        const vm = this;
        window.electronAPI.dialog.showSave({
          filters: [
            {name: "json", extensions: ["json"]},
          ],
        }).then((result) => {
          if (result.canceled || !result.filePath) {
            return;
          }
          boardsRepository
            .exportDbToJSON(result.filePath)
            .then(() => {
              vm.$Message.success(vm.$t('modals.file_saved_success'));
            })
            .catch((err) => {
              vm.$Message.error({content: err.message, duration: 0, closable: true});
            });
        });
      },
      importBackup() {
        const vm = this;
        window.electronAPI.dialog.showOpen({
          properties: ["openFile"],
          filters: [
            {name: "json", extensions: ["json"]},
          ],
        }).then((result) => {
          if (result.canceled || !result.filePaths || !result.filePaths[0]) {
            return;
          }
          boardsRepository.importDbFromJSON(result.filePaths[0])
            .then(() => {
              vm.$Message.success(vm.$t('modals.file_imported_success'));
              vm.$store.dispatch("fetchBoards");
            })
            .catch((err) => {
              // MainPage shows the message
              if (err.message.includes("BACKLOG_FILE_UNAVAILABLE")) {
                return;
              }
              vm.$Message.error({content: err.message, duration: 0, closable: true});
            });
        });
      },
      visibleChange(isVisible) {
        if (!isVisible) {
          this.closeModal();
        }
      },
      showSuccessNotification() {
        this.$Message.success(this.$t('modals.setting_updated'));
      },
      closeModal() {
        this.$store.dispatch("hideSettingsModal");
      },
      openSaveDialog(boardId) {
        const vm = this;
        window.electronAPI.dialog.showSave({
          filters: [
            {name: "JSON", extensions: ["json"]},
          ],
        }).then((result) => {
          if (result.canceled || !result.filePath) {
            return;
          }
          boardsRepository
            .exportBoardToJSON(result.filePath, boardId)
            .then(() => {
              vm.$Message.success(vm.$t('modals.file_saved_success'));
            })
            .catch((err) => {
              vm.$Message.error({content: err.message, duration: 0, closable: true});
            });
        });
      },
    },
  };
</script>

<style scoped>
  /* the same space between all lines, including those of the components inside */
  .settings {
    display: flex;
    flex-direction: column;
    gap: 14px;
  }

  .settings > h2 {
    margin-top: 10px;
  }

  .title {
    display: flex;
    justify-content: center;
    align-items: baseline;
    border-bottom: 1px solid var(--border-lighter);
    padding-bottom: 14px;
    font-size: 1.5em;
  }

  .buttons {
    display: flex;
    gap: 8px;
  }
</style>
