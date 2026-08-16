// @ts-check
import { defineConfig } from 'astro/config';

// User/organization GitHub Pages site: served from the domain root, so no `base`.
export default defineConfig({
  site: 'https://lukasrhoades.github.io',
  output: 'static',
  trailingSlash: 'ignore',
  build: {
    // Emits /work/index.html so the plain URL /work resolves on GitHub Pages.
    format: 'directory',
    inlineStylesheets: 'auto',
  },
  compressHTML: true,
  vite: {
    build: {
      // The shaders are the only sizeable assets; keep them in the JS bundle
      // rather than as separate round-trips.
      assetsInlineLimit: 8192,
    },
  },
});
