<template>
  <div class="row" style="margin-bottom: 20px;">
    <h2>
      {{$t('modals.updates')}}
    </h2>

    <Checkbox :key="failedSaves" v-model="showUpdates">
      {{$t('modals.check_updates_on_startup')}}
    </Checkbox>

    <Button :loading="loadingUpdates"
            :disabled="true"
            icon="ios-reload"
            style="width:300px;"
            @click="loadUpdates" v-if="!newVersionAvailable">
      <span v-if="!loadingUpdates">
        {{$t('modals.check_updates_now')}}
      </span>
      <span v-else>
        {{$t('modals.checking')}}
      </span>
    </Button>

    <Button type="success"
            v-if="newVersionAvailable"
            style="width:300px;"
            @click="open('http://backlog.cloud/download')">
      {{$t('modals.new_version')}}
    </Button>
  </div>
</template>

<script>
  import axios from 'axios';
  const version = (window.electronAPI && window.electronAPI.app.getVersion()) || "";

  export default {
    name: 'UpdatesCheckSettings',
    data () {
      return {
        loadingUpdates: false,
        newVersionAvailable: false
      };
    },
    computed: {
      // redraws the checkbox with the saved value after a failed save
      failedSaves () {
        return this.$store.state.reload.failedSaves;
      },
      showUpdates: {
        get () {
          return this.$store.state.settings.showUpdates;
        },
        async set (val) {
          try {
            await this.$store.dispatch('setShowUpdates', val);
          } catch (error) {
            // MainPage shows the message
          }
        }
      }
    },
    methods: {
      loadUpdates () {
        this.loadingUpdates = true;
        axios.get('https://api.github.com/repos/czytelny/backlog/releases/latest')
          .then(({data}) => {
            if (!data.tag_name) {
              return;
            }
            if (`v${version}` === data.tag_name) {
              this.$Message.info(this.$t('modals.you_have_latest_ver'));
            } else {
              this.newVersionAvailable = true;
            }
          })
          .finally(() => {
            this.loadingUpdates = false;
          });
      },
      open (link) {
        window.electronAPI.shell.openExternal(link);
      }
    }
  };
</script>

<style scoped>

</style>
