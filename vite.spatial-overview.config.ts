import { defineConfig } from 'vite';

export default defineConfig({
  configFile: false,
  root: '.',
  appType: 'mpa',
  server: {
    host: '127.0.0.1',
    port: 4182,
    strictPort: true,
  },
});
