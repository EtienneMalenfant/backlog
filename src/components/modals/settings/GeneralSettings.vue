<template>
  <!-- no element around the lines: SettingsModal spaces them -->
  <theme-setting @change="saveSetting('setTheme', $event)"/>
  <div>
    <Checkbox :key="failedSaves" v-model="itemCreationDate">
      {{$t('modals.show_creation_date_for_each_item')}}
    </Checkbox>
  </div>
</template>

<script>
  import ThemeSetting from './ThemeSetting.vue';

  export default {
    name: 'GeneralSettings',
    components: {ThemeSetting},
    computed: {
      // redraws the checkbox with the saved value after a failed save
      failedSaves () {
        return this.$store.state.reload.failedSaves;
      },
      itemCreationDate: {
        get () {
          return this.$store.state.settings.itemCreationDate;
        },
        set (val) {
          this.saveSetting('setItemCreationDate', val);
        }
      }
    },
    methods: {
      async saveSetting (action, val) {
        try {
          await this.$store.dispatch(action, val);
        } catch (error) {
          // MainPage shows the message
          return;
        }
        this.showSuccessNotification();
      },
      showSuccessNotification () {
        this.$Message.success(this.$t('modals.setting_updated'));
        this.$emit('settingsUpdated');
      }
    }
  };
</script>
