<template>
  <div class="board-settings">
    <Find-item :isDisabled="isDisabled"/>
    <ShowDoneButton :isDisabled="isDisabled"/>
    <ShowProgressBtn :isDisabled="isDisabled"/>
  </div>
</template>

<script>
  import ShowDoneButton from './ShowDoneButton.vue'
  import ShowProgressBtn from './ShowProgressBtn.vue'
  import FindItem from './FilterItems.vue'

  export default {
    name: 'BoardSettings',
    props: ['boardId', 'isDisabled'],
    components: {
      FindItem,
      ShowProgressBtn,
      ShowDoneButton
    }
  }
</script>

<style scoped>
  .board-settings {
    display: flex;
    margin: 4px 0;
    align-items: center;
    justify-content: space-between;
  }
</style>
