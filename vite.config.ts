import { defineConfig } from 'vite';

export default defineConfig({
  base: '/',
  build: { target: 'es2022', cssTarget: 'safari15' },
  server: { host: true, port: 5173 }
});
