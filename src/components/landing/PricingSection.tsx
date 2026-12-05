'use client';

import React from 'react';
import Link from 'next/link';
import { Check, ArrowRight, Sparkles } from 'lucide-react';
import { useInvoices } from '@/lib/store/invoice-context';

export const PricingSection: React.FC = () => {
  const { isAuthenticated, openUpgradeModal } = useInvoices();

  return (
    <section className="py-10 sm:py-16 bg-white dark:bg-[#0c1017] border-y border-gray-100 dark:border-gray-800 scroll-mt-24" id="tarifs">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center max-w-3xl mx-auto mb-6 sm:mb-10 reveal-on-scroll">
          <p className="text-[11px] sm:text-xs font-bold uppercase tracking-widest text-brand-600 dark:text-brand-400 mb-1.5 sm:mb-2">
            Tarifs simples &amp; transparents
          </p>
          <h2 className="text-xl sm:text-4xl font-extrabold text-brand-dark dark:text-white tracking-tight">
            Investissez dans la clarté de votre entreprise
          </h2>
          <p className="mt-2 sm:mt-3 text-xs sm:text-base text-gray-600 dark:text-gray-400">
            Payez en FCFA en toute flexibilité avec Mobile Money (Wave, Orange Money, MTN MoMo, Moov) ou Carte Bancaire.
          </p>
        </div>

        <div className="max-w-sm sm:max-w-lg lg:max-w-none mx-auto grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6 lg:gap-8 items-stretch">
          {/* Plan Gratuit */}
          <div className="bg-[#FAFAF9] dark:bg-[#111622] rounded-2xl sm:rounded-3xl p-4 sm:p-6 lg:p-8 border border-gray-200/80 dark:border-gray-800 flex flex-col justify-between transition-all duration-300 hover:shadow-card-subtle reveal-on-scroll">
            <div>
              <div className="mb-2.5 sm:mb-4">
                <span className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-gray-500">
                  Pour débuter
                </span>
                <h3 className="text-lg sm:text-2xl font-bold text-brand-dark dark:text-white mt-0.5 sm:mt-1">
                  Plan Gratuit
                </h3>
                <p className="text-[11px] sm:text-xs text-gray-500 dark:text-gray-400 mt-0.5 sm:mt-1 leading-snug">
                  Idéal pour tester ou démarrer son activité.
                </p>
              </div>

              <div className="py-3 sm:py-5 lg:py-6 border-y border-gray-200/70 dark:border-gray-800 mb-3 sm:mb-5 lg:mb-6">
                <span className="text-2xl sm:text-3xl lg:text-4xl font-extrabold text-brand-dark dark:text-white">0 FCFA</span>
                <span className="text-xs sm:text-sm font-semibold text-gray-500"> / mois</span>
              </div>

              <ul className="space-y-1.5 sm:space-y-3 text-xs sm:text-sm text-gray-600 dark:text-gray-300 mb-4 sm:mb-7 lg:mb-8">
                <li className="flex items-center gap-2 sm:gap-2.5">
                  <Check className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-500 stroke-[2.5] shrink-0" />
                  <span>Jusqu&apos;à 5 factures gratuites / mois</span>
                </li>
                <li className="flex items-center gap-2 sm:gap-2.5">
                  <Check className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-500 stroke-[2.5] shrink-0" />
                  <span>1 utilisateur</span>
                </li>
                <li className="flex items-center gap-2 sm:gap-2.5">
                  <Check className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-500 stroke-[2.5] shrink-0" />
                  <span>Modèles de factures standards</span>
                </li>
                <li className="flex items-center gap-2 sm:gap-2.5">
                  <Check className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-500 stroke-[2.5] shrink-0" />
                  <span>Calcul automatique de TVA</span>
                </li>
              </ul>
            </div>

            <div className="flex justify-center">
              {isAuthenticated ? (
                <Link
                  href="/dashboard"
                  className="inline-flex items-center justify-center py-1.5 px-4 sm:py-2 sm:px-5 rounded-lg sm:rounded-xl border border-gray-300 dark:border-gray-700 hover:border-brand-dark dark:hover:border-white font-bold text-[11px] sm:text-xs text-brand-dark dark:text-white transition-all duration-200 cursor-pointer"
                >
                  Accéder à mon compte
                </Link>
              ) : (
                <Link
                  href="/register"
                  className="inline-flex items-center justify-center py-1.5 px-4 sm:py-2 sm:px-5 rounded-lg sm:rounded-xl border border-gray-300 dark:border-gray-700 hover:border-brand-dark dark:hover:border-white font-bold text-[11px] sm:text-xs text-brand-dark dark:text-white transition-all duration-200 cursor-pointer"
                >
                  Démarrer gratuitement
                </Link>
              )}
            </div>
          </div>

          {/* Plan Pro (Featured) */}
          <div className="bg-white dark:bg-[#111622] rounded-2xl sm:rounded-3xl p-4 sm:p-6 lg:p-8 border-2 border-brand-600 dark:border-brand-500 shadow-lg sm:shadow-xl shadow-brand-600/10 relative flex flex-col justify-between scale-100 lg:-translate-y-2 mt-1.5 lg:mt-0 reveal-on-scroll">
            {/* Badge Most Popular */}
            <div className="absolute -top-3 sm:-top-4 left-1/2 -translate-x-1/2 bg-brand-600 text-white text-[10px] sm:text-[11px] font-black uppercase tracking-widest px-3 py-0.5 sm:px-4 sm:py-1 rounded-full shadow-lg shadow-brand-600/30 flex items-center gap-1 sm:gap-1.5 whitespace-nowrap">
              <Sparkles className="w-2.5 h-2.5 sm:w-3 sm:h-3" />
              <span>Le Plus Populaire</span>
            </div>

            <div>
              <div className="mb-2.5 sm:mb-4 pt-1 sm:pt-0">
                <span className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-brand-600 dark:text-brand-400">
                  Indépendants &amp; PME
                </span>
                <h3 className="text-lg sm:text-2xl font-bold text-brand-dark dark:text-white mt-0.5 sm:mt-1">
                  Plan Pro
                </h3>
                <p className="text-[11px] sm:text-xs text-gray-500 dark:text-gray-400 mt-0.5 sm:mt-1 leading-snug">
                  Pour les indépendants, consultants et binômes (2 utilisateurs max).
                </p>
              </div>

              <div className="py-3 sm:py-5 lg:py-6 border-y border-gray-100 dark:border-gray-800 mb-3 sm:mb-5 lg:mb-6">
                <span className="text-2xl sm:text-3xl lg:text-4xl font-extrabold text-brand-dark dark:text-white">5 000 FCFA</span>
                <span className="text-xs sm:text-sm font-semibold text-gray-500"> / mois</span>
              </div>

              <ul className="space-y-1.5 sm:space-y-3 text-xs sm:text-sm text-gray-700 dark:text-gray-200 mb-4 sm:mb-7 lg:mb-8">
                <li className="flex items-center gap-2 sm:gap-2.5 font-medium">
                  <Check className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-brand-600 dark:text-brand-400 stroke-[2.5] shrink-0" />
                  <span>Factures &amp; devis illimités</span>
                </li>
                <li className="flex items-center gap-2 sm:gap-2.5 font-medium">
                  <Check className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-brand-600 dark:text-brand-400 stroke-[2.5] shrink-0" />
                  <span><strong>Accès 2 utilisateurs</strong> (maximum 2)</span>
                </li>
                <li className="flex items-center gap-2 sm:gap-2.5">
                  <Check className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-brand-600 dark:text-brand-400 stroke-[2.5] shrink-0" />
                  <span>Relances automatiques par WhatsApp &amp; Email</span>
                </li>
                <li className="flex items-center gap-2 sm:gap-2.5">
                  <Check className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-brand-600 dark:text-brand-400 stroke-[2.5] shrink-0" />
                  <span>Calcul automatique TVA selon votre pays &amp; retenues</span>
                </li>
                <li className="flex items-center gap-2 sm:gap-2.5">
                  <Check className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-brand-600 dark:text-brand-400 stroke-[2.5] shrink-0" />
                  <span>Export comptable Excel / PDF</span>
                </li>
                <li className="flex items-center gap-2 sm:gap-2.5">
                  <Check className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-brand-600 dark:text-brand-400 stroke-[2.5] shrink-0" />
                  <span>Personnalisation complète avec logo</span>
                </li>
              </ul>
            </div>

            <div className="flex justify-center">
              {isAuthenticated ? (
                <button
                  type="button"
                  onClick={() => openUpgradeModal('pro')}
                  className="inline-flex items-center justify-center py-1.5 px-4 sm:py-2 sm:px-5 rounded-lg sm:rounded-xl bg-brand-600 hover:bg-brand-700 font-bold text-[11px] sm:text-xs text-white shadow-md shadow-brand-600/25 transition-all duration-200 cursor-pointer"
                >
                  Choisir le Plan Pro
                </button>
              ) : (
                <Link
                  href="/register?plan=pro"
                  className="inline-flex items-center justify-center py-1.5 px-4 sm:py-2 sm:px-5 rounded-lg sm:rounded-xl bg-brand-600 hover:bg-brand-700 font-bold text-[11px] sm:text-xs text-white shadow-md shadow-brand-600/25 transition-all duration-200 cursor-pointer"
                >
                  Choisir le Plan Pro
                </Link>
              )}
            </div>
          </div>

          {/* Plan Business */}
          <div className="bg-[#FAFAF9] dark:bg-[#111622] rounded-2xl sm:rounded-3xl p-4 sm:p-6 lg:p-8 border border-gray-200/80 dark:border-gray-800 flex flex-col justify-between transition-all duration-300 hover:shadow-card-subtle reveal-on-scroll">
            <div>
              <div className="mb-2.5 sm:mb-4">
                <span className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-gray-500">
                  Équipes en essor
                </span>
                <h3 className="text-lg sm:text-2xl font-bold text-brand-dark dark:text-white mt-0.5 sm:mt-1">
                  Plan Business
                </h3>
                <p className="text-[11px] sm:text-xs text-gray-500 dark:text-gray-400 mt-0.5 sm:mt-1 leading-snug">
                  Pour les PME et entreprises en pleine croissance.
                </p>
              </div>

              <div className="py-3 sm:py-5 lg:py-6 border-y border-gray-200/70 dark:border-gray-800 mb-3 sm:mb-5 lg:mb-6">
                <span className="text-2xl sm:text-3xl lg:text-4xl font-extrabold text-brand-dark dark:text-white">15 000 FCFA</span>
                <span className="text-xs sm:text-sm font-semibold text-gray-500"> / mois</span>
              </div>

              <ul className="space-y-1.5 sm:space-y-3 text-xs sm:text-sm text-gray-600 dark:text-gray-300 mb-4 sm:mb-7 lg:mb-8">
                <li className="flex items-center gap-2 sm:gap-2.5">
                  <Check className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-500 stroke-[2.5] shrink-0" />
                  <span>Tout le Plan Pro en illimité</span>
                </li>
                <li className="flex items-center gap-2 sm:gap-2.5">
                  <Check className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-500 stroke-[2.5] shrink-0" />
                  <span>Multi-utilisateurs (jusqu'à 10 membres)</span>
                </li>
                <li className="flex items-center gap-2 sm:gap-2.5">
                  <Check className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-500 stroke-[2.5] shrink-0" />
                  <span>Rôles et permissions comptables avancés</span>
                </li>
                <li className="flex items-center gap-2 sm:gap-2.5">
                  <Check className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-500 stroke-[2.5] shrink-0" />
                  <span>Support prioritaire WhatsApp 24/7 dédié</span>
                </li>
                <li className="flex items-center gap-2 sm:gap-2.5">
                  <Check className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-500 stroke-[2.5] shrink-0" />
                  <span>Accès API &amp; intégration comptable</span>
                </li>
              </ul>
            </div>

            <div className="flex justify-center">
              {isAuthenticated ? (
                <button
                  type="button"
                  onClick={() => openUpgradeModal('business')}
                  className="inline-flex items-center justify-center py-1.5 px-4 sm:py-2 sm:px-5 rounded-lg sm:rounded-xl border border-gray-300 dark:border-gray-700 hover:border-brand-dark dark:hover:border-white font-bold text-[11px] sm:text-xs text-brand-dark dark:text-white transition-all duration-200 cursor-pointer"
                >
                  Passer au Business
                </button>
              ) : (
                <Link
                  href="/register?plan=business"
                  className="inline-flex items-center justify-center py-1.5 px-4 sm:py-2 sm:px-5 rounded-lg sm:rounded-xl border border-gray-300 dark:border-gray-700 hover:border-brand-dark dark:hover:border-white font-bold text-[11px] sm:text-xs text-brand-dark dark:text-white transition-all duration-200 cursor-pointer"
                >
                  Passer au Business
                </Link>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

