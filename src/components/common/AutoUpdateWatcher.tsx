'use client';

import React, { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';

/**
 * AutoUpdateWatcher
 *
 * Vérification douce des nouvelles versions côté serveur (toutes les 5 minutes, HTTP 304 = 0 octet).
 * - Totalement désactivé sur les routes publiques (économie de bande passante & fonctions serverless).
 * - Coupe-circuit sessionStorage anti-boucle de rechargement.
 * - Respecte strictement la saisie en cours (isUserTyping).
 */

const COMPILED_VERSION = process.env.NEXT_PUBLIC_APP_VERSION || '';
const COMPILED_BUILD_TIME = Number(process.env.NEXT_PUBLIC_BUILD_TIME || 0);
const POLL_INTERVAL_MS = 300000; // 5 minutes
const MIN_CHECK_GAP_MS = 30000;
const RELOAD_COOLDOWN_MS = 60000;
const MAX_RELOADS_WINDOW_MS = 300000;
const MAX_RELOADS_PER_WINDOW = 2;

const PUBLIC_NO_POLL_PATHS = [
  '/',
  '/login',
  '/register',
  '/privacy',
  '/politique-de-confidentialite',
  '/delete-account',
  '/suppression-donnees',
  '/support',
  '/verify-email',
  '/confirm-email',
  '/reset-password',
];

function isPublicNoPollRoute(pathname: string | null): boolean {
  if (!pathname || pathname === '/') return true;
  return PUBLIC_NO_POLL_PATHS.some(
    (p) => p !== '/' && (pathname === p || pathname.startsWith(p + '/'))
  );
}

function canTriggerAutoReload(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const now = Date.now();
    const lastTs = parseInt(sessionStorage.getItem('omega_auto_reload_last_ts') || '0', 10);
    if (lastTs && now - lastTs < RELOAD_COOLDOWN_MS) {
      return false;
    }
    const rawHistory = sessionStorage.getItem('omega_auto_reload_history');
    const history: number[] = rawHistory ? JSON.parse(rawHistory) : [];
    const recent = history.filter((t) => typeof t === 'number' && now - t < MAX_RELOADS_WINDOW_MS);
    if (recent.length >= MAX_RELOADS_PER_WINDOW) {
      return false;
    }
    recent.push(now);
    sessionStorage.setItem('omega_auto_reload_last_ts', String(now));
    sessionStorage.setItem('omega_auto_reload_history', JSON.stringify(recent));
    return true;
  } catch {
    return false;
  }
}

export const AutoUpdateWatcher: React.FC = () => {
  const pathname = usePathname();
  const pathnameRef = useRef<string | null>(pathname);
  const currentVersionRef = useRef<string | null>(null);
  const isReloadingRef = useRef<boolean>(false);
  const pendingReloadRef = useRef<boolean>(false);
  const lastCheckTimestampRef = useRef<number>(0);

  pathnameRef.current = pathname;

  const isUserTyping = (): boolean => {
    if (typeof document === 'undefined') return false;
    const activeEl = document.activeElement;
    if (!activeEl) return false;
    const tag = activeEl.tagName.toLowerCase();
    const isInput = tag === 'input' || tag === 'textarea' || tag === 'select';
    const isEditable = activeEl.getAttribute('contenteditable') === 'true';
    return isInput || isEditable;
  };

  const executeAutoReload = async (reason: string = 'new_version') => {
    if (isReloadingRef.current) return;

    if (isUserTyping()) {
      pendingReloadRef.current = true;
      return;
    }

    // Coupe-circuit anti-boucle infinie
    if (!canTriggerAutoReload()) {
      console.warn(`[AutoUpdate] Rechargement (${reason}) bloqué par le coupe-circuit anti-boucle.`);
      return;
    }

    isReloadingRef.current = true;

    try {
      if (typeof window !== 'undefined' && 'caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }

      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        for (const reg of regs) {
          await reg.update();
          if (reg.waiting) {
            reg.waiting.postMessage({ type: 'SKIP_WAITING' });
          }
        }
      }
    } catch (e) {
      console.warn('[AutoUpdate] Nettoyage partiel du cache :', e);
    }

    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  const checkForNewVersion = async () => {
    if (isReloadingRef.current) return;
    if (typeof window === 'undefined') return;

    // Aucun polling sur les routes publiques
    if (isPublicNoPollRoute(pathnameRef.current)) return;

    // Aucune requête si onglet caché, hors-ligne ou utilisateur en cours de saisie
    if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    if (isUserTyping()) return;

    const now = Date.now();
    if (now - lastCheckTimestampRef.current < MIN_CHECK_GAP_MS) return;
    lastCheckTimestampRef.current = now;

    try {
      const savedEtag = sessionStorage.getItem('omega_version_etag') || '';
      const response = await fetch('/api/version', {
        method: 'GET',
        cache: 'no-cache',
        headers: {
          ...(savedEtag ? { 'If-None-Match': savedEtag } : {}),
        },
      });

      if (response.status === 304 || !response.ok) return;

      const serverEtag = response.headers.get('etag');
      const data = await response.json();
      const serverVersion: string = data?.version;
      const serverBuildTime: number = Number(data?.buildTime || 0);

      if (serverEtag || data?.etag) {
        sessionStorage.setItem('omega_version_etag', serverEtag || data.etag);
      }

      if (!serverVersion) return;

      const isBundleOutdated = Boolean(
        COMPILED_VERSION &&
          COMPILED_VERSION !== 'dev' &&
          serverVersion !== COMPILED_VERSION
      );

      const isBuildTimeOutdated = Boolean(
        COMPILED_BUILD_TIME > 0 &&
          serverBuildTime > 0 &&
          serverBuildTime > COMPILED_BUILD_TIME + 2000
      );

      const isSessionOutdated = Boolean(
        currentVersionRef.current &&
          currentVersionRef.current !== serverVersion
      );

      if (isBundleOutdated || isBuildTimeOutdated || isSessionOutdated) {
        sessionStorage.setItem('omega_client_version', serverVersion);
        currentVersionRef.current = serverVersion;
        await executeAutoReload('version_mismatch');
        return;
      }

      if (!currentVersionRef.current) {
        currentVersionRef.current = serverVersion;
        sessionStorage.setItem('omega_client_version', serverVersion);
      }
    } catch {
      // Ignorer silencieusement en cas de coupure réseau temporaire
    }
  };

  useEffect(() => {
    try {
      const saved = sessionStorage.getItem('omega_client_version');
      if (saved) currentVersionRef.current = saved;
    } catch {}

    // Polling toutes les 5 minutes (uniquement sur routes applicatives actives)
    const intervalId = setInterval(() => {
      if (document.visibilityState === 'visible' && !isPublicNoPollRoute(pathnameRef.current)) {
        checkForNewVersion();
      }
    }, POLL_INTERVAL_MS);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && !isPublicNoPollRoute(pathnameRef.current)) {
        checkForNewVersion();
      }
    };

    const handleOnline = () => {
      if (!isPublicNoPollRoute(pathnameRef.current)) {
        checkForNewVersion();
      }
    };

    const handleFocusOut = () => {
      if (pendingReloadRef.current) {
        setTimeout(() => {
          if (!isUserTyping() && pendingReloadRef.current) {
            pendingReloadRef.current = false;
            executeAutoReload('delayed_after_typing');
          }
        }, 1200);
      }
    };

    const handleGlobalError = (event: ErrorEvent) => {
      const msg = event?.message || '';
      if (
        msg.includes('Loading chunk') ||
        msg.includes('ChunkLoadError') ||
        msg.includes('Failed to fetch dynamically imported module')
      ) {
        executeAutoReload('chunk_error_recovery');
      }
    };

    const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
      const reason = String(event?.reason || '');
      if (
        reason.includes('Loading chunk') ||
        reason.includes('ChunkLoadError') ||
        reason.includes('Failed to fetch dynamically imported module')
      ) {
        executeAutoReload('unhandled_chunk_recovery');
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('online', handleOnline);
    document.addEventListener('focusout', handleFocusOut);
    window.addEventListener('error', handleGlobalError);
    window.addEventListener('unhandledrejection', handleUnhandledRejection);

    return () => {
      clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('online', handleOnline);
      document.removeEventListener('focusout', handleFocusOut);
      window.removeEventListener('error', handleGlobalError);
      window.removeEventListener('unhandledrejection', handleUnhandledRejection);
    };
  }, []);

  // Vérification douce lors du passage vers une route applicative protégée
  useEffect(() => {
    if (!isPublicNoPollRoute(pathname)) {
      checkForNewVersion();
    }
  }, [pathname]);

  return null;
};
