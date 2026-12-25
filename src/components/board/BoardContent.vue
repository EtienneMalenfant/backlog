<template>
  <div class="board-content-container">
    <div class="board-top-actions"
         :class="{'smaller' : !isProgressVisible}">
      <NewItemInput @itemAdded="scrollToNewItem"/>
      <BoardSettings :isDisabled="isBoardItemsEmpty"
                     :boardId="boardId"/>

      <StatusBar :board-items="boardItems"
                 class="invisible"
                 :class="{'visible' : isProgressVisible}"
                 v-if="!isBoardItemsEmpty"/>
    </div>

    <div v-if="isBoardItemsEmpty" class="info">
      <div><Icon type="ios-paper" size="48"/> </div>
      <h1>{{$t("board.no_items_yet")}}</h1>
      <h4>{{$t("board.go_and_ahead_and_add")}}</h4>
    </div>

    <div v-if="isAllItemsDone" class="info">
      <div><Icon type="md-done-all" size="48"/> </div>
      <h1>{{$t("board.all_items_done")}}</h1>
    </div>

    <div v-if="!filteredBoardItems.length && !isBoardItemsEmpty" class="info">
      <div><Icon type="ios-rainy" size="48"/> </div>
      <h1>{{$t("board.no_results")}}</h1>
    </div>

    <div class="items-container" v-if="!isBoardItemsEmpty"
         :style="isAllItemsDone? {height:'calc(100vh - 400px)'} : null">
      <SortableList handle=".drag"
                    :force-fallback="true"
                    transition="list-complete"
                    @moved="itemMoved"
                    @start="setDragging(true)"
                    @end="setDragging(false)"
      >
        <board-item v-for="item in displayedItems"
                    :key="item.id"
                    :itemId="item.id"
                    :isDone="item.isDone"
                    :text="item.text"
                    :created="item.created"
                    :id="item.id"
                    :boardId="boardId"
        >
        </board-item>
      </SortableList>
    </div>
  </div>
</template>

<script>
  import BoardItem from './item/BoardItem.vue';
  import StatusBar from './StatusBar.vue';
  import NewItemInput from './NewItemInput.vue';
  import VueScrollTo from 'vue-scrollto';
  import SortableList from './../SortableList.vue';
  import {toFullIndexes} from './../../movedIndexes';
  import BoardSettings from './boardSettingsBar/BoardSettings.vue';

  export default {
    name: 'BoardContent',
    components: {
      BoardSettings,
      BoardItem,
      StatusBar,
      NewItemInput,
      SortableList
    },
    created () {
      this.$store.dispatch('fetchBoardItems', this.boardId);
    },
    beforeUnmount () {
      this.setDragging(false);
    },
    beforeRouteUpdate (to) {
      this.$store.dispatch('fetchBoardItems', to.params.boardId);
      // this.$store.dispatch('syncGetBoard',to.params.boardId);
      if (to.params.itemId) {
        this.scheduleScroll(to.params.itemId);
      }
    },
    computed: {
      board () {
        return this.$store.state.boards.activeBoard;
      },
      boardId () {
        return this.$route.params.boardId;
      },
      boardItems () {
        return this.$store.state.boards.boardItems;
      },
      isBoardItemsEmpty () {
        return !this.boardItems.length;
      },
      isAllItemsDone () {
        return this.boardItems.length && !this.boardItems.find(item => !item.isDone);
      },
      filterString () {
        return this.$store.state.boards.findItem.itemText.toLowerCase();
      },
      filteredBoardItems () {
        return this.boardItems.filter((item) => {
          return this.isBeingEdited(item) || item.text.toLowerCase().includes(this.filterString);
        });
      },
      displayedItems () {
        return this.filteredBoardItems.filter(this.shouldBeDisplayed);
      },
      isFiltered () {
        return this.$store.state.boards.findItem.itemText.length > 0;
      },
      isProgressVisible () {
        return this.$store.state.boards.activeBoard.showProgress;
      }
    },
    methods: {
      // hiding an item destroys its editor, with the text typed in it
      isBeingEdited (item) {
        return Boolean(this.$store.state.reload.busy[`item:${item.id}`]);
      },
      shouldBeDisplayed (item) {
        if (!item.isDone || this.isBeingEdited(item)) {
          return true;
        }
        return this.board.showDone;
      },
      scheduleScroll (itemId) {
        setTimeout(() => {
          this.scrollToNewItem({id: itemId});
        }, 700);
      },
      scrollToNewItem (element) {
        const el = document.getElementById(element.id);
        if (el) {
          var options = {
            container: '.items-container',
            easing: 'ease-in',
            offset: -60,
            force: true,
            cancelable: true,
            x: false,
            y: true
          };
          VueScrollTo.scrollTo(el, 500, options);
          el.classList.add('newlyAddedItem');
          setTimeout(() => {
            el.classList.remove('newlyAddedItem');
          }, 2000);
        }
      },
      setDragging (value) {
        this.$store.commit('SET_BUSY', {source: 'dragItems', value});
      },
      async itemMoved (indexes) {
        const moved = toFullIndexes(indexes, this.displayedItems, this.boardItems);
        if (!moved) {
          return;
        }
        try {
          await this.$store.dispatch('itemsOrderChanged', {boardId: this.boardId, moved});
        } catch (error) {
          // MainPage shows the message
          return;
        }
        // a pending reload refreshes the list itself, and the board may be gone
        if (!this.$store.state.reload.isPending) {
          this.$store.dispatch('fetchBoardItems', this.boardId);
        }
      }
    }
  };
</script>

<style scoped>
  .board-content-container {
    background-color: var(--bg-main);
    padding: 16px;
    width: 100%;
    border-right: 1px solid var(--border-dark);
    box-shadow: 16px 0 64px var(--shadow-light);
  }

  .board-top-actions {
    background-color: var(--bg-card);
    padding: 32px 16px 8px 16px;
    width: 100%;
    margin-top: -16px;
    box-shadow: 0 0 8px var(--border-medium);
    border-radius: 8px;
    margin-bottom: 4px;
    transition: all .3s;
    height: 155px;
  }

  .board-top-actions.smaller {
    height: 125px;
    transition-delay: .15s;
  }


  .info {
    text-align: center;
    font-size: 1.5em;
    opacity: .25;
    padding: 20px 0;
  }

  .items-container {
    overflow-y: auto;
    height: calc(100vh - 190px);
    /*box-shadow: inset 0px -32px 20px -18px rgb(146, 143, 143)*/
    /*box-shadow: 0 1px 4px rgba(0, 0, 0, 0.27), 0 0 40px rgba(0, 0, 0, 0.06) inset*/
  }

  .sortable-ghost {
    background-color: var(--bg-drag);
    opacity: var(--opacity-drag);
    box-shadow: var(--shadow-drag);
    border-radius: 4px;
    cursor: grabbing !important;
  }

  .sortable-chosen {
    background-color: var(--bg-drag);
  }

  .sortable-fallback {
    opacity: 0 !important;
  }

  .list-complete-item {
    transition: all .3s;
  }

  .list-complete-enter-from, .list-complete-leave-to {
    opacity: 0;
    transform: translateX(-100%);
  }

</style>
