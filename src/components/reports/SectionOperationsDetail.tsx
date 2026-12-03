'use client';

import React, { useState, useMemo } from 'react';
import {
  X,
  Search,
  Filter,
  Eye,
  BellRing,
  CreditCard,
  Calendar,
  Building,
  User,
  Clock,
  ArrowUpRight,
  TrendingUp,
  AlertTriangle,
  AlertCircle,
  ShieldAlert,
  CheckCircle2,
  FileText,
  DollarSign,
  Download,
  Smartphone,
  Landmark,
  Banknote,
  Receipt,
  Calculator,
} from 'lucide-react';
import { Invoice, InvoiceStatus } from '@/lib/types';
import { PaymentRecord, useInvoices } from '@/lib/store/invoice-context';
import { formatFCFA, formatDateFR, getDueDateDiffDays } from '@/lib/money/format';
import { StatusBadge } from '@/components/ui/Badge';
import { downloadCSV } from '@/lib/export/csv-export';

export type ReportSectionType =
  | 'revenue'
  | 'recovery'
  | 'delay'
  | 'aging_0_30'
  | 'aging_31_60'
  | 'aging_61_90'
  | 'aging_90_plus'
  | 'aging_60_plus';

interface SectionOperationsDetailProps {
  section: ReportSectionType | null;
  avgPaymentDelayDays?: number | null;
  onClose: () => void;
  onViewInvoice: (invoice: Invoice) => void;
  onRelanceInvoice: (invoice: Invoice) => void;
  onRecordPayment: (invoiceId?: string) => void;
}

export const SectionOperationsDetail: React.FC<SectionOperationsDetailProps> = ({
  section,
  avgPaymentDelayDays,
  onClose,
  onViewInvoice,
  onRelanceInvoice,
  onRecordPayment,
}) => {
  const { periodInvoices, periodPayments, invoices, payments, periodLabel, showToast } = useInvoices();
  const activeInvoices = periodInvoices || invoices;
  const activePayments = periodPayments || payments;
  const [searchQuery, setSearchQuery] = useState('');
  const [activeSubTab, setActiveSubTab] = useState<string>('all');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // Reset tab, search and selection when section changes
  React.useEffect(() => {
    setSearchQuery('');
    setActiveSubTab('all');
    setSelectedIds([]);
  }, [section]);

  // Section meta information
  const sectionMeta = useMemo(() => {
    switch (section) {
      case 'revenue':
        return {
          title: `Opérations du Chiffre d'Affaires (${periodLabel})`,
          subtitle:
            "Ensemble des factures émises et validées sur la période sélectionnée (hors brouillons et devis).",
          icon: TrendingUp,
          iconBg: 'bg-brand-50 dark:bg-brand-950/40 border-brand-200 dark:border-brand-800 text-brand-600 dark:text-brand-400',
          badgeText: 'Chiffre d’affaires',
          badgeBg: 'bg-brand-100 text-brand-700 dark:bg-brand-950 dark:text-brand-300',
        };
      case 'recovery':
        return {
          title: 'Détail du Recouvrement & Encaissements',
          subtitle:
            'Suivi des flux perçus (Mobile Money, Virements, Chèques, Espèces) et solde restant à collecter.',
          icon: CheckCircle2,
          iconBg: 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-600 dark:text-emerald-400',
          badgeText: 'Recouvrement',
          badgeBg: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300',
        };
      case 'delay':
        return {
          title: 'Analyse du Délai Moyen de Règlement',
          subtitle:
            "Factures réglées et délai réel constaté entre la date d'émission et la date d'encaissement effectif.",
          icon: Clock,
          iconBg: 'bg-purple-50 dark:bg-purple-950/40 border-purple-200 dark:border-purple-800 text-purple-600 dark:text-purple-400',
          badgeText:
            avgPaymentDelayDays !== undefined && avgPaymentDelayDays !== null
              ? `Délai moyen : ${avgPaymentDelayDays} jour${avgPaymentDelayDays > 1 ? 's' : ''}`
              : 'Délai moyen : —',
          badgeBg: 'bg-purple-100 text-purple-700 dark:bg-purple-950 dark:text-purple-300',
        };
      case 'aging_0_30':
        return {
          title: 'Balance Âgée : 0 à 30 jours (Non échues & retard ≤ 30j)',
          subtitle:
            "Créances non encore échues ou dépassant l'échéance de moins de 30 jours.",
          icon: AlertCircle,
          iconBg: 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-600 dark:text-emerald-400',
          badgeText: '0 à 30 jours',
          badgeBg: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300',
        };
      case 'aging_31_60':
        return {
          title: 'Balance Âgée : 31 à 60 jours de retard',
          subtitle:
            "Factures échues depuis 31 à 60 jours avec solde en attente. Une relance commerciale amiable est recommandée.",
          icon: AlertTriangle,
          iconBg: 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-600 dark:text-amber-400',
          badgeText: 'Relance amiable',
          badgeBg: 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300',
        };
      case 'aging_61_90':
        return {
          title: 'Balance Âgée : 61 à 90 jours de retard',
          subtitle:
            'Factures échues depuis 61 à 90 jours. Relance ferme et suivi pré-contentieux recommandés.',
          icon: AlertTriangle,
          iconBg: 'bg-orange-50 dark:bg-orange-950/40 border-orange-200 dark:border-orange-800 text-orange-600 dark:text-orange-400',
          badgeText: 'Pré-contentieux',
          badgeBg: 'bg-orange-100 text-orange-700 dark:bg-orange-950 dark:text-orange-300',
        };
      case 'aging_90_plus':
      case 'aging_60_plus':
        return {
          title: section === 'aging_90_plus' ? 'Balance Âgée : + de 90 jours (Contentieux)' : 'Balance Âgée : + de 60 jours (Contentieux)',
          subtitle:
            section === 'aging_90_plus'
              ? 'Factures en souffrance critique échues depuis plus de 90 jours. Procédure de mise en demeure formelle.'
              : 'Factures en souffrance critique échues depuis plus de 60 jours. Procédure de mise en demeure formelle.',
          icon: ShieldAlert,
          iconBg: 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400',
          badgeText: 'Contentieux / Mise en demeure',
          badgeBg: 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300',
        };
      default:
        return null;
    }
  }, [section, periodLabel, avgPaymentDelayDays]);

  // Retard calculé strictement depuis dueDate (0 si non échue)
  const getOverdueDaysFromDueDate = (dueDate?: string) => {
    if (!dueDate) return 0;
    const diff = getDueDateDiffDays(dueDate);
    return diff < 0 ? Math.abs(diff) : 0;
  };

  // Payment delay calculation for paid invoices
  const getPaymentDelay = (invoice: Invoice): { days: number | null; paymentDate: string; label: string; badgeColor: string } => {
    const matchingPayments = (payments || []).filter(
      (p) => p.invoiceId === invoice.id || p.invoiceNumber === invoice.number
    );
    const latestPayDate = matchingPayments
      .map((p) => (p.date || '').trim().slice(0, 10))
      .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
      .sort()
      .pop();

    if (!latestPayDate || !invoice.issueDate) {
      return {
        days: null,
        paymentDate: '',
        label: 'Date de règlement non renseignée',
        badgeColor: 'bg-slate-50 text-slate-600 border-slate-200 dark:bg-slate-800/40 dark:text-slate-300',
      };
    }

    const issueTime = new Date(`${invoice.issueDate.slice(0, 10)}T00:00:00`).getTime();
    const payTime = new Date(`${latestPayDate}T00:00:00`).getTime();
    const days = Math.max(0, Math.round((payTime - issueTime) / (1000 * 60 * 60 * 24)));

    if (days <= 7) {
      return { days, paymentDate: latestPayDate, label: '⚡ Règlement rapide (≤ 7j)', badgeColor: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300' };
    }
    if (days <= 30) {
      return { days, paymentDate: latestPayDate, label: '✓ Règlement standard (8-30j)', badgeColor: 'bg-blue-50 text-brand-700 border-brand-200 dark:bg-brand-950/40 dark:text-brand-300' };
    }
    return { days, paymentDate: latestPayDate, label: '⏳ Règlement différé (> 30j)', badgeColor: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300' };
  };

  // Filtered invoices for the selected section (uniquement les factures réelles de la période, hors devis)
  const isRealInvoice = (i: Invoice) => (!i.documentKind || i.documentKind === 'invoice') && !i.number.startsWith('DEV-');

  const sectionInvoices = useMemo(() => {
    if (!section) return [];
    const realInvoices = activeInvoices.filter(isRealInvoice);

    switch (section) {
      case 'revenue':
        return realInvoices.filter((i) => i.status !== 'draft');

      case 'delay':
        return realInvoices.filter((i) => i.status !== 'draft' && i.amountPaid > 0);

      case 'aging_0_30':
        return realInvoices.filter((i) => {
          if (i.status === 'draft') return false;
          if (i.total - (i.amountPaid || 0) <= 0) return false;
          return getOverdueDaysFromDueDate(i.dueDate) <= 30;
        });

      case 'aging_31_60':
        return realInvoices.filter((i) => {
          if (i.status === 'draft') return false;
          if (i.total - (i.amountPaid || 0) <= 0) return false;
          const d = getOverdueDaysFromDueDate(i.dueDate);
          return d > 30 && d <= 60;
        });

      case 'aging_61_90':
        return realInvoices.filter((i) => {
          if (i.status === 'draft') return false;
          if (i.total - (i.amountPaid || 0) <= 0) return false;
          const d = getOverdueDaysFromDueDate(i.dueDate);
          return d > 60 && d <= 90;
        });

      case 'aging_90_plus':
        return realInvoices.filter((i) => {
          if (i.status === 'draft') return false;
          if (i.total - (i.amountPaid || 0) <= 0) return false;
          return getOverdueDaysFromDueDate(i.dueDate) > 90;
        });

      case 'aging_60_plus':
        return realInvoices.filter((i) => {
          if (i.status === 'draft') return false;
          if (i.total - (i.amountPaid || 0) <= 0) return false;
          return getOverdueDaysFromDueDate(i.dueDate) > 60;
        });

      default:
        return [];
    }
  }, [section, activeInvoices]);

  // Specific for recovery section: either payments or invoices with remaining balance on active period
  const recoveryPayments = useMemo(() => {
    return activePayments;
  }, [activePayments]);

  const recoveryPendingInvoices = useMemo(() => {
    return activeInvoices
      .filter(isRealInvoice)
      .filter((i) => i.status !== 'draft' && i.total - (i.amountPaid || 0) > 0);
  }, [activeInvoices]);

  // Search filtered items
  const displayedInvoices = useMemo(() => {
    if (!searchQuery.trim()) {
      if (activeSubTab === 'all') return sectionInvoices;
      return sectionInvoices.filter((i) => i.status === activeSubTab);
    }
    const q = searchQuery.toLowerCase();
    return sectionInvoices.filter((i) => {
      const matchText = `${i.number} ${i.client.name} ${i.client.company} ${i.client.city} ${i.total}`.toLowerCase();
      const matchSearch = matchText.includes(q);
      const matchTab = activeSubTab === 'all' || i.status === activeSubTab;
      return matchSearch && matchTab;
    });
  }, [sectionInvoices, searchQuery, activeSubTab]);

  const displayedPayments = useMemo(() => {
    if (!searchQuery.trim()) {
      if (activeSubTab === 'all') return recoveryPayments;
      return recoveryPayments.filter((p) => p.method === activeSubTab);
    }
    const q = searchQuery.toLowerCase();
    return recoveryPayments.filter((p) => {
      const matchText = `${p.invoiceNumber} ${p.clientName} ${p.reference} ${p.method} ${p.amount}`.toLowerCase();
      const matchSearch = matchText.includes(q);
      const matchTab = activeSubTab === 'all' || p.method === activeSubTab;
      return matchSearch && matchTab;
    });
  }, [recoveryPayments, searchQuery, activeSubTab]);

  const handleSelectAll = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.checked) {
      setSelectedIds(displayedInvoices.map((i) => i.id));
    } else {
      setSelectedIds([]);
    }
  };

  const handleToggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const selectedInvoices = useMemo(() => {
    if (selectedIds.length === 0) return [];
    const idSet = new Set(selectedIds);
    return invoices.filter((i) => idSet.has(i.id));
  }, [selectedIds, invoices]);

  const selectedStats = useMemo(() => {
    const count = selectedInvoices.length;
    if (count === 0) return { count: 0, totalTTC: 0, amountPaid: 0, remaining: 0 };
    const totalTTC = selectedInvoices.reduce((sum, i) => sum + (i.total || 0), 0);
    const amountPaid = selectedInvoices.reduce((sum, i) => sum + (i.amountPaid || 0), 0);
    const remaining = Math.max(0, totalTTC - amountPaid);
    return { count, totalTTC, amountPaid, remaining };
  }, [selectedInvoices]);

  const handleExportSelectedCSV = () => {
    if (selectedInvoices.length === 0) return;
    const rows: (string | number)[][] = [
      [
        'Numero',
        'Client',
        'Societe',
        'Date_Emission',
        'Date_Echeance',
        'Total_TTC_FCFA',
        'Montant_Paye_FCFA',
        'Solde_Restant_FCFA',
        'Statut',
      ],
      ...selectedInvoices.map((i) => {
        const remaining = Math.max(0, i.total - (i.amountPaid || 0));
        const statusLabel =
          i.status === 'paid'
            ? 'Soldée'
            : i.status === 'sent'
            ? 'Envoyée'
            : i.status === 'overdue'
            ? 'En retard'
            : 'Brouillon';
        return [
          i.number,
          i.client?.name || '',
          i.client?.company || '',
          i.issueDate,
          i.dueDate,
          i.total,
          i.amountPaid || 0,
          remaining,
          statusLabel,
        ];
      }),
      [
        'TOTAL_SELECTION',
        `Somme de ${selectedStats.count} documents sélectionnés`,
        '',
        '',
        '',
        selectedStats.totalTTC,
        selectedStats.amountPaid,
        selectedStats.remaining,
        '',
      ],
    ];

    downloadCSV(`selection_${selectedStats.count}_factures_rapports_${Date.now()}.csv`, rows);
    showToast({
      title: 'Sélection exportée en CSV',
      message: `Bordereau avec la somme de ${formatFCFA(selectedStats.totalTTC)} exporté avec succès.`,
      kind: 'info',
      duration: 3500,
    });
  };

  if (!section || !sectionMeta) return null;

  const IconComponent = sectionMeta.icon;

  // Summary figures
  const totalAmount = sectionInvoices.reduce((acc, i) => acc + i.total, 0);
  const totalPaid = sectionInvoices.reduce((acc, i) => acc + i.amountPaid, 0);
  const totalRemaining = sectionInvoices.reduce(
    (acc, i) => acc + Math.max(0, i.total - i.amountPaid),
    0
  );

  return (
    <div
      id="operations-detail-panel"
      className="bg-white dark:bg-[#111622] rounded-3xl border border-slate-200/90 dark:border-slate-800 p-6 sm:p-8 shadow-card space-y-6 animate-in fade-in slide-in-from-top-4 duration-300"
    >
      {/* Top Banner & Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800/80">
        <div className="flex items-start gap-4">
          <div
            className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 border ${sectionMeta.iconBg}`}
          >
            <IconComponent className="w-6 h-6" />
          </div>

          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white">
                {sectionMeta.title}
              </h2>
              <span
                className={`text-xs font-semibold px-2.5 py-0.5 rounded-full ${sectionMeta.badgeBg}`}
              >
                {sectionMeta.badgeText}
              </span>
            </div>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1 max-w-3xl">
              {sectionMeta.subtitle}
            </p>
          </div>
        </div>

        {/* Close Button */}
        <div className="flex items-center gap-2 self-end md:self-auto">
          <button
            type="button"
            onClick={onClose}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/60 transition-all cursor-pointer"
          >
            <X className="w-4 h-4" />
            <span>Fermer le détail</span>
          </button>
        </div>
      </div>

      {/* KPI Highlight Strip for this Section */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/60 dark:border-slate-800">
          <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider block">
            {section === 'recovery' ? 'Total Encaissé' : 'Montant Total'}
          </span>
          <div className="text-base sm:text-lg font-bold text-slate-900 dark:text-white mt-0.5">
            {section === 'recovery'
              ? formatFCFA(payments.reduce((acc, p) => acc + p.amount, 0))
              : formatFCFA(totalAmount)}
          </div>
        </div>

        <div className="p-3.5 rounded-2xl bg-emerald-50/60 dark:bg-emerald-950/20 border border-emerald-200/60 dark:border-emerald-900/40">
          <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 uppercase tracking-wider block">
            Déjà Perçu
          </span>
          <div className="text-base sm:text-lg font-bold text-emerald-700 dark:text-emerald-300 mt-0.5">
            {section === 'recovery'
              ? `${Math.round(
                  (payments.reduce((acc, p) => acc + p.amount, 0) /
                    Math.max(1, invoices.reduce((acc, i) => acc + (i.status !== 'draft' ? i.total : 0), 0))) *
                    100
                )}% du CA`
              : formatFCFA(totalPaid)}
          </div>
        </div>

        <div className="p-3.5 rounded-2xl bg-amber-50/60 dark:bg-amber-950/20 border border-amber-200/60 dark:border-amber-900/40">
          <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-300 uppercase tracking-wider block">
            Reste à Recouvrer
          </span>
          <div className="text-base sm:text-lg font-bold text-amber-700 dark:text-amber-300 mt-0.5">
            {section === 'recovery'
              ? formatFCFA(
                  recoveryPendingInvoices.reduce((acc, i) => acc + (i.total - i.amountPaid), 0)
                )
              : formatFCFA(totalRemaining)}
          </div>
        </div>

        <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/60 dark:border-slate-800">
          <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider block">
            {section === 'recovery' ? 'Transactions' : 'Factures'}
          </span>
          <div className="text-base sm:text-lg font-bold text-slate-900 dark:text-white mt-0.5">
            {section === 'recovery' ? `${payments.length} reçus` : `${sectionInvoices.length} pièces`}
          </div>
        </div>
      </div>

      {/* Search and Filters Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Rechercher par numéro, client, référence..."
            className="w-full pl-10 pr-4 py-2 rounded-xl text-xs sm:text-sm bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 transition-all"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Filter Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0 scrollbar-none">
          {section === 'recovery' ? (
            <>
              {[
                { id: 'all', label: 'Toutes les transactions' },
                { id: 'mobile_money', label: 'Mobile Money' },
                { id: 'bank_transfer', label: 'Virements' },
                { id: 'cash', label: 'Espèces' },
                { id: 'check', label: 'Chèques' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveSubTab(tab.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                    activeSubTab === tab.id
                      ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 shadow-2xs'
                      : 'bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </>
          ) : (
            <>
              {[
                { id: 'all', label: 'Toutes' },
                { id: 'paid', label: 'Payées' },
                { id: 'sent', label: 'En attente' },
                { id: 'overdue', label: 'En retard' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveSubTab(tab.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                    activeSubTab === tab.id
                      ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 shadow-2xs'
                      : 'bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </>
          )}
        </div>
      </div>

      {/* Calculateur de sélection automatique pour les opérations */}
      {selectedStats.count >= 2 && (
        <div className="p-4 rounded-2xl bg-gradient-to-r from-brand-50 via-indigo-50 to-purple-50 dark:from-brand-950/40 dark:via-indigo-950/40 dark:to-purple-950/40 border border-brand-200/90 dark:border-brand-800/80 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-3.5 animate-fadeIn">
          <div className="flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-brand-600 text-white flex items-center justify-center shadow-md shadow-brand-600/25 shrink-0">
              <Calculator className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-bold uppercase tracking-wider text-brand-700 dark:text-brand-300">
                  Somme automatique de votre sélection
                </span>
                <span className="text-[11px] font-extrabold px-2.5 py-0.5 rounded-full bg-brand-600 text-white">
                  {selectedStats.count} factures sélectionnées
                </span>
              </div>
              <div className="flex items-baseline gap-2 mt-1 flex-wrap">
                <span className="text-xs text-slate-500 dark:text-slate-400 font-semibold">Total TTC :</span>
                <span className="text-xl font-black text-slate-900 dark:text-white tracking-tight">
                  {formatFCFA(selectedStats.totalTTC)}
                </span>
                {selectedStats.amountPaid > 0 && (
                  <span className="text-xs font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-100/90 dark:bg-emerald-950/60 px-2.5 py-0.5 rounded-lg border border-emerald-200 dark:border-emerald-800">
                    Encaissé : {formatFCFA(selectedStats.amountPaid)}
                  </span>
                )}
                {selectedStats.remaining > 0 && selectedStats.amountPaid > 0 && (
                  <span className="text-xs font-bold text-amber-700 dark:text-amber-300 bg-amber-100/90 dark:bg-amber-950/60 px-2.5 py-0.5 rounded-lg border border-amber-200 dark:border-amber-800">
                    Reste : {formatFCFA(selectedStats.remaining)}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 self-end md:self-auto flex-wrap">
            <button
              type="button"
              onClick={handleExportSelectedCSV}
              className="px-3.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold flex items-center gap-1.5 shadow-2xs transition-all active:scale-95 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-brand-600 dark:text-brand-400" />
              <span>Exporter CSV ({selectedStats.count})</span>
            </button>
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="px-3 py-1.5 rounded-xl bg-slate-200/90 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold flex items-center gap-1 transition-all active:scale-95 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Vider</span>
            </button>
          </div>
        </div>
      )}

      {/* Table Section */}
      <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden shadow-2xs">
        <div className="overflow-x-auto">
          {section === 'recovery' ? (
            /* Table for Payment Records */
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                  <th className="py-3 px-4">Date & Réf</th>
                  <th className="py-3 px-4">Facture Liée</th>
                  <th className="py-3 px-4">Client</th>
                  <th className="py-3 px-4">Canal de Règlement</th>
                  <th className="py-3 px-4 text-right">Montant Encaissé</th>
                  <th className="py-3 px-4 text-center">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 text-xs">
                {displayedPayments.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-slate-400">
                      Aucun encaissement ne correspond à votre filtre.
                    </td>
                  </tr>
                ) : (
                  displayedPayments.map((p) => {
                    const linkedInvoice = invoices.find(
                      (i) => i.id === p.invoiceId || i.number === p.invoiceNumber
                    );
                    return (
                      <tr
                        key={p.id}
                        className="hover:bg-slate-50/80 dark:hover:bg-slate-800/30 transition-colors"
                      >
                        <td className="py-3.5 px-4 font-medium text-slate-900 dark:text-white">
                          <div className="font-semibold">{formatDateFR(p.date)}</div>
                          <div className="text-[11px] text-slate-400 font-mono mt-0.5">
                            {p.reference}
                          </div>
                        </td>

                        <td className="py-3.5 px-4 font-mono font-semibold text-brand-600 dark:text-brand-400">
                          {p.invoiceNumber}
                        </td>

                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-slate-800 dark:text-slate-200">
                            {p.clientName}
                          </div>
                        </td>

                        <td className="py-3.5 px-4">
                          {p.method === 'mobile_money' && (
                            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-900">
                              <Smartphone className="w-3 h-3 text-amber-500" />
                              Mobile Money
                            </span>
                          )}
                          {p.method === 'bank_transfer' && (
                            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-blue-50 dark:bg-blue-950/40 text-brand-700 dark:text-brand-300 border border-brand-200 dark:border-brand-900">
                              <Landmark className="w-3 h-3 text-brand-500" />
                              Virement bancaire
                            </span>
                          )}
                          {p.method === 'cash' && (
                            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900">
                              <Banknote className="w-3 h-3 text-emerald-500" />
                              Espèces
                            </span>
                          )}
                          {p.method === 'check' && (
                            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-900">
                              <Receipt className="w-3 h-3 text-purple-500" />
                              Chèque
                            </span>
                          )}
                        </td>

                        <td className="py-3.5 px-4 text-right font-bold text-emerald-600 dark:text-emerald-400">
                          {formatFCFA(p.amount)}
                        </td>

                        <td className="py-3.5 px-4 text-center">
                          {linkedInvoice && (
                            <button
                              type="button"
                              onClick={() => onViewInvoice(linkedInvoice)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-medium text-slate-600 dark:text-slate-300 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 transition-all cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5 text-slate-500" />
                              <span>Voir</span>
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          ) : (
            /* Table for Invoices */
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                  <th className="py-3 pl-4 pr-1 w-8">
                    <input
                      type="checkbox"
                      checked={displayedInvoices.length > 0 && selectedIds.length === displayedInvoices.length}
                      onChange={handleSelectAll}
                      className="rounded border-slate-300 text-brand-600 focus:ring-brand-500 h-4 w-4"
                    />
                  </th>
                  <th className="py-3 px-3">N° Pièce</th>
                  <th className="py-3 px-4">Client & Société</th>
                  <th className="py-3 px-4">Dates</th>
                  {section === 'delay' ? (
                    <th className="py-3 px-4">Délai Constaté</th>
                  ) : (
                    <th className="py-3 px-4">Ancienneté / Échéance</th>
                  )}
                  <th className="py-3 px-4 text-right">Montant TTC</th>
                  <th className="py-3 px-4 text-right">Reste Dû</th>
                  <th className="py-3 px-4">Statut</th>
                  <th className="py-3 px-4 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 text-xs">
                {displayedInvoices.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-12 text-center text-slate-400">
                      Aucune opération ne correspond à votre recherche.
                    </td>
                  </tr>
                ) : (
                  displayedInvoices.map((inv) => {
                    const remaining = Math.max(0, inv.total - inv.amountPaid);
                    const overdueDays = getOverdueDaysFromDueDate(inv.dueDate);
                    const delayInfo = section === 'delay' ? getPaymentDelay(inv) : null;
                    const isSelected = selectedIds.includes(inv.id);

                    return (
                      <tr
                        key={inv.id}
                        className={`hover:bg-slate-50/80 dark:hover:bg-slate-800/30 transition-colors ${
                          isSelected ? 'bg-brand-50/40 dark:bg-brand-950/20' : ''
                        }`}
                      >
                        <td className="py-3.5 pl-4 pr-1">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => handleToggleSelect(inv.id)}
                            className="rounded border-slate-300 text-brand-600 focus:ring-brand-500 h-4 w-4"
                          />
                        </td>
                        <td className="py-3.5 px-3 font-mono font-bold text-slate-900 dark:text-white">
                          <button
                            type="button"
                            onClick={() => onViewInvoice(inv)}
                            className="hover:text-brand-600 transition-colors cursor-pointer text-left"
                          >
                            {inv.number}
                          </button>
                        </td>

                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {inv.client.name}
                          </div>
                          <div className="text-[11px] text-slate-400 flex items-center gap-1 mt-0.5">
                            <Building className="w-3 h-3" />
                            <span>{inv.client.company}</span>
                          </div>
                        </td>

                        <td className="py-3.5 px-4 text-slate-600 dark:text-slate-400 whitespace-nowrap">
                          <div>Émise : {formatDateFR(inv.issueDate)}</div>
                          <div className="text-[11px] text-slate-400">
                            Échéance : {formatDateFR(inv.dueDate)}
                          </div>
                        </td>

                        <td className="py-3.5 px-4 whitespace-nowrap">
                          {section === 'delay' && delayInfo ? (
                            <span
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border ${delayInfo.badgeColor}`}
                            >
                              {delayInfo.days === null
                                ? '—'
                                : `${delayInfo.days} ${delayInfo.days > 1 ? 'jours' : 'jour'}`}
                            </span>
                          ) : (
                            <div className="text-slate-600 dark:text-slate-400">
                              <span className="font-medium text-slate-900 dark:text-white">
                                {overdueDays > 0
                                  ? `+${overdueDays} ${overdueDays > 1 ? 'jours' : 'jour'}`
                                  : 'À échoir'}
                              </span>
                              <span className="text-[11px] text-slate-400 block">
                                {overdueDays > 0 ? 'après échéance' : 'non échue'}
                              </span>
                            </div>
                          )}
                        </td>

                        <td className="py-3.5 px-4 text-right font-bold text-slate-900 dark:text-white whitespace-nowrap">
                          {formatFCFA(inv.total)}
                        </td>

                        <td className="py-3.5 px-4 text-right font-bold whitespace-nowrap">
                          {remaining > 0 ? (
                            <span className="text-rose-600 dark:text-rose-400">
                              {formatFCFA(remaining)}
                            </span>
                          ) : (
                            <span className="text-emerald-600 dark:text-emerald-400 text-[11px]">
                              Soldée ✓
                            </span>
                          )}
                        </td>

                        <td className="py-3.5 px-4">
                          <StatusBadge status={inv.status} />
                        </td>

                        <td className="py-3.5 px-4 text-center">
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => onViewInvoice(inv)}
                              title="Voir la facture"
                              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 transition-all cursor-pointer"
                            >
                              <Eye className="w-4 h-4" />
                            </button>

                            {remaining > 0 && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => onRelanceInvoice(inv)}
                                  title="Envoyer une relance"
                                  className="p-1.5 rounded-lg text-amber-600 hover:text-amber-700 hover:bg-amber-50 dark:hover:bg-amber-950/40 transition-all cursor-pointer"
                                >
                                  <BellRing className="w-4 h-4" />
                                </button>

                                <button
                                  type="button"
                                  onClick={() => onRecordPayment(inv.id)}
                                  title="Enregistrer un encaissement"
                                  className="p-1.5 rounded-lg text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition-all cursor-pointer"
                                >
                                  <CreditCard className="w-4 h-4" />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          )}
        </div>

        {/* Footer Summary Bar */}
        <div className="px-4 py-3 bg-slate-50/80 dark:bg-slate-800/40 border-t border-slate-200/80 dark:border-slate-800 flex flex-col sm:flex-row items-center justify-between text-xs text-slate-500 dark:text-slate-400 gap-2">
          <span>
            Affichage de{' '}
            <strong className="text-slate-800 dark:text-slate-200">
              {section === 'recovery' ? displayedPayments.length : displayedInvoices.length}
            </strong>{' '}
            opérations sur{' '}
            {section === 'recovery' ? recoveryPayments.length : sectionInvoices.length} au total
          </span>

          <div className="flex items-center gap-2">
            <span className="text-[11px] text-slate-400">
              Cliquez sur une facture pour afficher son aperçu certifié UEMOA
            </span>
          </div>
        </div>
      </div>

      {/* Barre Flottante Fixe pour le Calculateur de sélection dans les rapports (dès 2 factures sélectionnées) */}
      {selectedStats.count >= 2 && (
        <div className="fixed bottom-4 sm:bottom-6 left-1/2 -translate-x-1/2 z-50 w-[calc(100%-2rem)] sm:w-auto max-w-2xl bg-slate-950/95 dark:bg-[#0c1017]/95 backdrop-blur-md text-white border border-slate-700/80 shadow-2xl rounded-2xl px-4 py-3 sm:px-5 sm:py-3.5 flex items-center justify-between gap-3 sm:gap-6 ring-1 ring-white/10 animate-slideUp">
          <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-brand-600 text-white flex items-center justify-center shrink-0 shadow-md shadow-brand-600/30">
              <Calculator className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div className="min-w-0 truncate">
              <div className="flex items-center gap-1.5 text-[11px] text-slate-300 font-semibold truncate">
                <span>{selectedStats.count} sélectionnée{selectedStats.count > 1 ? 's' : ''}</span>
                {selectedStats.remaining > 0 && selectedStats.amountPaid > 0 && (
                  <span className="hidden sm:inline text-amber-400">• Reste dû : {formatFCFA(selectedStats.remaining)}</span>
                )}
              </div>
              <div className="text-base sm:text-lg font-black text-white tracking-tight truncate">
                Total : <span className="text-brand-300">{formatFCFA(selectedStats.totalTTC)}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleExportSelectedCSV}
              className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold transition-all active:scale-95 border border-white/15 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Exporter CSV</span>
            </button>

            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold transition-all active:scale-95 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Désélectionner</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
