<template>
  <textarea :value="modelValue" @input="$emit('update:modelValue', $event.target.value)"></textarea>
</template>

<script>
  // A text box as high as its text.
  export default {
    name: 'AutosizeTextarea',
    props: ['modelValue'],
    emits: ['update:modelValue'],
    watch: {
      modelValue () {
        this.$nextTick(this.resize);
      }
    },
    mounted () {
      this.resize();
    },
    methods: {
      resize () {
        // shrinks first, or it would never get smaller
        this.$el.style.height = 'auto';
        this.$el.style.height = `${this.$el.scrollHeight + 1}px`;
      }
    }
  };
</script>

<style scoped>
  textarea {
    resize: none;
    overflow: hidden;
  }
</style>
