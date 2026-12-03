import crypto from 'crypto';

/**
 * Échappe les caractères spéciaux HTML pour prévenir toute injection dans les emails / templates.
 */
export function escapeHtml(input: unknown): string {
  const str = String(input ?? '');
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Comparaison en temps constant de deux signatures hexadécimales ou chaînes.
 */
export function timingSafeEqualStr(a: string, b: string): boolean {
  if (!a || !b) return false;
  const bufA = Buffer.from(a.trim().toLowerCase(), 'utf8');
  const bufB = Buffer.from(b.trim().toLowerCase(), 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Retourne l'URL publique canonique sécurisée (sans jamais faire confiance au header Host).
 */
export function getCanonicalAppUrl(): string {
  const envUrl = (process.env.NEXT_PUBLIC_APP_URL || '').trim().replace(/\/+$/, '');
  if (
    envUrl === 'https://omegafacture.site' ||
    envUrl === 'https://www.omegafacture.site' ||
    envUrl.startsWith('http://localhost:') ||
    envUrl.startsWith('http://127.0.0.1:')
  ) {
    return envUrl === 'https://www.omegafacture.site' ? 'https://omegafacture.site' : envUrl;
  }
  return 'https://omegafacture.site';
}
