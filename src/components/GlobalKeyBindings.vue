<template>
  <div style="display:none;">
    <button v-shortkey="nextTabShortcuts"
            @shortkey="activateNextTab"/>
    <button
      v-shortkey="prevTabShortcuts"
      @shortkey="activatePreviousTab"/>

    <button v-shortkey="showKeymapShortcut"
            @shortkey="showKeymap"/>

    <button v-shortkey="newBoardModalShortcut"
            @shortkey="showNewBoardModal"/>

    <button v-shortkey="findItemShortcut"
            @shortkey="showFindItemModal"/>
  </div>
</template>

<script>
  export default {
    name: 'GlobalKeyBindings',
    computed: {
      newBoardModalShortcut () {
        return this.$store.state.settings.keyBindings.addNewBoard;
      },
      findItemShortcut () {
        return this.$store.state.settings.keyBindings.showFindItem;
      },
      showKeymapShortcut () {
        return this.$store.state.settings.keyBindings.showKeymap;
      },
      nextTabShortcuts () {
        return this.$store.state.settings.keyBindings.nextTab;
      },
      prevTabShortcuts () {
        return this.$store.state.settings.keyBindings.prevTab;
      }
    },
    methods: {
      activateNextTab () {
        this.activateTab(1);
      },
      activatePreviousTab () {
        this.activateTab(-1);
      },
      activateTab (offset) {
        const {boardsList} = this.$store.state.boards;
        const current = boardsList.findIndex((board) => board.id === this.$route.params.boardId);
        const board = current === -1 ? undefined : boardsList[current + offset];
        if (board) {
          this.$router.push(`/board/${board.id}`);
          this.$store.dispatch('setActiveBoard', board.id);
        }
      },
      showKeymap () {
        this.$store.dispatch('showKeymapModal');
      },
      showNewBoardModal () {
        this.$store.dispatch('showNewBoardModal');
      },
      showFindItemModal () {
        this.$store.dispatch('showFindItemModal');
        this.$store.dispatch('fetchRawBoards');
      }
    }

  };
</script>

<style scoped>

</style>
