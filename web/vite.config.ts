import { defineConfig } from 'vite';
import { resolve } from 'path';

export default defineConfig({
  root: '.',
  build: {
    outDir: 'dist',
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        orders: resolve(__dirname, 'orders.html'),
        delivery: resolve(__dirname, 'delivery.html'),
        detail: resolve(__dirname, 'detail.html'),
      },
    },
  },
  server: {
    port: 3000,
    host: true,
    proxy: {
      '/api': {
        target: 'http://api:3001',
        changeOrigin: true,
      },
    },
  },
});
