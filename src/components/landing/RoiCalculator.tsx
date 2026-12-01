'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Calculator, Clock, ShieldAlert, Zap, ArrowRight, Sparkles } from 'lucide-react';
import { formatFCFA } from '@/lib/money/format';

export const RoiCalculator: React.FC = () => {
  const [invoicesCount, setInvoicesCount] = useState<number>(20);

  // Calculations based on 45 minutes saved per invoice + reduced overdue days + VAT error avoidance
  const hoursSavedPerMonth = Math.round((invoicesCount * 45) / 60);
  const estimatedCashflowAccelerated = invoicesCount * 120000; // estimated FCFA recovered faster
  const daysSavedOnPayment = 18; // Average from 35 days to 17 days

  return (
    <section className="py-12 sm:py-16 bg-[#FAFAF9] dark:bg-[#070a0f] border-b border-slate-100 dark:border-slate-800 scroll-mt-24" id="calculateur-roi">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="bg-white dark:bg-[#111622] rounded-2xl sm:rounded-3xl p-5 sm:p-8 border border-slate-200/80 dark:border-slate-800 shadow-lg">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-center">
            {/* Left: Interactive Controls */}
            <div className="lg:col-span-6">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400 text-[11px] font-bold mb-3">
                <Sparkles className="w-3 h-3" />
                <span>Simulateur d&apos;économies réelles</span>
              </div>
              <h2 className="text-xl sm:text-3xl font-black text-slate-900 dark:text-white tracking-tight leading-tight mb-2.5">
                Combien d’heures et de cash gagnez-vous chaque mois ?
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed mb-5">
                Ajustez le volume mensuel de factures de votre entreprise pour estimer l’impact direct sur votre trésorerie.
              </p>

              {/* Slider Component */}
              <div className="bg-[#FAFAF9] dark:bg-slate-900/80 rounded-2xl p-4 sm:p-5 border border-slate-200/70 dark:border-slate-800">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Factures &amp; Devis / mois :
                  </span>
                  <span className="text-base sm:text-xl font-black text-brand-600 dark:text-brand-400 font-mono">
                    {invoicesCount} factures
                  </span>
                </div>
                <input
                  type="range"
                  min="5"
                  max="100"
                  step="5"
                  value={invoicesCount}
                  onChange={(e) => setInvoicesCount(Number(e.target.value))}
                  className="w-full h-2 bg-slate-200 dark:bg-slate-700 rounded-lg appearance-none cursor-pointer accent-brand-600"
                />
                <div className="flex justify-between text-[10px] font-semibold text-slate-500 dark:text-slate-400 mt-1.5">
                  <span>5 (Indép.)</span>
                  <span>50 (PME)</span>
                  <span>100+ (Agence)</span>
                </div>
              </div>
            </div>

            {/* Right: 4 Cartes KPI compactes — réduites de plus de moitié & alignées 2 par ligne */}
            <div className="lg:col-span-6 grid grid-cols-2 gap-2.5 sm:gap-3">
              {/* Card 1: Hours Saved */}
              <div className="bg-brand-50/70 dark:bg-brand-950/40 p-3 sm:p-3.5 rounded-xl border border-brand-200/60 dark:border-brand-900/50">
                <div className="w-7 h-7 rounded-lg bg-brand-600 text-white flex items-center justify-center mb-2">
                  <Clock className="w-3.5 h-3.5" />
                </div>
                <div className="text-base sm:text-lg font-black text-brand-900 dark:text-white leading-tight mb-0.5">
                  +{hoursSavedPerMonth} h / mois
                </div>
                <p className="text-[10px] sm:text-[11px] text-brand-700 dark:text-brand-300 font-medium leading-snug">
                  De temps administratif récupéré.
                </p>
              </div>

              {/* Card 2: Cashflow Accelerated */}
              <div className="bg-emerald-50/70 dark:bg-emerald-950/40 p-3 sm:p-3.5 rounded-xl border border-emerald-200/60 dark:border-emerald-900/50">
                <div className="w-7 h-7 rounded-lg bg-emerald-600 text-white flex items-center justify-center mb-2">
                  <Zap className="w-3.5 h-3.5" />
                </div>
                <div className="text-base sm:text-lg font-black text-emerald-900 dark:text-white leading-tight mb-0.5">
                  {formatFCFA(estimatedCashflowAccelerated)}
                </div>
                <p className="text-[10px] sm:text-[11px] text-emerald-700 dark:text-emerald-300 font-medium leading-snug">
                  Encaissés plus vite via Mobile Money.
                </p>
              </div>

              {/* Card 3: Days Saved */}
              <div className="bg-amber-50/70 dark:bg-amber-950/40 p-3 sm:p-3.5 rounded-xl border border-amber-200/60 dark:border-amber-900/50">
                <div className="w-7 h-7 rounded-lg bg-amber-600 text-white flex items-center justify-center mb-2">
                  <Calculator className="w-3.5 h-3.5" />
                </div>
                <div className="text-base sm:text-lg font-black text-amber-900 dark:text-white leading-tight mb-0.5">
                  -{daysSavedOnPayment} jours
                </div>
                <p className="text-[10px] sm:text-[11px] text-amber-700 dark:text-amber-300 font-medium leading-snug">
                  Sur vos délais grâce à WhatsApp.
                </p>
              </div>

              {/* Card 4: Tax Compliance */}
              <div className="bg-indigo-50/70 dark:bg-indigo-950/40 p-3 sm:p-3.5 rounded-xl border border-indigo-200/60 dark:border-indigo-900/50">
                <div className="w-7 h-7 rounded-lg bg-indigo-600 text-white flex items-center justify-center mb-2">
                  <ShieldAlert className="w-3.5 h-3.5" />
                </div>
                <div className="text-base sm:text-lg font-black text-indigo-900 dark:text-white leading-tight mb-0.5">
                  0 erreur
                </div>
                <p className="text-[10px] sm:text-[11px] text-indigo-700 dark:text-indigo-300 font-medium leading-snug">
                  TVA locale (18% / 19%) &amp; OHADA.
                </p>
              </div>

              {/* Bottom Quick CTA — Compact (réduit de moitié) */}
              <div className="col-span-2 pt-2 flex justify-center">
                <Link
                  href="/register"
                  className="inline-flex items-center justify-center gap-1.5 py-2 px-4 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-bold text-xs shadow-sm shadow-brand-600/25 transition-all"
                >
                  <span>Démarrer gratuitement</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
