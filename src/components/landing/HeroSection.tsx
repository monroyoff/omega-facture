'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { HeroInvoiceSimulator } from './HeroInvoiceSimulator';
import {
  ArrowRight,
  Play,
  Check,
  ShieldCheck,
  Sparkles,
  Star,
  Calculator,
  LayoutDashboard,
  CheckCircle2,
  TrendingUp,
  MessageSquare,
  Zap,
} from 'lucide-react';
import { useInvoices } from '@/lib/store/invoice-context';
import { GooglePlayBadge } from '@/components/common/GooglePlayBadge';

export const HeroSection: React.FC = () => {
  const { isAuthenticated } = useInvoices();
  const [viewMode, setViewMode] = useState<'preview' | 'simulator'>('preview');

  const scrollToVisite = (e: React.MouseEvent) => {
    e.preventDefault();
    const el = document.getElementById('visite');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const partnerLogos = [
    { name: 'Wave', badge: '🌊 Wave Mobile Money' },
    { name: 'Orange Money', badge: '🟧 Orange Money' },
    { name: 'MTN MoMo', badge: '🟨 MTN MoMo' },
    { name: 'Moov Money', badge: '🟦 Moov Money' },
    { name: 'Ecobank', badge: '🏦 Ecobank UEMOA' },
    { name: 'Coris Bank', badge: '🏛️ Coris Bank' },
    { name: 'Bank of Africa', badge: '🌍 Bank of Africa' },
    { name: 'Carte Bancaire', badge: '💳 Carte UEMOA / Visa' },
  ];

  return (
    <section className="relative pt-24 sm:pt-32 md:pt-36 pb-12 md:pb-16 overflow-hidden bg-white/50 dark:bg-slate-950/50" data-purpose="hero-section">
      {/* Background Dot Grid Mesh */}
      <div className="absolute inset-0 bg-[radial-gradient(#cbd5e1_1px,transparent_1px)] dark:bg-[radial-gradient(#1e293b_1px,transparent_1px)] [background-size:28px_28px] opacity-60 -z-20 pointer-events-none" />

      {/* Radiant Glowing Ambient Lights */}
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[850px] h-[650px] bg-gradient-to-tr from-brand-600/15 via-indigo-600/12 to-emerald-500/10 rounded-full blur-[120px] pointer-events-none -z-10" />
      <div className="absolute top-1/3 right-4 w-96 h-96 bg-blue-500/10 rounded-full blur-[100px] pointer-events-none -z-10" />
      <div className="absolute top-1/3 left-4 w-96 h-96 bg-emerald-500/10 rounded-full blur-[100px] pointer-events-none -z-10" />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
        {/* Top Pill Tagline with Pulse */}
        <div className="flex justify-center mb-4">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white dark:bg-slate-900 border border-brand-200/90 dark:border-brand-800/80 text-brand-700 dark:text-brand-300 text-[11px] sm:text-xs font-bold shadow-sm">
            <span className="relative flex h-2 w-2 shrink-0">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-500 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
            </span>
            <Sparkles className="w-3 h-3 text-brand-600 dark:text-brand-400 shrink-0" />
            <span>N°1 de la Facturation UEMOA • Conforme OHADA</span>
          </div>
        </div>

        {/* Magnetic Headline */}
        <div className="max-w-4xl mx-auto mb-5">
          <h1 className="text-3xl sm:text-5xl lg:text-6xl font-black tracking-tight text-slate-900 dark:text-white leading-[1.08] mb-4">
            Facturez en toute{' '}
            <span className="bg-gradient-to-r from-brand-600 via-indigo-600 to-blue-500 bg-clip-text text-transparent">
              simplicité
            </span>
            <br className="hidden sm:inline" />{' '}
            et encaissez en{' '}
            <span className="bg-gradient-to-r from-brand-600 via-indigo-600 to-cyan-500 bg-clip-text text-transparent">
              2 clics
            </span>
            .
          </h1>

          <p className="mt-3 text-sm sm:text-base md:text-lg text-slate-600 dark:text-slate-300 max-w-2xl mx-auto leading-relaxed">
            Adieu aux factures bricolées sur Excel et aux retards de paiement. <strong className="text-brand-600 dark:text-brand-400 font-black">OmegaFacture</strong> calcule automatiquement votre{' '}
            <strong className="text-slate-900 dark:text-white font-bold">TVA selon votre pays</strong>, génère vos{' '}
            <strong className="text-slate-900 dark:text-white font-bold">Devis et Factures OHADA</strong> et encaisse par{' '}
            <strong className="text-slate-900 dark:text-white font-bold">Mobile Money, Wave &amp; Virement</strong>.
          </p>
        </div>

        {/* Call To Actions — Compacts, professionnels (taille réduite de moitié) */}
        <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-2.5 mb-5">
          <Link
            href={isAuthenticated ? '/dashboard' : '/register'}
            suppressHydrationWarning
            className="hero-cta-button inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full font-bold text-xs cursor-pointer group bg-brand-600 hover:bg-brand-700 text-white shadow-md shadow-brand-600/25 transition-all hover:-translate-y-0.5 active:translate-y-0 whitespace-nowrap"
          >
            <span suppressHydrationWarning>{isAuthenticated ? 'Accéder à mon compte' : 'Créer ma 1ère facture gratuite'}</span>
            <ArrowRight className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
          </Link>

          <a
            href="#visite"
            onClick={scrollToVisite}
            className="secondary-cta-button inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-full font-bold text-xs cursor-pointer group bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/80 transition-all shadow-sm whitespace-nowrap"
          >
            <Play className="w-3 h-3 text-brand-600 fill-brand-600" />
            <span>Découvrir en images</span>
          </a>

          <GooglePlayBadge variant="compact" />
        </div>

        {/* Reassurance Micro-Badges */}
        <div className="flex flex-wrap items-center justify-center gap-2.5 sm:gap-5 text-[11px] sm:text-xs font-semibold text-slate-500 dark:text-slate-400 mb-6">
          <span className="flex items-center gap-1">
            <Check className="w-3.5 h-3.5 text-emerald-500 stroke-[3]" />
            <span>Gratuit sans carte bancaire</span>
          </span>
          <span className="inline-block w-1 h-1 rounded-full bg-slate-300 dark:bg-slate-700 hidden sm:inline-block"></span>
          <span className="flex items-center gap-1">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 stroke-[2.5]" />
            <span>TVA locale &amp; Mentions OHADA</span>
          </span>
          <span className="inline-block w-1 h-1 rounded-full bg-slate-300 dark:bg-slate-700 hidden sm:inline-block"></span>
          <span className="flex items-center gap-1">
            <Zap className="w-3.5 h-3.5 text-brand-600 stroke-[2.5]" />
            <span>Prêt en 30 secondes</span>
          </span>
        </div>

        {/* Social Proof with Avatars & Star Rating */}
        <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 mb-8">
          <div className="flex items-center -space-x-2.5">
            <img
              src="/images/professionals/aminata-kone.jpg"
              alt="Aminata Koné"
              width={32}
              height={32}
              decoding="async"
              className="w-8 h-8 rounded-full object-cover ring-2 ring-white dark:ring-slate-900 shadow-sm"
            />
            <img
              src="/images/professionals/cheikh-ndiaye.jpg"
              alt="Cheikh Ndiaye"
              width={32}
              height={32}
              decoding="async"
              className="w-8 h-8 rounded-full object-cover ring-2 ring-white dark:ring-slate-900 shadow-sm"
            />
            <img
              src="/images/professionals/fatima-diop.jpg"
              alt="Fatima Diop"
              width={32}
              height={32}
              decoding="async"
              className="w-8 h-8 rounded-full object-cover ring-2 ring-white dark:ring-slate-900 shadow-sm"
            />
            <img
              src="/images/professionals/paul-etoo.jpg"
              alt="Paul-Alain Eto'o"
              width={32}
              height={32}
              decoding="async"
              className="w-8 h-8 rounded-full object-cover ring-2 ring-white dark:ring-slate-900 shadow-sm"
            />
          </div>
          <div className="flex flex-col sm:items-start text-center sm:text-left">
            <div className="flex items-center justify-center sm:justify-start gap-0.5 text-amber-400">
              {[...Array(5)].map((_, i) => (
                <Star key={i} className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
              ))}
              <span className="text-[11px] font-bold text-slate-800 dark:text-slate-200 ml-1">4.9 / 5</span>
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-400 font-medium">
              Adopté par <strong className="text-slate-900 dark:text-white font-bold">+2 500 entrepreneurs</strong> en Afrique francophone
            </p>
          </div>
        </div>

        {/* Ensemble Aperçu 3D / Simulateur — Réduit de moitié pour un rendu compact et pro */}
        <div className="flex items-center justify-center mb-4 scroll-mt-24" id="demo">
          <div className="inline-flex p-1 rounded-xl bg-slate-200/75 dark:bg-slate-900/80 backdrop-blur-md border border-slate-300/60 dark:border-slate-800 shadow-sm">
            <button
              onClick={() => setViewMode('preview')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] sm:text-xs font-bold transition-all duration-200 cursor-pointer whitespace-nowrap ${
                viewMode === 'preview'
                  ? 'bg-brand-600 text-white shadow-sm'
                  : 'text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <LayoutDashboard className="w-3.5 h-3.5 shrink-0" />
              <span>Aperçu Pro (3D)</span>
            </button>
            <button
              onClick={() => setViewMode('simulator')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] sm:text-xs font-bold transition-all duration-200 cursor-pointer whitespace-nowrap ${
                viewMode === 'simulator'
                  ? 'bg-brand-600 text-white shadow-sm'
                  : 'text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Calculator className="w-3.5 h-3.5 shrink-0" />
              <span>Simulateur direct</span>
            </button>
          </div>
        </div>

        {/* Dynamic Display Area — Compact (réduit de moitié) */}
        {viewMode === 'preview' ? (
          /* 3D Showcase Compact */
          <div className="relative max-w-md sm:max-w-xl lg:max-w-2xl mx-auto">
            {/* Ambient Lighting Behind Visual */}
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-4/5 h-3/5 bg-gradient-to-tr from-brand-600/20 via-indigo-600/25 to-emerald-500/20 rounded-full blur-[80px] pointer-events-none -z-10" />

            {/* Main Center Mockup Frame — Compact & 1-line header */}
            <div className="relative rounded-2xl overflow-hidden border border-slate-200/90 dark:border-slate-800 shadow-xl bg-[#090d16] group">
              {/* Window Controls Header (strictement 1 ligne, jamais de retour vertical) */}
              <div className="bg-slate-900/95 px-3 py-2 border-b border-slate-800 flex items-center justify-between gap-2 text-[10px] text-slate-400">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="w-2 h-2 rounded-full bg-rose-500/80 inline-block shrink-0"></span>
                  <span className="w-2 h-2 rounded-full bg-amber-500/80 inline-block shrink-0"></span>
                  <span className="w-2 h-2 rounded-full bg-emerald-500/80 inline-block shrink-0"></span>
                  <span className="ml-1.5 font-mono text-[10px] text-slate-400 truncate">omegafacture.site/dashboard</span>
                </div>
                <div className="flex items-center gap-1 text-emerald-400 font-bold whitespace-nowrap shrink-0">
                  <CheckCircle2 className="w-3 h-3 shrink-0" />
                  <span className="hidden sm:inline">Fintech Pro • UEMOA</span>
                  <span className="sm:hidden">UEMOA</span>
                </div>
              </div>

              {/* Masterpiece 3D Image */}
              <div className="relative">
                <img
                  src="/images/landing/hero-saas-showcase.jpg"
                  alt="Interface professionnelle Omega Facture en 3D"
                  decoding="async"
                  fetchPriority="high"
                  className="w-full h-auto object-cover transition-transform duration-500 group-hover:scale-[1.01]"
                />
              </div>
            </div>
          </div>
        ) : (
          /* Live Interactive Simulator Mode */
          <div className="max-w-3xl mx-auto transition-opacity duration-300">
            <HeroInvoiceSimulator />
          </div>
        )}

        {/* Regional Ecosystem & Banking Strip */}
        <div className="mt-10 pt-6 border-t border-slate-200/70 dark:border-slate-800/80">
          <p className="text-[10.5px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400 mb-4">
            Intégré aux réseaux de paiement &amp; banques leaders en Afrique de l&apos;Ouest
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            {partnerLogos.map((partner, idx) => (
              <div
                key={idx}
                className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-slate-700 dark:text-slate-300 text-[11px] font-bold shadow-sm"
              >
                {partner.badge}
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
};
