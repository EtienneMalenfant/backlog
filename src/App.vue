<template>
  <div id="app">
    <top-bar></top-bar>
    <MainPage></MainPage>
    <global-keybindings></global-keybindings>
  </div>
</template>

<script>
  import MainPage from "./components/MainPage.vue";
  import TopBar from "./components/TopBar.vue";
  import "./theme/default-theme.less";
  import GlobalKeybindings from "./components/GlobalKeyBindings.vue";
  import cloudMixin from "./cloudMixin";

  const systemTheme = window.matchMedia("(prefers-color-scheme: dark)");

  export default {
    name: "backlog",
    components: {GlobalKeybindings, TopBar, MainPage},
    mixins: [cloudMixin],
    data() {
      return {
        systemDark: systemTheme.matches,
      };
    },
    created() {
      systemTheme.addEventListener("change", this.updateSystemTheme);
      this.$store.dispatch("setupKeyBindings");
      this.$store.dispatch("fetchRawBoards");
      this.applyTheme();
    },
    beforeUnmount() {
      systemTheme.removeEventListener("change", this.updateSystemTheme);
    },
    computed: {
      darkTheme() {
        const {theme} = this.$store.getters;
        return theme === "system" ? this.systemDark : theme === "dark";
      }
    },
    watch: {
      darkTheme: {
        handler() {
          this.applyTheme();
        }
      }
    },
    methods: {
      updateSystemTheme({matches}) {
        this.systemDark = matches;
      },
      applyTheme() {
        if (this.darkTheme) {
          document.body.classList.add('dark-theme');
        } else {
          document.body.classList.remove('dark-theme');
        }
      }
    }
  };
</script>

<style>
  @import 'animate.css/animate.compat.css';

  * {
    box-sizing: border-box;
    margin: 0;
    padding: 0;
  }

  html {
  }

  body {
    overflow: hidden;
    transition: background-color 0.3s ease, color 0.3s ease;
  }

  .invisible {
    opacity: 0;
    transition: opacity .3s;
  }

  .visible {
    opacity: 1;
  }

  a {
    color: var(--text-link);
    transition: color 0.3s ease;
  }

  a:hover {
    color: var(--text-link-hover);
  }

  .sync-animate {
    animation: spin 1.5s cubic-bezier(0.4, 0, 1, 1) infinite;
    height: 1px;
    width: 1px;
    transform-origin: 50% 53%;
  }

  @keyframes spin {
    from {
      transform: rotate(0deg);
    }
    50% {
      transform: rotate(-180deg);
    }
    to {
      transform: rotate(-360deg);
    }
  }

  .uppercase {
    text-transform: uppercase;
  }
</style>
