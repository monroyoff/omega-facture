'use client';

import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import {
  Mail,
  Building2,
  ShieldCheck,
  Camera,
  LogOut,
  Settings,
  X,
  Check,
  ExternalLink,
  HelpCircle,
  Hash,
  Crown,
  RotateCcw,
  Users,
} from 'lucide-react';
import { useInvoices } from '@/lib/store/invoice-context';
import { formatDateFR } from '@/lib/money/format';

interface UserSessionModalProps {
  isOpen: boolean;
  onClose: () => void;
  anchor?: 'header' | 'sidebar' | 'center';
}

const PRESET_AVATARS = [
  'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?w=160&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=160&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=160&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=160&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1580489944761-15a19d654956?w=160&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1492562080023-ab3db95bfbce?w=160&auto=format&fit=crop&q=80',
];

export const UserSessionModal: React.FC<UserSessionModalProps> = ({ isOpen, onClose }) => {
  const { currentUser, logout, updateUserProfile, userPlan, realInvoicesCount, openUpgradeModal, permissions } = useInvoices();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [mounted, setMounted] = useState(false);
  const [showPresets, setShowPresets] = useState(false);
  const [photoUpdated, setPhotoUpdated] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [refreshingApp, setRefreshingApp] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Verrouiller le scroll arrière-plan sur mobile quand la modale est ouverte
  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  const handleForceRefresh = async () => {
    setRefreshingApp(true);
    try {
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        for (const reg of regs) {
          await reg.unregister();
        }
      }
    } catch (e) {
      console.warn('Erreur purge cache:', e);
    }
    window.location.reload();
  };

  if (!mounted || !isOpen || !currentUser) return null;

  const firstName =
    currentUser.firstName ||
    (currentUser.name ? currentUser.name.split(' ')[0] : currentUser.email ? currentUser.email.split('@')[0] : 'Utilisateur');
  const lastName =
    currentUser.lastName ||
    (currentUser.name ? currentUser.name.split(' ').slice(1).join(' ') : '');
  const fullName = `${firstName} ${lastName}`.trim();
  const organization = currentUser.organization || 'Mon Entreprise';
  const email = currentUser.email || currentUser.phone || 'Non renseigné';
  const role = currentUser.role || 'Propriétaire / Gérant';
  const country = currentUser.country || 'Bénin';
  const ifuDisplay = currentUser.ifu ? `IFU ${currentUser.ifu} • ${country}` : country;
  const avatar =
    currentUser.avatar ||
    `https://ui-avatars.com/api/?name=${encodeURIComponent(fullName)}&background=2563eb&color=fff&size=160&bold=true`;

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        if (typeof reader.result === 'string') {
          updateUserProfile({ avatar: reader.result });
          setPhotoUpdated(true);
          setTimeout(() => setPhotoUpdated(false), 2500);
        }
      };
      reader.readAsDataURL(file);
    }
  };

  const handleSelectPreset = (url: string) => {
    updateUserProfile({ avatar: url });
    setShowPresets(false);
    setPhotoUpdated(true);
    setTimeout(() => setPhotoUpdated(false), 2500);
  };

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await logout();
    } catch (e) {
      console.warn('[UserSessionModal] Logout error:', e);
    }
    onClose();
    if (typeof window !== 'undefined') {
      window.location.replace('/login');
    }
  };

  const modalContent = (
    <div className="fixed inset-0 z-[160] flex items-end sm:items-center justify-center p-0 sm:p-4">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs transition-opacity animate-in fade-in duration-150"
        onClick={onClose}
      />

      {/* Hidden file input */}
      <input
        type="file"
        ref={fileInputRef}
        onChange={handlePhotoUpload}
        accept="image/*"
        className="hidden"
      />

      {/* Mobile-First Bottom Sheet / Desktop Centered Modal avec Header & Footer fixes */}
      <div className="relative w-full sm:max-w-md bg-white dark:bg-[#111622] rounded-t-3xl sm:rounded-3xl border-t sm:border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col max-h-[90dvh] sm:max-h-[88vh] overflow-hidden z-10 animate-in fade-in zoom-in-95 duration-200">
        {/* 1. En-tête fixe compact (jamais superposé sur le nom) */}
        <div className="shrink-0 bg-gradient-to-r from-brand-700 via-brand-600 to-brand-800 px-4 sm:px-5 py-3.5 text-white flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/15 text-[10px] font-bold text-white shrink-0">
              <ShieldCheck className="w-3 h-3 text-emerald-300" />
              <span>Actif</span>
            </div>
            <h2 className="text-sm sm:text-base font-black tracking-tight truncate">
              Mon Espace Professionnel
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full bg-white/15 hover:bg-white/25 text-white transition-colors cursor-pointer shrink-0"
            title="Fermer"
            aria-label="Fermer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 2. Corps défilant fluide sur mobile */}
        <div className="flex-1 overflow-y-auto overscroll-contain px-4 sm:px-5 py-4 space-y-3.5">
          {/* Profil Utilisateur — Alignement propre sans aucun chevauchement */}
          <div className="flex items-center gap-3">
            <div className="relative group shrink-0">
              <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl overflow-hidden ring-2 ring-brand-100 dark:ring-slate-700 shadow-md bg-slate-100 dark:bg-slate-800">
                <img
                  src={avatar}
                  alt={fullName}
                  className="w-full h-full object-cover"
                />
              </div>
              <span className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-[#111622] flex items-center justify-center">
                <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
              </span>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="absolute inset-0 rounded-2xl bg-slate-950/50 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center text-white cursor-pointer"
                title="Changer de photo"
              >
                <Camera className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 min-w-0">
              <div className="text-sm sm:text-base font-black text-slate-900 dark:text-white leading-snug break-words">
                {firstName}{' '}
                <span className="text-slate-600 dark:text-slate-300 font-bold">{lastName}</span>
              </div>
              <p className="text-[11px] sm:text-xs text-brand-600 dark:text-brand-400 font-bold truncate mt-0.5">
                {role}
              </p>
              <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                <Building2 className="w-3 h-3 text-slate-400 shrink-0" />
                <span className="truncate">{organization}</span>
              </div>
            </div>
          </div>

          {/* Toast photo mise à jour */}
          {photoUpdated && (
            <div className="p-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-xs flex items-center justify-center gap-1.5">
              <Check className="w-3.5 h-3.5 text-emerald-600" />
              <span>Photo de profil mise à jour !</span>
            </div>
          )}

          {/* Actions Avatar compactes (2 colonnes égales sur mobile) */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="py-1.5 px-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-[11px] transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Camera className="w-3.5 h-3.5 text-brand-600 shrink-0" />
              <span className="truncate">Importer photo</span>
            </button>
            <button
              type="button"
              onClick={() => setShowPresets(!showPresets)}
              className="py-1.5 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 font-semibold text-[11px] transition-colors cursor-pointer truncate"
            >
              {showPresets ? 'Masquer avatars' : 'Choisir un avatar'}
            </button>
          </div>

          {/* Preset Avatars Grid */}
          {showPresets && (
            <div className="p-2.5 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 space-y-2">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                Sélectionnez un avatar :
              </span>
              <div className="grid grid-cols-6 gap-2">
                {PRESET_AVATARS.map((url, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => handleSelectPreset(url)}
                    className="aspect-square rounded-xl overflow-hidden border-2 border-transparent hover:border-brand-600 transition-all cursor-pointer"
                  >
                    <img src={url} alt={`Avatar preset ${i}`} className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Carte Formule & Échéance (Date formatée proprement JJ/MM/AAAA) */}
          <div className="p-3 rounded-2xl bg-gradient-to-r from-brand-50 to-indigo-50 dark:from-brand-950/40 dark:to-indigo-950/40 border border-brand-200/60 dark:border-brand-800/60 flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-brand-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                <Crown className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                  {userPlan === 'business' ? 'Plan Business' : userPlan === 'pro' ? 'Plan Pro' : 'Plan Gratuit'}
                </div>
                <div className="text-[11px] text-slate-600 dark:text-slate-300 truncate">
                  {userPlan === 'free'
                    ? `${realInvoicesCount}/5 factures émises`
                    : currentUser.subscriptionExpiresAt
                    ? `Actif jusqu'au ${formatDateFR(currentUser.subscriptionExpiresAt)}`
                    : 'Factures & devis illimités'}
                </div>
              </div>
            </div>

            {permissions.canManageBilling && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  openUpgradeModal(userPlan === 'pro' ? 'pro' : 'business');
                }}
                className="px-3 py-1.5 rounded-xl bg-brand-600 hover:bg-brand-700 active:scale-95 text-white font-bold text-[11px] shadow-xs transition-all cursor-pointer shrink-0"
              >
                {userPlan === 'free' ? 'Passer à Pro' : 'Prolonger'}
              </button>
            )}
          </div>

          {/* Coordonnées détaillées */}
          <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 space-y-2.5 text-xs">
            <div className="font-bold text-slate-900 dark:text-white uppercase tracking-wider text-[10px] flex items-center justify-between gap-2">
              <span>Coordonnées de l&apos;utilisateur</span>
              <span className="inline-flex items-center gap-1 text-[10px] text-emerald-600 dark:text-emerald-400 font-bold bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 rounded-full border border-emerald-200/60 shrink-0">
                <Check className="w-2.5 h-2.5" />
                Vérifié
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-slate-200/60 dark:border-slate-800">
              <div className="min-w-0">
                <span className="text-[10px] text-slate-400 font-medium block">Prénom</span>
                <span className="font-bold text-slate-900 dark:text-white text-xs truncate block">{firstName}</span>
              </div>
              <div className="min-w-0">
                <span className="text-[10px] text-slate-400 font-medium block">Nom</span>
                <span className="font-bold text-slate-900 dark:text-white text-xs truncate block">{lastName || '—'}</span>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-200/60 dark:border-slate-800 space-y-2">
              <div className="min-w-0">
                <span className="text-[10px] text-slate-400 font-medium block">Email professionnel</span>
                <div className="font-bold text-slate-900 dark:text-white text-xs flex items-center gap-1.5 min-w-0">
                  <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span className="truncate">{email}</span>
                </div>
              </div>

              <div className="min-w-0">
                <span className="text-[10px] text-slate-400 font-medium block">Organisation / Société</span>
                <div className="font-bold text-slate-900 dark:text-white text-xs flex items-center gap-1.5 min-w-0">
                  <Building2 className="w-3.5 h-3.5 text-brand-600 shrink-0" />
                  <span className="truncate">{organization}</span>
                </div>
              </div>

              <div className="min-w-0">
                <span className="text-[10px] text-slate-400 font-medium block">Identifiant fiscal / Pays</span>
                <div className="font-mono text-[11px] text-slate-600 dark:text-slate-300 flex items-center gap-1.5 min-w-0">
                  <Hash className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span className="truncate">{ifuDisplay}</span>
                </div>
              </div>
            </div>
          </div>

          {/* Raccourcis rapides */}
          <div className="space-y-1">
            <Link
              href="/settings#equipe"
              onClick={onClose}
              className="w-full flex items-center justify-between p-2.5 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <div className="flex items-center gap-2 min-w-0">
                <Users className="w-4 h-4 text-brand-600 shrink-0" />
                <span className="truncate">Gérer mon équipe (Multi-utilisateurs)</span>
              </div>
              <ExternalLink className="w-3.5 h-3.5 text-slate-400 opacity-60 shrink-0" />
            </Link>

            <Link
              href="/settings"
              onClick={onClose}
              className="w-full flex items-center justify-between p-2.5 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <div className="flex items-center gap-2 min-w-0">
                <Settings className="w-4 h-4 text-slate-400 shrink-0" />
                <span className="truncate">Modifier mes informations &amp; entreprise</span>
              </div>
              <ExternalLink className="w-3.5 h-3.5 text-slate-400 opacity-60 shrink-0" />
            </Link>

            <Link
              href="/support"
              onClick={onClose}
              className="w-full flex items-center justify-between p-2.5 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <div className="flex items-center gap-2 min-w-0">
                <HelpCircle className="w-4 h-4 text-slate-400 shrink-0" />
                <span className="truncate">Assistance technique &amp; Support</span>
              </div>
              <ExternalLink className="w-3.5 h-3.5 text-slate-400 opacity-60 shrink-0" />
            </Link>
          </div>
        </div>

        {/* 3. Pied de modale fixe : toujours visible, jamais coupé sur mobile */}
        <div className="shrink-0 px-4 sm:px-5 py-3 bg-slate-50/90 dark:bg-[#0d121d] border-t border-slate-200/80 dark:border-slate-800 flex items-center gap-2">
          <button
            type="button"
            onClick={handleForceRefresh}
            disabled={refreshingApp}
            className="flex-1 py-2 px-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-[11px] flex items-center justify-center gap-1.5 transition-all cursor-pointer disabled:opacity-60"
            title="Vider le cache local et télécharger la dernière version"
          >
            <RotateCcw className={`w-3.5 h-3.5 text-brand-600 dark:text-brand-400 shrink-0 ${refreshingApp ? 'animate-spin' : ''}`} />
            <span className="truncate">{refreshingApp ? 'Actualisation...' : 'Actualiser'}</span>
          </button>

          <button
            type="button"
            onClick={handleLogout}
            disabled={loggingOut}
            className="flex-1 py-2 px-3 rounded-xl bg-rose-600 hover:bg-rose-700 active:bg-rose-800 text-white font-extrabold text-[11px] flex items-center justify-center gap-1.5 transition-all shadow-sm shadow-rose-600/20 cursor-pointer disabled:opacity-60 touch-manipulation"
          >
            <LogOut className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{loggingOut ? 'Déconnexion...' : 'Se déconnecter'}</span>
          </button>
        </div>
      </div>
    </div>
  );

  return createPortal(modalContent, document.body);
};
