<template>
  <div>
    <div class="row">
      <Checkbox :key="failedSaves" v-model="darkTheme">
        {{$t('modals.dark_mode')}}
      </Checkbox>
    </div>
    <div class="row">
      <Checkbox :key="failedSaves" v-model="itemCreationDate">
        {{$t('modals.show_creation_date_for_each_item')}}
      </Checkbox>
    </div>
  </div>
</template>

<script>

  export default {
    name: 'GeneralSettings',
    computed: {
      // redraws the checkboxes with the saved values after a failed save
      failedSaves () {
        return this.$store.state.reload.failedSaves;
      },
      darkTheme: {
        get () {
          return this.$store.state.settings.darkTheme;
        },
        set (val) {
          this.saveSetting('setDarkTheme', val);
        }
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

<style scoped>
  .row {
    margin: 7px 0;
  }
</style>
