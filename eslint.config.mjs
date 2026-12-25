import js from '@eslint/js';
import vue from 'eslint-plugin-vue';
import globals from 'globals';

export default [
  { ignores: ['dist/', 'dist_electron/', '.superpowers/'] },
  js.configs.recommended,
  ...vue.configs['flat/vue2-essential'],
  {
    languageOptions: { globals: globals.browser },
    rules: {
      'no-unused-vars': ['error', { caughtErrors: 'none' }],
      'vue/multi-word-component-names': 'off',
      // the UI kit's Button, Input and Progress
      'vue/no-reserved-component-names': 'off',
      'vue/no-use-v-if-with-v-for': 'off'
    }
  },
  {
    files: ['src/background.js', 'src/preload.js', 'src/io/**', 'tests/**', '*.mjs'],
    languageOptions: { globals: { ...globals.node, ...globals.browser } }
  },
  {
    files: ['tests/e2e/**'],
    languageOptions: { sourceType: 'commonjs' }
  }
];
