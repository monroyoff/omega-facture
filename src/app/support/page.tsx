'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { Sidebar } from '@/components/layout/Sidebar';
import { Header } from '@/components/layout/Header';
import { useInvoices } from '@/lib/store/invoice-context';
import {
  HelpCircle,
  Phone,
  Mail,
  ExternalLink,
  ArrowLeft,
  LayoutDashboard,
  ShieldCheck,
  Trash2,
} from 'lucide-react';

export default function SupportPage() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const { isAuthenticated } = useInvoices();

  useEffect(() => {
    setMounted(true);
  }, []);

  const showConnectedShell = mounted && isAuthenticated;
  const currentYear = new Date().getFullYear();

  const faqs = [
    {
      q: 'Comment modifier une facture enregistrée en brouillon ?',
      a: 'Dans le tableau des factures, cliquez directement sur le bouton orange "Modifier" situé à droite de la ligne du brouillon, ou ouvrez l\'aperçu et cliquez sur "Modifier". Par conformité comptable OHADA, les factures déjà soldées ou encaissées sont verrouillées.',
    },
    {
      q: 'Comment s\'applique la TVA selon mon pays (UEMOA & Europe) ?',
      a: 'Le calcul s\'adapte automatiquement au taux légal de votre pays : 18% (Bénin, Côte d\'Ivoire, Sénégal, Togo, Burkina Faso, Mali, Guinée-Bissau), 19% au Niger, 20% en France et 21% en Belgique, avec prise en charge des taux réduits et du 0% exonéré. La TVA est toujours calculée sur le Net Commercial HT après remise globale.',
    },
    {
      q: 'Les factures générées sont-elles conformes ?',
      a: 'Oui, chaque facture émise intègre les mentions légales obligatoires (IFU/NIF/NCC/NINEA/SIRET/TVA), les dates d\'émission/échéance, la ventilation par taux de TVA, un numéro séquentiel et la signature électronique.',
    },
    {
      q: 'Comment partager une facture via WhatsApp ou Email ?',
      a: 'Dans la liste des factures ou l\'aperçu, téléchargez d\'abord le PDF officiel puis cliquez sur l\'icône Partager pour ouvrir un message prérempli dans WhatsApp ou votre messagerie email.',
    },
    {
      q: 'Comment demander la suppression de mon compte et de mes données ?',
      a: 'Vous pouvez demander la suppression complète de votre compte depuis Paramètres > Mon Compte ou directement via notre page dédiée /delete-account.',
    },
  ];

  const supportBody = (
    <main className="flex-1 p-3.5 sm:p-6 lg:p-8 space-y-5 sm:space-y-6 max-w-4xl w-full mx-auto min-w-0">
      <div>
        <h1 className="text-xl sm:text-2xl md:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight">
          Centre d’Aide &amp; Assistance
        </h1>
        <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
          Questions fréquentes, guides et support technique dédié OMEGA FACTURE.
        </p>
      </div>

      {/* Quick contact cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <a
          href="https://wa.me/2290195444430?text=Bonjour%20Support%20OMEGA%20FACTURE"
          target="_blank"
          rel="noopener noreferrer"
          className="p-5 rounded-3xl bg-emerald-50 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800 hover:shadow-md transition-all flex items-center justify-between group"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-emerald-500 text-white flex items-center justify-center shrink-0">
              <Phone className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="font-bold text-slate-900 dark:text-white text-sm">
                Assistance WhatsApp Directe
              </h3>
              <p className="text-xs text-slate-500 mt-0.5 truncate">+229 01 95 44 44 30</p>
            </div>
          </div>
          <ExternalLink className="w-4 h-4 text-emerald-600 shrink-0 group-hover:translate-x-0.5 transition-transform" />
        </a>

        <a
          href="mailto:contact@omegafacture.site?subject=Support%20OMEGA%20FACTURE"
          className="p-5 rounded-3xl bg-blue-50 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-800 hover:shadow-md transition-all flex items-center justify-between group"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-brand-600 text-white flex items-center justify-center shrink-0">
              <Mail className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="font-bold text-slate-900 dark:text-white text-sm">
                Support par Email
              </h3>
              <p className="text-xs text-slate-500 mt-0.5 truncate">contact@omegafacture.site</p>
            </div>
          </div>
          <ExternalLink className="w-4 h-4 text-brand-600 shrink-0 group-hover:translate-x-0.5 transition-transform" />
        </a>
      </div>

      {/* FAQ */}
      <div className="bg-white dark:bg-[#111622] rounded-3xl border border-slate-200/80 dark:border-slate-800 p-5 sm:p-6 shadow-card space-y-4">
        <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <HelpCircle className="w-5 h-5 text-brand-600" />
          Questions Fréquentes
        </h2>

        <div className="space-y-3 pt-2">
          {faqs.map((faq, idx) => (
            <div
              key={idx}
              className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/40 border border-slate-100 dark:border-slate-800 space-y-1.5"
            >
              <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                {faq.q}
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                {faq.a}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Useful legal links */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 pb-6 text-xs text-slate-500 dark:text-slate-400 border-t border-slate-200/70 dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-4">
          <Link
            href="/privacy"
            className="inline-flex items-center gap-1.5 hover:text-brand-600 font-medium transition-colors"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
            <span>Politique de confidentialité</span>
          </Link>
          <Link
            href="/delete-account"
            className="inline-flex items-center gap-1.5 hover:text-rose-600 font-medium transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5 text-rose-500" />
            <span>Suppression des données &amp; compte</span>
          </Link>
        </div>
        <span>© {currentYear} OMEGA FACTURE</span>
      </div>
    </main>
  );

  // Vue connectée : conserve la Sidebar + Header applicatif
  if (showConnectedShell) {
    return (
      <div className="min-h-screen bg-[#F8F9FA] dark:bg-[#070a0f] flex flex-col">
        <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} activePath="/support" />
        <div className="lg:pl-72 flex flex-col flex-1 min-w-0 w-full overflow-x-hidden">
          <Header onOpenSidebar={() => setSidebarOpen(true)} />
          {supportBody}
        </div>
      </div>
    );
  }

  // Vue 100 % publique et autonome (aucune Sidebar ni Header connecté requis)
  return (
    <div className="min-h-screen bg-[#F8F9FA] dark:bg-[#070a0f] flex flex-col min-w-0 w-full overflow-x-hidden">
      <header className="sticky top-0 z-30 min-h-[4rem] pt-[env(safe-area-inset-top)] bg-white/90 dark:bg-[#0c1017]/90 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800 px-4 sm:px-8 flex items-center justify-between gap-3">
        <Link href="/" className="flex items-center gap-2.5 shrink-0">
          <img
            src="/icons/logo-shield.png"
            alt="OMEGA FACTURE"
            className="w-8 h-8 rounded-xl object-cover shadow-md shadow-brand-600/20"
          />
          <span className="font-black text-sm sm:text-base text-slate-900 dark:text-white tracking-tight">
            OMEGA <span className="text-brand-600 dark:text-brand-400">FACTURE</span>
          </span>
        </Link>

        <div className="flex items-center gap-2">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Retour accueil</span>
          </Link>
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold shadow-sm transition-colors"
          >
            <LayoutDashboard className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Tableau de bord</span>
            <span className="sm:hidden">Accès app</span>
          </Link>
        </div>
      </header>

      {supportBody}
    </div>
  );
}
