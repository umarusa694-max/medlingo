const CACHE_VERSION = '__MEDLINGO_CACHE_VERSION__' === '__MEDLINGO_' + 'CACHE_VERSION__'
  ? 'medlingo-static-v6.2.0'
  : '__MEDLINGO_CACHE_VERSION__';

const GENERATED_PRECACHE = null;

const DEFAULT_PRECACHE_URLS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/favicon.ico',
  '/favicon-16x16.png',
  '/favicon-32x32.png',
  '/apple-touch-icon.png',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-512.png',
  '/icons/icon-1024.png',
];

const STATIC_PRECACHE_URLS = Array.isArray(GENERATED_PRECACHE) && GENERATED_PRECACHE.length > 0
  ? GENERATED_PRECACHE
  : DEFAULT_PRECACHE_URLS;

const STATIC_ASSET_EXTENSIONS = /\.(?:js|mjs|css|png|jpg|jpeg|svg|webp|woff2?|ttf|ico)$/i;

function hasExpectedMimeType(pathname, response) {
  if (!response || !response.ok || response.status !== 200) return false;
  const ct = (response.headers.get('content-type') || '').toLowerCase();
  if (pathname === '/' || pathname.endsWith('.html')) {
    return ct.includes('text/html');
  }
  if (pathname.endsWith('.css')) {
    return ct.includes('text/css');
  }
  if (pathname.endsWith('.js') || pathname.endsWith('.mjs')) {
    return ct.includes('javascript') || ct.includes('ecmascript');
  }
  if (pathname.endsWith('.webmanifest') || pathname.endsWith('.json')) {
    return !ct.includes('text/html');
  }
  if (/\.(?:png|jpg|jpeg|webp|svg|ico)$/i.test(pathname)) {
    return !ct.includes('text/html');
  }
  if (/\.(?:woff2?|ttf)$/i.test(pathname)) {
    return !ct.includes('text/html');
  }
  return !ct.includes('text/html');
}

async function fetchVerifiedStatic(urlPath) {
  const req = new Request(urlPath, { cache: 'reload' });
  const res = await fetch(req);
  if (!hasExpectedMimeType(urlPath, res)) {
    throw new Error(`Invalid MIME or status for precache asset: ${urlPath} (${res.status})`);
  }
  return res;
}

function extractAssetRefsFromHtml(htmlText) {
  const refs = new Set();
  const regex = /(?:src|href)=["'](\/assets\/[^"']+\.(?:css|js|mjs|woff2?))["']/gi;
  let match;
  while ((match = regex.exec(htmlText)) !== null) {
    refs.add(match[1]);
  }
  return Array.from(refs);
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION).then(async (cache) => {
      // Atomically fetch and validate every static app-shell asset (HTML, CSS, JS chunks, icons, manifest)
      await Promise.all(
        STATIC_PRECACHE_URLS.map(async (urlPath) => {
          const res = await fetchVerifiedStatic(urlPath);
          await cache.put(urlPath, res);
        })
      );
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.map((key) => {
            if (key !== CACHE_VERSION) {
              return caches.delete(key);
            }
            return Promise.resolve(false);
          })
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const { request } = event;

  // Never cache non-GET requests
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Strict security policy: NEVER cache cross-origin calls or API endpoints
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api')) return;
  // Never cache requests carrying auth headers
  if (request.headers.has('authorization')) return;

  // Navigation requests (SPA routes): network-first, updating cached HTML ONLY alongside its CSS/JS assets
  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          const networkRes = await fetch(new Request(request.url, { cache: 'no-cache' }));
          if (networkRes && networkRes.ok && hasExpectedMimeType('/index.html', networkRes)) {
            const htmlClone = networkRes.clone();
            const htmlText = await htmlClone.text();
            const assetRefs = extractAssetRefsFromHtml(htmlText);
            const cache = await caches.open(CACHE_VERSION);

            // Ensure every CSS/JS referenced in the new HTML is cached cleanly before replacing cached index.html
            let assetsReady = true;
            for (const assetPath of assetRefs) {
              const existing = await cache.match(assetPath);
              if (!existing || !hasExpectedMimeType(assetPath, existing)) {
                try {
                  const assetRes = await fetchVerifiedStatic(assetPath);
                  await cache.put(assetPath, assetRes);
                } catch {
                  assetsReady = false;
                  break;
                }
              }
            }

            if (assetsReady) {
              const cleanHeaders = new Headers(networkRes.headers);
              const cachedHtmlResponse = new Response(htmlText, {
                status: networkRes.status,
                statusText: networkRes.statusText,
                headers: cleanHeaders,
              });
              await cache.put('/index.html', cachedHtmlResponse.clone());
              if (url.pathname === '/') {
                await cache.put('/', cachedHtmlResponse.clone());
              }
            }
          }
          return networkRes;
        } catch {
          const activeCache = await caches.open(CACHE_VERSION);
          const cachedShell =
            (await activeCache.match('/index.html')) ||
            (await activeCache.match('/')) ||
            (await caches.match('/index.html')) ||
            (await caches.match('/'));
          if (cachedShell) return cachedShell;
          return new Response('Offline — please reconnect to load MedLingo AI.', {
            status: 503,
            headers: { 'Content-Type': 'text/plain' },
          });
        }
      })()
    );
    return;
  }

  // Only cache approved static assets under same-origin paths
  const isApprovedStatic =
    url.pathname.startsWith('/assets/') ||
    url.pathname.startsWith('/icons/') ||
    STATIC_PRECACHE_URLS.includes(url.pathname) ||
    STATIC_ASSET_EXTENSIONS.test(url.pathname);

  if (!isApprovedStatic) return;

  event.respondWith(
    (async () => {
      const activeCache = await caches.open(CACHE_VERSION);
      const cached = await activeCache.match(request);
      if (cached && hasExpectedMimeType(url.pathname, cached)) {
        return cached;
      }
      const networkRes = await fetch(request);
      if (
        networkRes &&
        networkRes.status === 200 &&
        networkRes.type === 'basic' &&
        hasExpectedMimeType(url.pathname, networkRes)
      ) {
        await activeCache.put(request, networkRes.clone());
      }
      return networkRes;
    })()
  );
});
