<template>
  <Modal :model-value="isVisible"
         @on-visible-change="visibleChange"
  >
    <div>
      <input :placeholder="$t('modals.find_item_by_text')"
             class="search-input"
             v-model="searchText"
             ref="searchInput"
      />
      <transition-group name="fade" duration="200"
                        v-if="searchText.length">
        <div v-for="board in boards" :key="board.id">
          <h2 class="board-name" v-if="filteredList(board.items).length">{{board.label}}</h2>
          <div v-for="item in filteredList(board.items)"
               class="item"
               :key="item.id"
               :class="{'done' : item.isDone}"
               @click="goToItem(board.id, item.id)">
            {{item.text}}
          </div>
        </div>
      </transition-group>

    </div>

    <template #header>
      <div class="header">
        <Icon type="ios-search"
              size="20"/>
        {{$t('modals.find_item')}}...
      </div>
    </template>

    <template #footer>
      <div class="footer">
        <Button type="text" size="large" @click="closeModal">{{$t('common.close')}}</Button>
      </div>
    </template>
  </Modal>
</template>

<script>
  export default {
    name: 'FindItemModal',
    data () {
      return {
        searchText: ''
      };
    },
    updated () {
      this.focusOnInput();
    },
    computed: {
      isVisible () {
        return this.$store.state.modals.findItem.isVisible;
      },
      boards () {
        return this.$store.state.boards.rawBoards;
      }
    },
    methods: {
      goToItem (boardId, itemId) {
        this.closeModal();
        this.$router.push({path: `/board/${boardId}/${itemId}`});
        this.$store.dispatch('setActiveBoard', boardId);
      },
      focusOnInput () {
        const vm = this;
        this.$nextTick(() => {
          if (vm.$refs['searchInput']) {
            vm.$refs['searchInput'].focus();
          }
        });
      },
      filteredList (boardList) {
        return boardList.filter(item => item.text.toLowerCase().includes(this.searchText.toLowerCase()));
      },
      visibleChange (isVisible) {
        if (!isVisible) {
          this.closeModal();
        }
      },
      closeModal () {
        this.$store.dispatch('hideFindItemModal');
        this.searchText = '';
      }
    }
  };
</script>

<style scoped>
  input.search-input {
    margin-bottom: 8px;
    width: 100%;
    font-size: 18px;
    border: 0;
    border-bottom: 1px solid var(--border-dark);
    color: var(--text-primary);
    padding: 8px;
    text-align: center;
    background-color: transparent;
    transition: background-color 0.3s ease, color 0.3s ease, border-color 0.3s ease;
  }

  input.search-input::placeholder {
    color: var(--text-muted);
  }

  input.search-input:focus {
    outline: none;
    border-color: rgba(98, 104, 112, 0.43);
  }

  .board-name {
    background-color: var(--accent-primary);
    color: white;
    border-radius: 4px;
    padding: 4px 8px;
    margin: 4px 0;
  }

  .item {
    margin: 0 32px;
    cursor: pointer;
    display: flex;
    align-items: center;
    transition: all .3s;
    padding-right: 8px;
    padding-left: 8px;
    padding-bottom: 0;
    border-bottom: 1px dotted var(--border-dark);
  }

  .item.done {
    background-color: var(--bg-hover);
    color: var(--text-secondary);
  }

  .item:hover {
  background-color: var(--bg-hover);
  }


  .header {
    font-size: 22px;
    font-weight: bold;
    margin-bottom: 0;
  }

  .header i {
    margin-bottom: 4px;
  }
</style>
