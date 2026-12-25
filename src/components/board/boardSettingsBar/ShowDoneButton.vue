<template>
  <div class="showDoneButton">
    <Checkbox :key="failedSaves"
              :model-value="showDone"
              :disabled="isDisabled"
              size="small"
              @on-change="switchShowDone">
      <span>{{$t('boardSettingsBar.show_done')}}</span>
    </Checkbox>
  </div>

</template>

<script>
  export default {
    name: 'ShowDoneButton',
    props: ['isDisabled'],
    methods: {
      switchShowDone () {
        this.$store.dispatch('switchShowDone',
          {
            boardId: this.$store.state.boards.activeBoard.id,
            showDone: !this.showDone
          });
        this.$bus.$emit('focusOnAddItem');
      }
    },
    computed: {
      // redraws the checkbox with the saved value after a failed save
      failedSaves () {
        return this.$store.state.reload.failedSaves
      },
      showDone () {
        return this.$store.state.boards.activeBoard.showDone
      }
    }
  }
</script>

<style scoped>
  .showDoneButton {
    user-select: none;
  }
</style>
