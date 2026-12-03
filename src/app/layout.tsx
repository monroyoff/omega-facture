import type { Metadata, Viewport } from 'next';
import './globals.css';
import { InvoiceProvider } from '@/lib/store/invoice-context';
import { AuthGuard } from '@/components/layout/AuthGuard';
import { GlobalUpgradeModal } from '@/components/subscription/GlobalUpgradeModal';
import { AutoUpdateWatcher } from '@/components/common/AutoUpdateWatcher';

const siteUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://omegafacture.site';

export const viewport: Viewport = {
  themeColor: '#1D4ED8',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: 'OMEGA FACTURE — SaaS de Facturation, Devis & Pilotage Financier UEMOA',
    template: '%s | OMEGA FACTURE',
  },
  description:
    "Solution de facturation professionnelle pour l'Afrique francophone. Conforme UEMOA, montants en FCFA, devis, TVA, acomptes et partage WhatsApp.",
  openGraph: {
    title: 'OMEGA FACTURE — SaaS de Facturation & Devis UEMOA',
    description:
      "Solution de facturation professionnelle pour l'Afrique francophone. Conforme UEMOA, montants en FCFA, devis, TVA et partage WhatsApp.",
    url: siteUrl,
    siteName: 'OMEGA FACTURE',
    locale: 'fr_FR',
    type: 'website',
    images: [
      {
        url: '/images/landing/hero-saas-showcase.jpg',
        width: 1200,
        height: 670,
        alt: 'OMEGA FACTURE — Interface SaaS de Facturation & Devis UEMOA',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'OMEGA FACTURE — SaaS de Facturation & Devis UEMOA',
    description:
      "Solution de facturation professionnelle pour l'Afrique francophone. Conforme UEMOA, montants en FCFA, devis, TVA et partage WhatsApp.",
    images: ['/images/landing/hero-saas-showcase.jpg'],
  },
  icons: {
    icon: [
      { url: '/icons/favicon-48x48.png', sizes: '48x48', type: 'image/png' },
      { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [
      { url: '/icons/apple-touch-icon.png', sizes: '180x180', type: 'image/png' },
    ],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'OMEGA FACTURE',
  },
  verification: {
    google: ['3cD17ybVzPuK91mNz6HBh7NQBv1UelD7HFhikEMBOFc', '5a187ae36d30dd48'],
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="fr"
      className="h-full"
      suppressHydrationWarning
      style={{ fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif' }}
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `
              // Auto-récupération en cas d'erreur de chunk Next.js après déploiement (coupe-circuit 15s)
              window.addEventListener('error', function(event) {
                var target = event && event.target;
                var isAssetError = target && (target.tagName === 'SCRIPT' || target.tagName === 'LINK');
                var isChunkError = event && event.message && event.message.indexOf('Loading chunk') !== -1;
                if (isAssetError || isChunkError) {
                  try {
                    var lockKey = 'facturo_asset_reload_timestamp';
                    var last = sessionStorage.getItem(lockKey);
                    var now = Date.now();
                    if (!last || now - parseInt(last, 10) > 15000) {
                      sessionStorage.setItem(lockKey, now.toString());
                      window.location.reload();
                    }
                  } catch (e) {}
                }
              }, true);

              // Enregistrement du Service Worker PWA sans AUCUN rechargement à la 1re visite
              if ('serviceWorker' in navigator && (window.location.protocol === 'https:' || window.location.hostname === 'localhost')) {
                window.addEventListener('load', function() {
                  var hadController = Boolean(navigator.serviceWorker.controller);
                  var refreshing = false;

                  navigator.serviceWorker.addEventListener('controllerchange', function() {
                    // Ne recharger QUE si un contrôleur SW existait déjà avant l'enregistrement (zéro reload 1re visite)
                    if (!hadController || refreshing) return;
                    try {
                      var swKey = 'omega_sw_reload_ts';
                      var lastReload = parseInt(sessionStorage.getItem(swKey) || '0', 10);
                      if (Date.now() - lastReload < 15000) return;
                      sessionStorage.setItem(swKey, String(Date.now()));
                    } catch (e) {}
                    refreshing = true;
                    window.location.reload();
                  });

                  navigator.serviceWorker.register('/sw.js').catch(function(err) {
                    console.warn('[SW Registration Error] :', err);
                  });
                });
              }
            `,
          }}
        />
      </head>
      <body
        className="h-full bg-slate-50/70 dark:bg-[#070a0f] text-slate-900 dark:text-slate-100 antialiased font-sans"
        suppressHydrationWarning
      >
        <AutoUpdateWatcher />
        <InvoiceProvider>
          <AuthGuard>{children}</AuthGuard>
          <GlobalUpgradeModal />
        </InvoiceProvider>
      </body>
    </html>
  );
}
