<template>
  <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"
       fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
    <circle cx="12" cy="12" r="5" :fill="theme === 'light' ? 'currentColor' : 'none'"/>
    <path v-if="theme === 'system'" d="M12 7a5 5 0 0 0 0 10z" fill="currentColor" stroke="none"/>
    <path d="M12 1.5v2M12 20.5v2M1.5 12h2M20.5 12h2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M4.6 19.4l1.4-1.4M18 6l1.4-1.4"/>
  </svg>
</template>

<script>
  // A sun: full for the light theme, empty for the dark one, half-full for the system's.
  export default {
    name: 'ThemeIcon',
    props: {
      theme: {type: String, required: true},
    },
  };
</script>
