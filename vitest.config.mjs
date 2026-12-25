import { fileURLToPath } from 'node:url';
import vue from '@vitejs/plugin-vue2';
import { defineConfig } from 'vitest/config';

const fromRoot = (file) => fileURLToPath(new URL(file, import.meta.url));

export default defineConfig({
  plugins: [vue()],
  resolve: {
    alias: {
      '@': fromRoot('src'),
      // specs run outside Electron, so they get a stand-in for it
      electron: fromRoot('tests/unit/electronStub.js')
    }
  },
  test: {
    environment: 'jsdom',
    include: ['tests/unit/*.spec.js']
  }
});
