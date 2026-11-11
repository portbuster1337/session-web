import { defineConfig } from 'vite';

export default defineConfig({
  root: '.',
  base: './',
  oxc: {
    jsx: { runtime: 'automatic', importSource: 'preact' },
  },
  build: {
    target: 'es2022',
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: false,
    // never inline assets as data: URIs; everything is served from 'self'
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 4000,
    modulePreload: { polyfill: false },
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
    // the relay of `npm start` (it accepts pages served on this computer)
    proxy: { '/wisp/': { target: 'ws://127.0.0.1:8787', ws: true, changeOrigin: true } },
  },
});
