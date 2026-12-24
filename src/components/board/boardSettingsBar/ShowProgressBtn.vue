<template>
  <div class="board-completion-btn">
    <Checkbox :key="failedSaves"
              v-model="showProgress"
              :disabled="isDisabled"
              size="small"
    >
      <span>{{$t("boardSettingsBar.show_progress")}}</span>
    </Checkbox>
  </div>
</template>

<script>
  export default {
    name: "ShowProgressBtn",
    props: ["isDisabled"],
    computed: {
      // redraws the checkbox with the saved value after a failed save
      failedSaves() {
        return this.$store.state.reload.failedSaves;
      },
      showProgress: {
        get() {
          return this.$store.state.boards.activeBoard.showProgress;
        },
        set(val) {
          this.$store.dispatch("switchShowProgress", {boardId: this.$store.state.boards.activeBoard.id, val});
          this.$bus.$emit("focusOnAddItem");
        }
      }
    }
  };
</script>

<style scoped>
  .board-completion-btn {
    user-select: none;
  }
</style>
