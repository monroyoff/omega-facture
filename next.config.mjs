import fs from 'fs';
import path from 'path';

let appVersion = 'dev';
let appBuildTime = 0;
try {
  const versionFile = path.join(process.cwd(), 'public', 'version.json');
  if (fs.existsSync(versionFile)) {
    const raw = fs.readFileSync(versionFile, 'utf8');
    const parsed = JSON.parse(raw);
    appVersion = parsed.version || 'dev';
    appBuildTime = parsed.buildTime || 0;
  }
} catch (e) {}

const SECURITY_HEADERS = [
  {
    key: 'Strict-Transport-Security',
    value: 'max-age=63072000; includeSubDomains; preload',
  },
  {
    key: 'X-Content-Type-Options',
    value: 'nosniff',
  },
  {
    key: 'X-Frame-Options',
    value: 'SAMEORIGIN',
  },
  {
    key: 'Referrer-Policy',
    value: 'strict-origin-when-cross-origin',
  },
  {
    key: 'Permissions-Policy',
    value: 'camera=(), microphone=(), geolocation=(), payment=(self)',
  },
  {
    key: 'X-DNS-Prefetch-Control',
    value: 'on',
  },
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  images: {
    formats: ['image/avif', 'image/webp'],
  },
  env: {
    NEXT_PUBLIC_APP_VERSION: appVersion,
    NEXT_PUBLIC_BUILD_TIME: String(appBuildTime),
  },
  async headers() {
    return [
      // 0. En-têtes de sécurité HTTP globaux (toutes les routes)
      {
        source: '/(.*)',
        headers: SECURITY_HEADERS,
      },
      // 1. Assets visuels statiques : cache long terme immutable (protection quota bande passante Vercel)
      {
        source: '/images/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable',
          },
        ],
      },
      {
        source: '/icons/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable',
          },
        ],
      },
      // 2. Pages applicatives HTML : revalidation courte sans bloquer le cache assets
      {
        source: '/((?!_next/static|_next/image|images|icons|api/sync|api/version|favicon.ico|manifest.webmanifest|manifest.json|robots.txt|sitemap.xml|offline.html).*)',
        headers: [
          {
            key: 'Cache-Control',
            value: 'private, no-cache, must-revalidate',
          },
        ],
      },
      // 3. Fichiers de validation Google Search Console
      {
        source: '/google:hash*.html',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=3600, must-revalidate',
          },
          {
            key: 'X-Robots-Tag',
            value: 'noindex, nofollow',
          },
        ],
      },
      // 4. Digital Asset Links pour Android App Links (Google Play Store)
      {
        source: '/.well-known/assetlinks.json',
        headers: [
          {
            key: 'Content-Type',
            value: 'application/json',
          },
          {
            key: 'Cache-Control',
            value: 'public, max-age=3600, must-revalidate',
          },
        ],
      },
      // 5. Service Worker PWA
      {
        source: '/sw.js',
        headers: [
          {
            key: 'Cache-Control',
            value: 'no-cache, no-store, must-revalidate',
          },
          {
            key: 'Content-Type',
            value: 'application/javascript; charset=utf-8',
          },
        ],
      },
      // 6. Page hors-ligne PWA
      {
        source: '/offline.html',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=3600, must-revalidate',
          },
        ],
      },
      // 7. Surveillance continue de version JSON
      {
        source: '/version.json',
        headers: [
          {
            key: 'Cache-Control',
            value: 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0',
          },
          {
            key: 'Content-Type',
            value: 'application/json',
          },
        ],
      },
      // 8. Endpoint API de versioning (revalidation conditionnelle ETag / HTTP 304 = 0 octet)
      {
        source: '/api/version',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, no-cache, must-revalidate',
          },
        ],
      },
      // 9. Endpoint API de synchronisation anti-fuite (ETag / HTTP 304 = 0 octet)
      {
        source: '/api/sync',
        headers: [
          {
            key: 'Cache-Control',
            value: 'private, no-cache, must-revalidate',
          },
        ],
      },
    ];
  },
};

export default nextConfig;
