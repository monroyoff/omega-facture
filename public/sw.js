// OMEGA FACTURE Service Worker v3.0
// Stratégie anti-fuite bande passante : Cache-First pour les assets statiques,
// Network-First + /offline.html pour les navigations HTML, zéro reload forcé à la 1re visite.
const CACHE_NAME = 'omega-facture-cache-v3';
const PRECACHE_ASSETS = [
  '/offline.html',
  '/icons/favicon-48x48.png',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/logo-shield.png',
];

self.addEventListener('install', (event) => {
  // Ne PAS appeler self.skipWaiting() ici pour éviter tout rechargement brutal dès la 1re visite
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(PRECACHE_ASSETS).catch((err) => {
        console.warn('[SW v3] Precache partiel:', err);
      });
    })
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key))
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
  const req = event.request;
  if (req.method !== 'GET') return;

  let parsedUrl;
  try {
    parsedUrl = new URL(req.url);
  } catch {
    return;
  }

  // Contournement direct pour les requêtes externes, API, versions, paiements et Supabase
  if (
    parsedUrl.origin !== self.location.origin ||
    parsedUrl.pathname.startsWith('/api/') ||
    parsedUrl.pathname.includes('version.json') ||
    req.url.includes('fedapay.com') ||
    req.url.includes('paydunya.com') ||
    req.url.includes('supabase.co')
  ) {
    return;
  }

  const pathname = parsedUrl.pathname;

  // 1. CACHE-FIRST pour les ressources statiques & médias (économie maximale de bande passante)
  const isStaticAsset =
    pathname.startsWith('/_next/static/') ||
    pathname.startsWith('/images/') ||
    pathname.startsWith('/icons/');

  if (isStaticAsset) {
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200 && networkResponse.type === 'basic') {
            const responseToCache = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, responseToCache));
          }
          return networkResponse;
        });
      })
    );
    return;
  }

  // 2. NETWORK-FIRST pour les navigations HTML avec secours garanti vers /offline.html
  const isNavigation =
    req.mode === 'navigate' ||
    (req.headers.get('accept') || '').includes('text/html');

  if (isNavigation) {
    event.respondWith(
      fetch(req).catch(async () => {
        const offlinePage = await caches.match('/offline.html');
        if (offlinePage) return offlinePage;
        return new Response('Vous êtes actuellement hors ligne. Veuillez réessayer.', {
          status: 503,
          headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        });
      })
    );
    return;
  }

  // 3. Autres ressources même origine : Network-First avec cache de secours
  event.respondWith(
    fetch(req)
      .then((networkResponse) => {
        if (networkResponse && networkResponse.status === 200 && networkResponse.type === 'basic') {
          const contentType = networkResponse.headers.get('content-type') || '';
          if (!contentType.includes('text/html')) {
            const responseToCache = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, responseToCache));
          }
        }
        return networkResponse;
      })
      .catch(async () => {
        const cached = await caches.match(req);
        if (cached) return cached;
        return new Response('Contenu indisponible hors-ligne', {
          status: 503,
          headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        });
      })
  );
});
