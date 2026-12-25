import { fileURLToPath } from 'node:url';
import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'electron-vite';

const fromRoot = (file) => fileURLToPath(new URL(file, import.meta.url));

// Everything is bundled, so the packaged app needs no node_modules.
const bundle = (name, input) => ({
  build: {
    outDir: `dist/${name}`,
    externalizeDeps: false,
    rolldownOptions: { input: { [input]: fromRoot(`src/${input}.js`) } }
  }
});

export default defineConfig({
  main: bundle('main', 'background'),
  preload: bundle('preload', 'preload'),
  renderer: {
    root: fromRoot('.'),
    publicDir: false,
    plugins: [vue()],
    resolve: { alias: { '@': fromRoot('src') } },
    css: {
      // the UI kit's styles are written for less 3
      preprocessorOptions: { less: { math: 'always', javascriptEnabled: true } }
    },
    build: {
      outDir: 'dist/renderer',
      rolldownOptions: { input: fromRoot('index.html') }
    },
    optimizeDeps: { entries: ['index.html'] },
    server: { watch: { ignored: ['**/dist/**', '**/dist_electron/**', '**/.superpowers/**'] } }
  }
});
