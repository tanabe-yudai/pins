import { defineConfig, type Plugin } from 'vite';
import { readFileSync } from 'fs';
import { basename, resolve } from 'path';
import eslint from 'vite-plugin-eslint';

// Collect all VITE_* env vars from process.env for Docker compatibility
// (Vite only reads .env files, not process.env, so we bridge them via define)
const viteEnvDefines: Record<string, string> = {};
for (const [key, value] of Object.entries(process.env)) {
  if (key.startsWith('VITE_') && value !== undefined) {
    viteEnvDefines[`import.meta.env.${key}`] = JSON.stringify(value);
  }
}

const PARTIALS_DIR = resolve(__dirname, 'src/partials');

/**
 * Replaces `<!-- include: name.html -->` with src/partials/name.html,
 * and marks the link to the current page as active in the navbar
 */
function htmlPartials(): Plugin {
  return {
    name: 'html-partials',
    transformIndexHtml: {
      order: 'pre',
      handler: (html, { filename }) =>
        html.replace(/^ *<!-- include: ([\w-]+\.html) -->\n/gm, (_match, name: string) => {
          const partial = readFileSync(resolve(PARTIALS_DIR, name), 'utf8');
          const link = `<a href="${basename(filename)}"`;
          return name === 'navbar.html'
            ? partial.replace(`${link}>`, `${link} class="active">`)
            : partial;
        }),
    },
    handleHotUpdate({ file, server }) {
      if (file.startsWith(PARTIALS_DIR)) {
        server.ws.send({ type: 'full-reload' });
      }
    },
  };
}

/**
 * Without a Google Maps API key, the development server shows OpenStreetMap instead.
 * It answers /config.json (see src/lib/config.ts), and builds do not contain that map.
 */
function mapWithoutKey(): Plugin {
  return {
    name: 'map-without-key',
    configureServer(server) {
      if (server.config.env.VITE_GOOGLE_MAPS_API_KEY || process.env.VITE_GOOGLE_MAPS_API_KEY)
        return;
      server.middlewares.use('/config.json', (_req, res) => {
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ pluginScript: '/src/plugins/openStreetMap.ts' }));
      });
    },
  };
}

export default defineConfig({
  plugins: [
    htmlPartials(),
    mapWithoutKey(),
    eslint({
      include: ['src/**/*.ts'],
      exclude: ['node_modules', 'dist'],
    }),
  ],
  root: '.',
  // Vite would find it only when a page loads the map, and reload that page
  optimizeDeps: { include: ['leaflet'] },
  build: {
    outDir: 'dist',
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        orders: resolve(__dirname, 'orders.html'),
        delivery: resolve(__dirname, 'delivery.html'),
        detail: resolve(__dirname, 'detail.html'),
        members: resolve(__dirname, 'members.html'),
        plugin: resolve(__dirname, 'plugin.html'),
        login: resolve(__dirname, 'login.html'),
      },
    },
  },
  server: {
    port: 3000,
    host: true,
    allowedHosts: [
      'deli.suzukiya-t.com',
      'localhost',
      '127.0.0.1',
    ],
    proxy: {
      '/api': {
        target: 'http://api:3001',
        changeOrigin: true,
      },
    },
  },
  define: viteEnvDefines,
});
