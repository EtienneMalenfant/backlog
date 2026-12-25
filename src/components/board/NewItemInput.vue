<template>
  <form action="#" v-on:submit.prevent class="new-item-input">
    <Transition name="fade">
      <EmojiPicker @addEmoji="addEmoji"
                   @closeEmoji="hideEmoji"
                   ref="emojiPicker"
                   v-if="emojiPicker"/>
    </Transition>
    <EmojiButton class="emoji-btn"
                 @toggleEmoji="toggleEmoji"/>
    <div class="input-row">
      <span class="input-form">
        <input ref="mainInput"
               :id="'newItem-'+boardId"
               v-model="newItem"
               :placeholder="$t('newItem.add_item')"
               v-shortkey="newItemFocusShortcut"
               @shortkey="focusOnInput"
               @click="trackCaret"
               @keyup.exact="trackCaret"
               @keydown.enter="submitOnEnter"
               @keydown.meta.e="showEmoji"
               @keydown.ctrl.e="showEmoji"
               icon="plus"
               class="animated ivu-input ivu-input-large"
               :class="{'fadeOutDown': isSubmittingNewItem, 'fadeIn': !isSubmittingNewItem}"
               style="width: calc(100% - 10px); margin:2px;">
         <span class="shortcut">
          {{newItemFocusShortcutString}}
        </span>
      </span>
      <span class="input-switch">
        <i-switch :key="failedSaves"
                  :model-value="prependNewItem"
                  @on-change="prependNewItemChange"
                  size="large"
        >
          <template #open>
            <Tooltip :content="$t('newItem.add_item_to_top')">
              {{$t('newItem.head')}}
            </Tooltip>
          </template>
          <template #close>
            <Tooltip :content="$t('newItem.add_item_to_tail')">
             {{ $t('newItem.tail')}}
            </Tooltip>
          </template>
        </i-switch>
      </span>
    </div>
  </form>
</template>

<script>
  import keyShortcutMixin from './../../keyShortcutStringMixin';
  import EmojiPicker from './EmojiPicker.vue';
  import EmojiButton from './item/EmojiButton.vue';

  export default {
    name: 'NewItemInput',
    mixins: [keyShortcutMixin],
    emits: ['itemAdded', 'prependNewItemSwitched'],
    components: {
      EmojiButton,
      EmojiPicker
    },
    data () {
      return {
        newItem: '',
        emojiPicker: false,
        caretPosition: 0
      };
    },
    // not in created: the input does not exist yet one tick later when boards are switched
    mounted () {
      // a double click on a board opens the rename window before the board
      if (!Object.values(this.$store.state.modals).some(({isVisible}) => isVisible)) {
        this.focusOnInput();
      }
      this.$bus.$on('focusOnAddItem', this.focusOnInput);
    },
    beforeUnmount () {
      this.setBusy(false);
      this.$bus.$off('focusOnAddItem', this.focusOnInput);
    },
    watch: {
      newItem (text) {
        this.setBusy(text !== '');
      }
    },
    computed: {
      boardId () {
        return this.$route.params.boardId;
      },
      // redraws the switch with the saved value after a failed save
      failedSaves () {
        return this.$store.state.reload.failedSaves;
      },
      newItemFocusShortcut () {
        return this.$store.state.settings.keyBindings.newItemFocus;
      },
      newItemFocusShortcutString () {
        return this.shortcutString('newItemFocus');
      },
      showEmojiShortcut () {
        return this.$store.state.settings.keyBindings.showEmoji;
      },
      isSubmittingNewItem: {
        get () {
          return this.$store.state.boards.isSubmittingNewItem;
        },
        set (val) {
          this.$store.dispatch('setIsSubmittingNewItem', val);
        }
      },
      prependNewItem () {
        return this.$store.state.boards.activeBoard.prependNewItem;
      }
    },
    methods: {
      setBusy (value) {
        this.$store.commit('SET_BUSY', {source: 'newItem', value});
      },
      // a board that fades out still receives keys, but its $refs are already empty
      trackCaret ({target}) {
        this.caretPosition = target.selectionStart;
      },
      addEmoji ({emoji}) {
        const emojiLength = emoji.length;
        const beforeText = this.newItem.slice(0, this.caretPosition);
        const afterText = this.newItem.slice(this.caretPosition, this.newItem.length);
        this.newItem = beforeText + emoji + afterText;
        this.caretPosition += emojiLength;
        this.focusOnInput(true);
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
      focusOnInput () {
        const vm = this;
        this.$nextTick(() => {
          if (vm.$refs['mainInput']) {
            vm.$refs['mainInput'].focus();
            vm.$refs.mainInput.selectionStart = vm.caretPosition;
            vm.$refs.mainInput.selectionEnd = vm.caretPosition;
          }
        });
      },
      prependNewItemChange (val) {
        this.$store.dispatch('switchPrependNewItem', {
          boardId: this.boardId,
          prependNewItem: val
        }).then(() => {
          this.$emit('prependNewItemSwitched');
          this.focusOnInput();
        });
      },
      // on keydown, because the Enter that saves an edited item is released in this input
      submitOnEnter (event) {
        if (!event.isComposing && !event.repeat) {
          this.submitNewItem();
        }
      },
      async submitNewItem () {
        if (this.isSubmittingNewItem) {
          return;
        }
        if (this.newItem.trim().length === 0) {
          this.newItem = '';
          return;
        }
        this.isSubmittingNewItem = true;
        const text = this.newItem;
        let addedItem;
        try {
          addedItem = await this.$store.dispatch('addItem', {boardId: this.boardId, newItem: text});
        } catch (error) {
          // MainPage shows the message
          return;
        } finally {
          this.isSubmittingNewItem = false;
        }
        // keep what was typed during the save
        if (this.newItem === text) {
          this.newItem = '';
        }
        this.$Message.success(this.$t('board.item_added'));
        await this.$store.dispatch('fetchBoardItems', this.boardId);
        await this.$nextTick();
        this.$emit('itemAdded', addedItem);
      }
    }
  };
</script>

<style scoped>

  .emoji-btn {
    position: absolute;
    top: 53px;
    right: 102px;
    z-index: 100;
  }

  .emoji-btn :deep(i) {
    margin-top: 1px;
  }

  ::-webkit-input-placeholder {
    font-style: italic;
  }

  input {
    margin: 0 !important;
  }


  input:focus + .shortcut {
    opacity: 0;
  }


  .shortcut {
    position: absolute;
    right: 32px;
    top: 9px;
    color: var(--text-muted);
    transition: opacity .3s;
    user-select: none;
  }

  .new-item-input {
    margin-bottom: 16px;
  }

  .input-row {
    display: flex;
    align-items: center;
  }

  .input-form {
    flex: 1;
    position: relative;
  }

  .input-switch {
    flex: 0;
  }
</style>
