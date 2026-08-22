import { defineConfig } from 'vite';

export default defineConfig({
  base: '/',
  build: {
    target: 'es2022',
    cssTarget: 'safari15',
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      output: {
        manualChunks: {
          // Three.js is the bulk of the bundle; its own chunk caches well.
          three: ['three'],
        },
      },
    },
  },
  server: { host: true, port: 5173 },
});
