import { fileURLToPath } from 'node:url';
import vue from '@vitejs/plugin-vue2';
import { defineConfig } from 'electron-vite';

const fromRoot = (file) => fileURLToPath(new URL(file, import.meta.url));

// Everything is bundled, so the packaged app needs no node_modules.
const bundle = (name, input) => ({
  build: {
    outDir: `dist/${name}`,
    externalizeDeps: false,
    rollupOptions: { input: { [input]: fromRoot(`src/${input}.js`) } }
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
      rollupOptions: { input: fromRoot('index.html') }
    },
    optimizeDeps: { entries: ['index.html'] },
    server: { watch: { ignored: ['**/dist/**', '**/dist_electron/**', '**/.superpowers/**'] } }
  }
});
