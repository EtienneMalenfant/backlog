<template>
  <div :class="{'doneItem': isDone, 'isEditing': isEditing}"
       class="item list-complete-item"
       :data-id="itemId"
       :data-boardId="boardId"
       :draggable="isEditing">
    <Transition name="fade" v-if="isEditing">
      <EmojiPicker @addEmoji="addEmoji"
                   @closeEmoji="hideEmoji"
                   style="position: absolute; top:40px; right:7.2%;"
                   ref="emojiPicker"
                   v-if="emojiPicker"/>
    </Transition>
    <AutosizeTextarea
      v-if="isEditing"
      v-model="draftText"
      ref="inputEdit"
      autocomplete="off"
      spellcheck="false"
      :placeholder="$t('item.enter_something')"
      rows="1"
      autofocus="autofocus"
      class="ivu-input draftText animated"
      @keyup.esc="turnOffEditing"
      @keydown.enter.exact.prevent="saveAndClose"
      @keydown.meta.e="showEmoji"
      @keydown.ctrl.e="showEmoji"
      @click="trackCaret"
      @keyup.exact="trackCaret"
      :class="{'slideInDown' : isEditing}"
    >
    </AutosizeTextarea>

    <Button type="primary"
            v-if="isEditing"
            class="ok-edit-btns"
            @click="saveAndClose"
    >
      {{$t('common.ok')}}
    </Button>
    <button v-if="isEditing"
            style="display:none;"
            v-shortkey="acceptEditShortcut"
            @shortkey="saveAndClose"/>
    <Button
      v-if="isEditing"
      class="ok-edit-btns"
      style="margin-left:4px;"
      @click="turnOffEditing"
    >
      {{$t('common.cancel')}}
      <span class="shortcut">{{shortcutString('cancelItemChange')}}</span>
    </Button>
    <EmojiButton class="emoji-btn" v-if="isEditing"
                 @toggleEmoji="toggleEmoji"/>


    <div class="item-div"
         v-else>
      <Checkbox :key="failedSaves"
                :model-value="isDone"
                @on-change="changeIsDone">
      </Checkbox>
      <span class="item-text"
            v-html="textWithLink"
            @click="handleLinkClick"
            @dblclick="editItem"
      >
      </span>
      <div class="end-controls">
        <Icon type="ios-brush-outline"
              class="edit-icon"
              @click="editItem"
              v-if="!isEditing"
              size="16"/>

        <div class="drag">
          <Icon type="md-reorder"></Icon>
        </div>

        <BoardItemCalendar :created="created" v-if="showDate" class="board-item-calendar"/>
        <ActionButtons @remove="removeItem"
                      @moveToTop="moveItemToTop"
                      @moveToBottom="moveItemToBottom"
                      :boardId="boardId"
        >
        </ActionButtons>
      </div>
    </div>
  </div>
</template>

<script>
  import ActionButtons from './ActionButtons.vue';
  import MarkdownIt from 'markdown-it';
  import BoardItemCalendar from './BoardItemCalendar.vue';
  import keyShortcutMixin from './../../../keyShortcutStringMixin';
  import EmojiPicker from './../EmojiPicker.vue';
  import EmojiButton from './EmojiButton.vue';
  import AutosizeTextarea from './../../AutosizeTextarea.vue';


  const md = new MarkdownIt({
    breaks: true
  });

  export default {
    name: 'board-item',
    components: {AutosizeTextarea, BoardItemCalendar, ActionButtons, EmojiButton, EmojiPicker},
    mixins: [keyShortcutMixin],
    props: ['boardId', 'itemId', 'isDone', 'text', 'created'],
    data () {
      return {
        isEditing: false,
        draftText: this.text,
        showDropdown: false,
        emojiPicker: false,
        caretPosition: this.text.length
      };
    },
    created () {
      this.$bus.$on('finishItemEditing', this.turnOffEditing);
    },
    beforeUnmount () {
      this.setBusy(false);
      this.$bus.$off('finishItemEditing', this.turnOffEditing);
    },
    watch: {
      isEditing (isEditing) {
        this.setBusy(isEditing && {boardId: this.boardId, itemId: this.itemId});
      }
    },
    methods: {
      setBusy (value) {
        this.$store.commit('SET_BUSY', {source: `item:${this.itemId}`, value});
      },
      // a board that fades out still receives keys, but its $refs are already empty
      trackCaret ({target}) {
        this.caretPosition = target.selectionStart;
      },
      showEmoji () {
        this.emojiPicker = true;
        this.$nextTick(() => {
          this.$refs.emojiPicker.focusOnSearchInput();
        });
      },
      hideEmoji () {
        this.emojiPicker = false;
        this.focusOnInput();
      },
      toggleEmoji () {
        this.emojiPicker = !this.emojiPicker;
        if (this.emojiPicker) {
          this.$nextTick(() => {
            this.$refs.emojiPicker.focusOnSearchInput();
          });
        } else {
          this.focusOnInput();
        }
      },
      addEmoji ({emoji}) {
        const emojiLength = emoji.length;
        const beforeText = this.draftText.slice(0, this.caretPosition);
        const afterText = this.draftText.slice(this.caretPosition, this.draftText.length);
        this.draftText = beforeText + emoji + afterText;
        this.caretPosition += emojiLength;
        this.focusOnInput();
      },
      focusOnInput () {
        this.$nextTick(() => {
          if (this.$refs['inputEdit']) {
            this.$refs.inputEdit.$el.focus();
            this.$refs.inputEdit.$el.selectionStart = this.caretPosition;
            this.$refs.inputEdit.$el.selectionEnd = this.caretPosition;
          }
        });
      },
      async saveAndClose () {
        if (this.draftText.trim() === '') {
          this.draftText = '';
          this.turnOffEditing();
          return;
        }
        const text = this.draftText;
        try {
          await this.$store.dispatch('changeItemVal', {
            boardId: this.boardId,
            itemId: this.itemId,
            newVal: text
          });
        } catch (error) {
          // MainPage shows the message
          return;
        }
        await this.$store.dispatch('fetchBoardItems', this.boardId);
        // stay open with what was typed during the save
        if (this.draftText === text) {
          this.turnOffEditing();
        }
      },
      editItem () {
        this.draftText = this.text;
        this.isEditing = true;
        this.$nextTick().then(() => this.focusOnInput());
      },
      turnOffEditing () {
        this.isEditing = false;
        this.$bus.$emit('focusOnAddItem');
        this.emojiPicker = false;
      },
      changeIsDone (newVal) {
        this.$store.dispatch('changeIsDone', {
          boardId: this.boardId,
          itemId: this.itemId,
          newVal
        });
        this.$store.dispatch('fetchBoardItems', this.boardId);
        this.$store.dispatch('fetchBoards');
        this.$bus.$emit('focusOnAddItem');
      },
      async removeItem () {
        try {
          await this.$store.dispatch('removeItem', {
            boardId: this.boardId,
            itemId: this.itemId
          });
        } catch (error) {
          // MainPage shows the message
          return;
        }
        this.$store.dispatch('fetchBoardItems', this.boardId);
        this.$bus.$emit('focusOnAddItem');
        this.$Message.success(this.$t('board.item_removed'));
      },
      moveItemToTop () {
        this.$store.dispatch('moveItemToTop', {
          boardId: this.boardId,
          itemId: this.itemId
        });
        this.$store.dispatch('fetchBoardItems', this.boardId);
        this.$bus.$emit('focusOnAddItem');
      },
      moveItemToBottom () {
        this.$store.dispatch('moveItemToBottom', {
          boardId: this.boardId,
          itemId: this.itemId
        });
        this.$store.dispatch('fetchBoardItems', this.boardId);
        this.$bus.$emit('focusOnAddItem');
      },
      open (link) {
        window.electronAPI.shell.openExternal(link);
      },
      handleLinkClick (event) {
        event.preventDefault();
        if (event.target.className === 'link') {
          this.open(event.target.title);
        }

        if (event.target.tagName.toLowerCase() === 'a') {
          this.open(event.target.href);
        }
      }
    },
    computed: {
      acceptEditShortcut () {
        return this.$store.state.settings.keyBindings.acceptItemChange;
      },
      cancelEditShortcut () {
        return this.$store.state.settings.keyBindings.cancelItemChange;
      },
      // redraws the checkbox with the saved value after a failed save
      failedSaves () {
        return this.$store.state.reload.failedSaves;
      },
      isFiltered () {
        return this.$store.state.boards.findItem.itemText.length > 0;
      },
      showDate () {
        return this.$store.state.settings.itemCreationDate;
      },
      textWithLink () {
        return md.render(this.text).autoLink({
          callback: function (url) {
            return `<span class='link' title="${url}">${url.split('/')[2]}</span>`;
          }
        });
      }
    }
  };
</script>

<style scoped lang="less">

  .emoji-btn {
    position: absolute;
    top: 0;
    right: 7.5%;
    z-index: 100;
  }

  .emoji-btn :deep(i) {
    margin-top: 1px;
  }

  .shortcut {
    color: #dddddd;
    user-select: none;
    margin-left: 8px;
    font-size: .8em;
    line-height: 1em;
  }

  .item.newlyAddedItem {
    box-shadow: inset 0 0 70px var(--shadow-light);
    border: 1px solid var(--accent-primary);
  }

  .item-text {
    font-size: 1.2em;
    color: var(--text-primary);
  }

  .item-text p {
    display: inline;
  }

  .drag {
    display: flex;
    align-items: center;
    font-size: 2em;
    cursor: grab;

    &:active {
      cursor: grabbing;
    }
  }

  .item {
    border-bottom: 1px solid var(--border-light);
    position: relative;
    padding: 9px 0;
    min-height: 40px;
    -webkit-border-radius: 3px;
    border-radius: 3px;
    transition: background-color 0.3s ease, border-color 0.3s ease;

    &:hover {
      background-color: var(--bg-hover);

      .item-div .end-controls > * {
        opacity: 1;
        transition: opacity .3s;
      }
    }

    &.doneItem {
      opacity: var(--opacity-done);
    }

    .item-div {
      display: flex;
      padding-right: 7px;

      .end-controls {
        display: flex;
        align-items: center;
        margin-left: auto;
        gap: 0.5rem;

        & > * {
          opacity: 0;
        }
      }
    }
  }

  .ok-edit-btns {
    margin-left: 25px;
    margin-top: 8px;
    animation-duration: .3s;
  }

  .edit-icon {
    cursor: pointer;
    display: flex;
    align-items: center;
  }

  .movable-icon {
    position: absolute;
    top: 10px;
    font-size: 2em;
    transition: all .25s;
    /*left: !*opacity: 0;*!*/
  }

  .actionBtns {
    opacity: 0;
    cursor: pointer;
    flex-shrink: 0;
    align-self: center;
    transition: all .3s;
  }

  .actionBtns:hover {
    opacity: 1;
  }

  .item label {
    margin-top: 2px;
    padding-left: 5px;
    font-size: 1.3em;
    cursor: pointer;
    line-height: 16px;
    align-self: flex-start;
  }

  .isEditing {
    border-bottom: 1px dashed var(--border-darker);
    border-top: 1px dashed var(--border-darker);
  }

  textarea.draftText {
    margin-left: 25px;
    transition: all .3s;
    width: 90%;
    animation-duration: .3s;
  }

  .item a {
    color: var(--text-link-alt) !important;
    font-style: italic;
    cursor: pointer;
  }

  .item a:hover {
    color: var(--text-link-hover) !important;
  }

  .item :deep(.link) {
    color: var(--text-link-alt);
    font-style: italic;
    cursor: pointer;
    -webkit-transition: all .3s;
    -moz-transition: all .3s;
    -ms-transition: all .3s;
    -o-transition: all .3s;
    transition: all .3s;
  }

  .item :deep(.link:hover) {
    color: var(--text-link-hover);
  }

</style>
