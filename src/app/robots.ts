import { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://omegafacture.site';

  return {
    rules: [
      {
        userAgent: '*',
        allow: [
          '/',
          '/politique-de-confidentialite',
          '/privacy',
          '/suppression-donnees',
          '/delete-account',
          '/support',
          '/login',
          '/register',
        ],
        disallow: [
          '/api/',
          '/dashboard',
          '/invoices',
          '/clients',
          '/products',
          '/payments',
          '/reports',
          '/settings',
          '/verify-email',
          '/confirm-email',
          '/invite/',
          '/reset-password',
        ],
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
