<template>
  <TransitionGroup tag="div" :name="transition">
    <slot></slot>
  </TransitionGroup>
</template>

<script>
  import Sortable from 'sortablejs';

  // A list reordered by dragging. It only tells what was moved: the order on the screen
  // changes once the parent changes its data.
  export default {
    name: 'SortableList',
    props: {
      handle: String,
      transition: String,
      // draws the dragged element itself instead of leaving it to the browser
      forceFallback: Boolean
    },
    emits: ['start', 'end', 'moved'],
    mounted () {
      let next;
      this.sortable = Sortable.create(this.$el, {
        handle: this.handle,
        forceFallback: this.forceFallback,
        onChoose: ({item}) => {
          next = item.nextSibling;
        },
        onStart: () => this.$emit('start'),
        onUpdate: ({item, oldIndex, newIndex}) => {
          // back to where Vue put it, or Vue would lose track of the elements
          this.$el.insertBefore(item, next);
          this.$emit('moved', {oldIndex, newIndex});
        },
        onEnd: () => this.$emit('end')
      });
    },
    beforeUnmount () {
      this.sortable.destroy();
    }
  };
</script>
