<template>
  <Modal id="keymap-modal"
         :model-value="isVisible"
         :title="$t('modals.key_bindings')"
         @on-visible-change="visibleChange"
  >
    <div class="keymap">
      <WindowsKeys v-if="isWindows || isLinux"/>
      <MacKeys v-if="isMac"/>
    </div>
    <template #footer>
      <Button type="text" @click="resetToDefaults">{{$t('modals.reset_to_defaults')}}</Button>
      <Button size="large" @click="closeModal">{{$t("common.close")}}</Button>
    </template>
  </Modal>
</template>

<script>
  import WindowsKeys from './WindowsKeys.vue';
  import MacKeys from './MacKeys.vue';

  export default {
    name: 'KeyMapModal',
    components: {MacKeys, WindowsKeys},
    computed: {
      isVisible () {
        return this.$store.state.modals.keymap.isVisible;
      },
      system () {
        return this.$store.state.modals.keymap.system;
      },
      isWindows () {
        return this.system.includes('win');
      },
      isMac () {
        return this.system.includes('mac');
      },
      isLinux () {
        return this.system.includes('linux');
      }
    },
    methods: {
      resetToDefaults () {
        this.$Modal.confirm({
          title: this.$t('modals.resetConfirm'),
          okText: this.$t('modals.reset'),
          cancelText: this.$t('common.cancel'),
          closable: true,
          content: `<p>${this.$t('modals.you_are_going_to_reset')}</p>
                    <p>${this.$t('modals.are_you_sure')}</p>`,
          onOk: async () => {
            try {
              await this.$store.dispatch('resetKeyBindings');
            } catch (error) {
              // MainPage shows the message
              return;
            }
            this.$store.dispatch('fetchSettings');
            this.$Message.success(this.$t('modals.key_bindings_cleared_out'));
          }
        });
      },
      visibleChange (isVisible) {
        if (!isVisible) {
          this.closeModal();
        }
      },
      closeModal () {
        this.$store.dispatch('hideKeymapModal');
      }
    }
  };
</script>

<style>

  .close-icon {
    position: absolute;
    right: 16px;
    top: 16px;
    cursor: pointer;
  }

  table {
    width: 100%;
    border-collapse: collapse;
  }

  thead {
    font-weight: bold;
    border-bottom: 1px solid var(--border-light);
    margin-bottom: 4px;
  }

  thead td {
    padding: 4px 0;
  }

  .header {
    margin-bottom: 16px;
  }

  tbody tr {
    border-bottom: 1px solid var(--border-lighter);
    cursor: pointer;
    border-radius: 4px;
    padding: 4px;
    transition: all .3s;
  }

  tbody tr:hover {
    background-color: var(--bg-hover);
  }

  .keymap {
    position: relative;
    width: 500px;
    border-radius: 4px;
    padding: 8px;
  }
</style>
