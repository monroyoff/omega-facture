'use client';

import React, { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { useInvoices } from '@/lib/store/invoice-context';

const PUBLIC_PATHS = [
  '/',
  '/login',
  '/register',
  '/verify-email',
  '/confirm-email',
  '/auth',
  '/reset-password',
  '/invite',
  '/privacy',
  '/politique-de-confidentialite',
  '/delete-account',
  '/suppression-donnees',
  '/support',
  '/payments/callback',
  '/payments/cancel',
  '/api',
];

export const AuthGuard: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const pathname = usePathname() || '/';
  const router = useRouter();
  const { isAuthenticated, authLoading, currentUser, pendingVerificationUser } = useInvoices();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const isPublic =
    pathname === '/' ||
    PUBLIC_PATHS.some(
      (p) => p !== '/' && (pathname === p || pathname.startsWith(p + '/') || pathname.startsWith(p + '?'))
    );

  useEffect(() => {
    if (!mounted || authLoading) return;

    // 1. Sur une route publique (/login, /register) alors qu'on est déjà connecté
    if (isPublic) {
      if (isAuthenticated && currentUser?.emailVerified && (pathname === '/login' || pathname === '/register')) {
        router.replace('/dashboard');
      }
      return;
    }

    // 2. Sur une route protégée sans être authentifié
    if (!isAuthenticated || !currentUser) {
      router.replace('/login');
      return;
    }

    // 3. Compte en attente de validation d'email
    if (!currentUser.emailVerified) {
      const email = currentUser.email || pendingVerificationUser?.email || '';
      router.replace(`/verify-email?email=${encodeURIComponent(email)}`);
      return;
    }
  }, [mounted, authLoading, isAuthenticated, currentUser, pendingVerificationUser, pathname, isPublic, router]);

  // Route publique (y compris '/', pages légales, support, auth) : rendu direct sans aucun blocage
  if (isPublic) {
    return <>{children}</>;
  }

  // Route protégée : ne JAMAIS rendre les enfants tant que la session n'est pas montée, résolue et vérifiée
  if (!mounted || authLoading || !isAuthenticated || !currentUser || !currentUser.emailVerified) {
    return (
      <div className="min-h-screen bg-[#F8F9FA] dark:bg-[#070a0f] flex flex-col items-center justify-center p-6 gap-4">
        <div className="w-12 h-12 rounded-2xl bg-brand-600/10 border border-brand-500/20 flex items-center justify-center shadow-sm">
          <Loader2 className="w-6 h-6 animate-spin text-brand-600 dark:text-brand-400" />
        </div>
        <div className="text-center">
          <p className="text-sm font-bold text-slate-800 dark:text-slate-100 tracking-tight">
            OMEGA FACTURE
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {!mounted || authLoading
              ? 'Vérification de votre session sécurisée...'
              : 'Redirection vers la connexion...'}
          </p>
        </div>
      </div>
    );
  }

  return <>{children}</>;
};
