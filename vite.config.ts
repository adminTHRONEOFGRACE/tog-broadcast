import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { resolve } from 'node:path';

// One front-end build, served by both the Cloudflare Worker and (Phase 3) the offline Hub.
export default defineConfig({
  root: 'web',
  base: '/',
  publicDir: resolve(__dirname, 'public'),
  plugins: [preact()],
  server: { fs: { allow: [resolve(__dirname)] } },
  build: {
    outDir: resolve(__dirname, 'dist'),
    emptyOutDir: true,
    target: 'es2020',
    assetsInlineLimit: 0,
    rollupOptions: { input: { o: resolve(__dirname, 'web/o.html'), control: resolve(__dirname, 'web/control.html'), home: resolve(__dirname, 'web/home.html') } },
  },
});
