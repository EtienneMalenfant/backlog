<template>
  <div class="theme-setting" role="group" :aria-label="$t('modals.theme')">
    <span>{{$t('modals.theme')}} :</span>
    <button v-for="theme in themes"
            :key="theme"
            type="button"
            class="theme-button"
            :data-theme="theme"
            :aria-pressed="theme === selected"
            @click="choose(theme)">
      <theme-icon :theme="theme"/>
      {{$t(`modals.theme_${theme}`)}}
    </button>
  </div>
</template>

<script>
  import {THEMES} from '@/store/modules/settings';
  import ThemeIcon from './ThemeIcon.vue';

  export default {
    name: 'ThemeSetting',
    components: {ThemeIcon},
    emits: ['change'],
    data () {
      return {themes: THEMES};
    },
    computed: {
      selected () {
        return this.$store.getters.theme;
      }
    },
    methods: {
      choose (theme) {
        if (theme !== this.selected) {
          this.$emit('change', theme);
        }
      }
    }
  };
</script>

<style scoped>
  .theme-setting {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .theme-button {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 5px 12px;
    font: inherit;
    color: var(--text-primary);
    background-color: transparent;
    border: 1px solid var(--border-dark);
    border-radius: 16px;
    cursor: pointer;
    transition: background-color .2s ease, color .2s ease, border-color .2s ease;
  }

  .theme-button:hover {
    border-color: var(--accent-primary);
  }

  .theme-button:focus-visible {
    outline: 2px solid var(--accent-success);
    outline-offset: 2px;
  }

  .theme-button[aria-pressed="true"] {
    color: var(--text-menu);
    background-color: var(--accent-primary);
    border-color: var(--accent-primary);
  }
</style>
