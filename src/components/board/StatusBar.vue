<template>
  <Tooltip style="width: 100%" placement="bottom">
    <Progress :percent="progressCount"
              :stroke-width="8"
              :success-percent="progressCount"
              style="margin-top:8px;"
              hide-info/>
    <template #content>
      <span class="done-label">{{doneItemsCount}}</span> {{$t('statusBar.done')}} |
      <span class="pending-label">{{pendingItemsCount}}</span> {{$t('statusBar.pending')}} |
      <span :class="{'done-label': progressCount === 100 }">{{progressCount}}%</span> {{$t('statusBar.done')}}
    </template>
  </Tooltip>
</template>

<script>
  export default {
    name: 'StatusBar',
    props: ['boardItems'],
    computed: {
      doneItemsCount () {
        return this.boardItems.filter(item => item.isDone === true).length
      },
      progressCount () {
        return Math.round((this.doneItemsCount / this.boardItems.length) * 100)
      },
      pendingItemsCount () {
        return this.boardItems.length - this.doneItemsCount
      }
    }
  }
</script>

<style scoped>
  .done-label {
    color: var(--accent-success);
  }

  .pending-label {
    color: var(--text-secondary);
  }

</style>
