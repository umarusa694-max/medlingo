import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { defineConfig, Plugin } from 'vite';
import react from '@vitejs/plugin-react';

function collectStaticUrls(distDir: string): string[] {
  const urls = new Set<string>(['/', '/index.html']);
  const allowedStaticRe = /\.(?:html|css|js|mjs|png|ico|webp|svg|woff2?|ttf|webmanifest)$/i;

  function walk(dir: string) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
        continue;
      }
      const rel = '/' + path.relative(distDir, full).replace(/\\/g, '/');
      if (rel === '/sw.js' || rel === '/test_prescription.jpeg' || rel.endsWith('.map')) {
        continue;
      }
      if (allowedStaticRe.test(rel)) {
        urls.add(rel);
      }
    }
  }

  walk(distDir);
  return Array.from(urls).sort();
}

function medlingoPwaPrecachePlugin(): Plugin {
  let outDir = 'dist/client';

  return {
    name: 'medlingo-pwa-precache',
    config(_config, { command }) {
      return {
        define: {
          __MEDLINGO_IS_BUILD__: JSON.stringify(command === 'build'),
        },
      };
    },
    configResolved(config) {
      outDir = config.build.outDir || 'dist/client';
    },
    configureServer(server) {
      // In Vite dev server, prevent partial HMR caching of /src/*.tsx modules while leaving IndexedDB intact
      server.middlewares.use('/sw.js', (_req, res) => {
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        res.end(`
          self.addEventListener('install', () => self.skipWaiting());
          self.addEventListener('activate', (event) => {
            event.waitUntil(
              caches.keys().then((keys) => Promise.all(
                keys.filter((k) => k.startsWith('medlingo-static-')).map((k) => caches.delete(k))
              )).then(() => self.clients.claim())
            );
          });
        `);
      });
    },
    closeBundle() {
      const distDir = path.resolve(process.cwd(), outDir);
      const swPath = path.join(distDir, 'sw.js');
      if (!fs.existsSync(distDir) || !fs.existsSync(swPath)) return;

      const urls = collectStaticUrls(distDir);
      const hash = crypto.createHash('sha256');
      for (const u of urls) {
        if (u === '/') continue;
        const fp = path.join(distDir, u.slice(1));
        if (fs.existsSync(fp)) {
          hash.update(u);
          hash.update(fs.readFileSync(fp));
        }
      }
      const cacheVersion = `medlingo-static-v6.2.0-${hash.digest('hex').slice(0, 10)}`;
      let swSource = fs.readFileSync(swPath, 'utf8');
      swSource = swSource
        .replace(/'__MEDLINGO_CACHE_VERSION__'[^;]*;/, `'${cacheVersion}';`)
        .replace('const GENERATED_PRECACHE = null;', `const GENERATED_PRECACHE = ${JSON.stringify(urls, null, 2)};`);
      fs.writeFileSync(swPath, swSource, 'utf8');
    },
  };
}

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react(), medlingoPwaPrecachePlugin()],
  build: {
    outDir: 'dist/client',
    emptyOutDir: true,
  },
  server: {
    port: 5173,
    host: '127.0.0.1',
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:3000',
        changeOrigin: true,
      },
    },
  },
});
