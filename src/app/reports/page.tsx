'use client';

import React, { useState, useMemo } from 'react';
import { Sidebar } from '@/components/layout/Sidebar';
import { Header } from '@/components/layout/Header';
import { useInvoices } from '@/lib/store/invoice-context';
import { formatFCFA, getDueDateDiffDays } from '@/lib/money/format';
import {
  AlertCircle,
  FileSpreadsheet,
  ArrowUpRight,
  ArrowDownRight,
  Minus,
  ChevronRight,
  Check,
  Calendar,
} from 'lucide-react';
import { Invoice } from '@/lib/types';
import { PrintReportModal } from '@/components/reports/PrintReportModal';
import {
  SectionOperationsDetail,
  ReportSectionType,
} from '@/components/reports/SectionOperationsDetail';
import { InvoicePreviewModal } from '@/components/dashboard/InvoicePreviewModal';
import { RelanceModal } from '@/components/invoices/RelanceModal';
import { NewPaymentModal } from '@/components/payments/NewPaymentModal';
import { ReportsSkeleton } from '@/components/ui/Skeleton';
import { PeriodPickerDropdown } from '@/components/common/PeriodPickerDropdown';

export default function ReportsPage() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);
  const [selectedSection, setSelectedSection] = useState<ReportSectionType | null>('revenue');

  // Modals state
  const [previewInvoice, setPreviewInvoice] = useState<Invoice | null>(null);
  const [relanceInvoice, setRelanceInvoice] = useState<Invoice | null>(null);
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [paymentInvoiceId, setPaymentInvoiceId] = useState<string | undefined>(undefined);

  const {
    invoices,
    periodInvoices,
    periodLabel,
    payments,
    isDataLoading,
  } = useInvoices();

  const currentYear = new Date().getFullYear();

  // Helper : les devis (estimatifs) ne constituent pas du CA et sont exclus des états financiers
  const isRealInvoice = (i: Invoice) =>
    (!i.documentKind || i.documentKind === 'invoice') && !i.number.startsWith('DEV-');

  // Respect strict de selectedPeriod (via periodInvoices)
  const realPeriodInvoices = useMemo(() => {
    return (periodInvoices || []).filter(isRealInvoice);
  }, [periodInvoices]);

  // Chiffre d'affaires sur la période sélectionnée (factures validées, hors brouillons et devis)
  const totalInvoiced = useMemo(() => {
    return realPeriodInvoices
      .filter((i) => i.status !== 'draft')
      .reduce((acc, i) => acc + (i.total || 0), 0);
  }, [realPeriodInvoices]);

  // Total encaissé réel sur la période sélectionnée
  const totalPaid = useMemo(() => {
    return realPeriodInvoices
      .filter((i) => i.status !== 'draft')
      .reduce((acc, i) => acc + (i.amountPaid || 0), 0);
  }, [realPeriodInvoices]);

  const recoveryRate = useMemo(() => {
    return totalInvoiced > 0 ? Math.round((totalPaid / totalInvoiced) * 100) : 0;
  }, [totalInvoiced, totalPaid]);

  // Vraie croissance annuelle (année en cours vs année précédente, ou null si N-1 = 0)
  const annualGrowthPct = useMemo<number | null>(() => {
    const validReal = (invoices || []).filter((i) => isRealInvoice(i) && i.status !== 'draft');
    const curTotal = validReal
      .filter((i) => (i.issueDate || '').startsWith(String(currentYear)))
      .reduce((acc, i) => acc + (i.total || 0), 0);
    const prevTotal = validReal
      .filter((i) => (i.issueDate || '').startsWith(String(currentYear - 1)))
      .reduce((acc, i) => acc + (i.total || 0), 0);

    if (prevTotal <= 0) return null;
    return Math.round(((curTotal - prevTotal) / prevTotal) * 1000) / 10;
  }, [invoices, currentYear]);

  // Vrai délai moyen de règlement : écart en jours entre issueDate et payment.date sur les factures réglées
  const avgPaymentDelayDays = useMemo<number | null>(() => {
    const delays: number[] = [];
    for (const inv of realPeriodInvoices) {
      if (inv.status === 'draft' || (inv.amountPaid || 0) <= 0) continue;
      const matching = (payments || []).filter(
        (p) => p.invoiceId === inv.id || p.invoiceNumber === inv.number
      );
      if (matching.length === 0) continue;

      const latestPayDate = matching
        .map((p) => (p.date || '').trim().slice(0, 10))
        .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
        .sort()
        .pop();
      const issueStr = (inv.issueDate || '').trim().slice(0, 10);
      if (!latestPayDate || !/^\d{4}-\d{2}-\d{2}$/.test(issueStr)) continue;

      const issueMs = new Date(`${issueStr}T00:00:00`).getTime();
      const payMs = new Date(`${latestPayDate}T00:00:00`).getTime();
      if (!Number.isFinite(issueMs) || !Number.isFinite(payMs)) continue;

      const diffDays = Math.max(0, Math.round((payMs - issueMs) / (1000 * 60 * 60 * 24)));
      delays.push(diffDays);
    }

    if (delays.length === 0) return null;
    return Math.round(delays.reduce((sum, d) => sum + d, 0) / delays.length);
  }, [realPeriodInvoices, payments]);

  // Balance âgée des créances calculée strictement depuis dueDate (0-30j, 31-60j, 61-90j, >90j)
  const agingData = useMemo(() => {
    const unpaidInvoices = realPeriodInvoices.filter(
      (i) => i.status !== 'draft' && i.total - (i.amountPaid || 0) > 0
    );

    const getOverdueDays = (inv: Invoice): number => {
      if (!inv.dueDate) return 0;
      const diff = getDueDateDiffDays(inv.dueDate);
      // diff >= 0 signifie non encore échue ou échue aujourd'hui -> tranche 0-30j
      return diff < 0 ? Math.abs(diff) : 0;
    };

    const c0_30 = unpaidInvoices.filter((i) => getOverdueDays(i) <= 30);
    const c31_60 = unpaidInvoices.filter((i) => {
      const d = getOverdueDays(i);
      return d > 30 && d <= 60;
    });
    const c61_90 = unpaidInvoices.filter((i) => {
      const d = getOverdueDays(i);
      return d > 60 && d <= 90;
    });
    const c90_plus = unpaidInvoices.filter((i) => getOverdueDays(i) > 90);

    const sumRemaining = (list: Invoice[]) =>
      list.reduce((acc, i) => acc + Math.max(0, i.total - (i.amountPaid || 0)), 0);

    return {
      c0_30,
      c31_60,
      c61_90,
      c90_plus,
      sum0_30: sumRemaining(c0_30),
      sum31_60: sumRemaining(c31_60),
      sum61_90: sumRemaining(c61_90),
      sum90_plus: sumRemaining(c90_plus),
    };
  }, [realPeriodInvoices]);

  const handleToggleSection = (sectionKey: ReportSectionType) => {
    if (selectedSection === sectionKey) {
      setSelectedSection(null);
    } else {
      setSelectedSection(sectionKey);
      setTimeout(() => {
        const el = document.getElementById('operations-detail-panel');
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
      }, 60);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8F9FA] dark:bg-[#070a0f] flex flex-col">
      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} activePath="/reports" />
      <div className="lg:pl-72 flex flex-col flex-1 min-w-0 w-full overflow-x-hidden">
        <Header onOpenSidebar={() => setSidebarOpen(true)} />

        <main className="flex-1 p-3.5 sm:p-6 lg:p-8 space-y-5 sm:space-y-6 max-w-7xl w-full mx-auto min-w-0">
          {/* Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-xl sm:text-2xl md:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight">
                  Rapports financiers &amp; KPI
                </h1>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-brand-50 dark:bg-brand-950/50 text-brand-700 dark:text-brand-300 border border-brand-200/80 dark:border-brand-800/70 text-xs font-bold">
                  <Calendar className="w-3 h-3" />
                  <span>{periodLabel}</span>
                </span>
              </div>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
                Analysez votre chiffre d&apos;affaires, le délai réel de recouvrement et la balance âgée depuis la date d&apos;échéance.
              </p>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <div className="sm:hidden">
                <PeriodPickerDropdown align="left" />
              </div>
              <button
                type="button"
                onClick={() => setIsPrintModalOpen(true)}
                className="flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111622] text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-all shadow-2xs cursor-pointer active:scale-98"
              >
                <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                <span>Imprimer le Bilan</span>
              </button>
            </div>
          </div>

          {/* Reports Content or Skeleton */}
          {isDataLoading ? (
            <ReportsSkeleton />
          ) : (
            <>
              {/* Interactive Top 3 Metric Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
                {/* Card 1: Chiffre d'affaires sur la période */}
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => handleToggleSection('revenue')}
                  onKeyDown={(e) => e.key === 'Enter' && handleToggleSection('revenue')}
                  className={`group bg-white dark:bg-[#111622] rounded-3xl border p-6 shadow-card transition-all duration-200 cursor-pointer relative overflow-hidden active:scale-98 text-left ${
                    selectedSection === 'revenue'
                      ? 'ring-2 ring-brand-500 border-brand-500 bg-brand-50/15 dark:bg-brand-950/20 shadow-md'
                      : 'border-slate-200/80 dark:border-slate-800 hover:border-brand-500/50 hover:shadow-lg hover:-translate-y-0.5'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider block truncate">
                      Chiffre d’Affaires ({periodLabel})
                    </span>
                    <span
                      className={`text-[11px] font-semibold px-2 py-0.5 rounded-full flex items-center gap-1 transition-all shrink-0 ${
                        selectedSection === 'revenue'
                          ? 'bg-brand-600 text-white shadow-2xs'
                          : 'text-slate-400 group-hover:text-brand-600 dark:group-hover:text-brand-400 group-hover:bg-brand-50 dark:group-hover:bg-brand-950/40'
                      }`}
                    >
                      {selectedSection === 'revenue' ? (
                        <>
                          <Check className="w-3 h-3" />
                          <span>Actif</span>
                        </>
                      ) : (
                        <>
                          <span>Voir</span>
                          <ChevronRight className="w-3 h-3 transition-transform group-hover:translate-x-0.5" />
                        </>
                      )}
                    </span>
                  </div>

                  <div className="text-3xl font-extrabold text-slate-900 dark:text-white">
                    {formatFCFA(totalInvoiced)}
                  </div>

                  <div className="flex items-center gap-1.5 text-xs font-semibold mt-2">
                    {annualGrowthPct === null ? (
                      <span className="text-slate-400 flex items-center gap-1">
                        <Minus className="w-3.5 h-3.5" />
                        <span>Croissance annuelle : — (aucune donnée {currentYear - 1})</span>
                      </span>
                    ) : annualGrowthPct > 0 ? (
                      <span className="text-emerald-600 flex items-center gap-1">
                        <ArrowUpRight className="w-4 h-4" />
                        <span>+{annualGrowthPct}% vs {currentYear - 1}</span>
                      </span>
                    ) : annualGrowthPct < 0 ? (
                      <span className="text-rose-600 flex items-center gap-1">
                        <ArrowDownRight className="w-4 h-4" />
                        <span>{annualGrowthPct}% vs {currentYear - 1}</span>
                      </span>
                    ) : (
                      <span className="text-slate-500 flex items-center gap-1">
                        <Minus className="w-3.5 h-3.5" />
                        <span>0% vs {currentYear - 1}</span>
                      </span>
                    )}
                  </div>
                </div>

                {/* Card 2: Taux de Recouvrement */}
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => handleToggleSection('recovery')}
                  onKeyDown={(e) => e.key === 'Enter' && handleToggleSection('recovery')}
                  className={`group bg-white dark:bg-[#111622] rounded-3xl border p-6 shadow-card transition-all duration-200 cursor-pointer relative overflow-hidden active:scale-98 text-left ${
                    selectedSection === 'recovery'
                      ? 'ring-2 ring-emerald-500 border-emerald-500 bg-emerald-50/15 dark:bg-emerald-950/20 shadow-md'
                      : 'border-slate-200/80 dark:border-slate-800 hover:border-emerald-500/50 hover:shadow-lg hover:-translate-y-0.5'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider block">
                      Taux de Recouvrement
                    </span>
                    <span
                      className={`text-[11px] font-semibold px-2 py-0.5 rounded-full flex items-center gap-1 transition-all shrink-0 ${
                        selectedSection === 'recovery'
                          ? 'bg-emerald-600 text-white shadow-2xs'
                          : 'text-slate-400 group-hover:text-emerald-600 dark:group-hover:text-emerald-400 group-hover:bg-emerald-50 dark:group-hover:bg-emerald-950/40'
                      }`}
                    >
                      {selectedSection === 'recovery' ? (
                        <>
                          <Check className="w-3 h-3" />
                          <span>Actif</span>
                        </>
                      ) : (
                        <>
                          <span>Voir</span>
                          <ChevronRight className="w-3 h-3 transition-transform group-hover:translate-x-0.5" />
                        </>
                      )}
                    </span>
                  </div>

                  <div className="text-3xl font-extrabold text-slate-900 dark:text-white">
                    {recoveryRate}%
                  </div>

                  <div className="w-full bg-slate-100 dark:bg-slate-800 h-2 rounded-full mt-3 overflow-hidden">
                    <div
                      style={{ width: `${recoveryRate}%` }}
                      className="bg-emerald-500 h-full rounded-full transition-all duration-500"
                    />
                  </div>
                </div>

                {/* Card 3: Délai Moyen de Règlement (réel) */}
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => handleToggleSection('delay')}
                  onKeyDown={(e) => e.key === 'Enter' && handleToggleSection('delay')}
                  className={`group bg-white dark:bg-[#111622] rounded-3xl border p-6 shadow-card transition-all duration-200 cursor-pointer relative overflow-hidden active:scale-98 text-left ${
                    selectedSection === 'delay'
                      ? 'ring-2 ring-purple-500 border-purple-500 bg-purple-50/15 dark:bg-purple-950/20 shadow-md'
                      : 'border-slate-200/80 dark:border-slate-800 hover:border-purple-500/50 hover:shadow-lg hover:-translate-y-0.5'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider block">
                      Délai Moyen de Règlement
                    </span>
                    <span
                      className={`text-[11px] font-semibold px-2 py-0.5 rounded-full flex items-center gap-1 transition-all shrink-0 ${
                        selectedSection === 'delay'
                          ? 'bg-purple-600 text-white shadow-2xs'
                          : 'text-slate-400 group-hover:text-purple-600 dark:group-hover:text-purple-400 group-hover:bg-purple-50 dark:group-hover:bg-purple-950/40'
                      }`}
                    >
                      {selectedSection === 'delay' ? (
                        <>
                          <Check className="w-3 h-3" />
                          <span>Actif</span>
                        </>
                      ) : (
                        <>
                          <span>Voir</span>
                          <ChevronRight className="w-3 h-3 transition-transform group-hover:translate-x-0.5" />
                        </>
                      )}
                    </span>
                  </div>

                  <div className="text-3xl font-extrabold text-slate-900 dark:text-white">
                    {avgPaymentDelayDays === null
                      ? '—'
                      : `${avgPaymentDelayDays} jour${avgPaymentDelayDays > 1 ? 's' : ''}`}
                  </div>

                  <p className="text-xs text-slate-400 mt-2">
                    {avgPaymentDelayDays === null
                      ? 'Aucun encaissement enregistré sur la période'
                      : 'Écart moyen constaté entre émission et encaissement'}
                  </p>
                </div>
              </div>

              {/* Interactive Balance Âgée Section (depuis dueDate, 4 tranches) */}
              <div className="bg-white dark:bg-[#111622] rounded-3xl border border-slate-200/80 dark:border-slate-800 p-6 shadow-card space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                      <AlertCircle className="w-5 h-5 text-amber-500" />
                      Balance Âgée des Créances Clients
                    </h2>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Ventilation des montants impayés calculée depuis la date d&apos;échéance ({periodLabel})
                    </p>
                  </div>

                  <span className="text-[11px] font-medium text-slate-400 hidden sm:inline-block">
                    4 tranches d&apos;échéance
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-2">
                  {/* Tranche 1: 0 à 30 jours */}
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => handleToggleSection('aging_0_30')}
                    onKeyDown={(e) => e.key === 'Enter' && handleToggleSection('aging_0_30')}
                    className={`group p-4 rounded-2xl border transition-all duration-200 cursor-pointer text-left active:scale-98 relative overflow-hidden ${
                      selectedSection === 'aging_0_30'
                        ? 'bg-emerald-100/70 dark:bg-emerald-950/40 border-emerald-500 ring-2 ring-emerald-500 shadow-md'
                        : 'bg-emerald-50/50 dark:bg-emerald-950/20 border-emerald-200/60 dark:border-emerald-900/40 hover:border-emerald-500/80 hover:bg-emerald-50/80 hover:shadow-sm'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-emerald-800 dark:text-emerald-300">
                        0 à 30 jours
                      </span>
                      <span
                        className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${
                          selectedSection === 'aging_0_30'
                            ? 'bg-emerald-700 text-white'
                            : 'text-emerald-700 dark:text-emerald-300'
                        }`}
                      >
                        {agingData.c0_30.length} pièce{agingData.c0_30.length > 1 ? 's' : ''}
                      </span>
                    </div>

                    <div className="text-xl font-extrabold text-slate-900 dark:text-white mt-1">
                      {formatFCFA(agingData.sum0_30)}
                    </div>

                    <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 block">
                      Non échues &amp; retard ≤ 30j
                    </span>
                  </div>

                  {/* Tranche 2: 31 à 60 jours */}
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => handleToggleSection('aging_31_60')}
                    onKeyDown={(e) => e.key === 'Enter' && handleToggleSection('aging_31_60')}
                    className={`group p-4 rounded-2xl border transition-all duration-200 cursor-pointer text-left active:scale-98 relative overflow-hidden ${
                      selectedSection === 'aging_31_60'
                        ? 'bg-amber-100/70 dark:bg-amber-950/40 border-amber-500 ring-2 ring-amber-500 shadow-md'
                        : 'bg-amber-50/50 dark:bg-amber-950/20 border-amber-200/60 dark:border-amber-900/40 hover:border-amber-500/80 hover:bg-amber-50/80 hover:shadow-sm'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-amber-800 dark:text-amber-300">
                        31 à 60 jours
                      </span>
                      <span
                        className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${
                          selectedSection === 'aging_31_60'
                            ? 'bg-amber-700 text-white'
                            : 'text-amber-700 dark:text-amber-300'
                        }`}
                      >
                        {agingData.c31_60.length} pièce{agingData.c31_60.length > 1 ? 's' : ''}
                      </span>
                    </div>

                    <div className="text-xl font-extrabold text-slate-900 dark:text-white mt-1">
                      {formatFCFA(agingData.sum31_60)}
                    </div>

                    <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 block">
                      Relance amiable recommandée
                    </span>
                  </div>

                  {/* Tranche 3: 61 à 90 jours */}
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => handleToggleSection('aging_61_90')}
                    onKeyDown={(e) => e.key === 'Enter' && handleToggleSection('aging_61_90')}
                    className={`group p-4 rounded-2xl border transition-all duration-200 cursor-pointer text-left active:scale-98 relative overflow-hidden ${
                      selectedSection === 'aging_61_90'
                        ? 'bg-orange-100/70 dark:bg-orange-950/40 border-orange-500 ring-2 ring-orange-500 shadow-md'
                        : 'bg-orange-50/50 dark:bg-orange-950/20 border-orange-200/60 dark:border-orange-900/40 hover:border-orange-500/80 hover:bg-orange-50/80 hover:shadow-sm'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-orange-800 dark:text-orange-300">
                        61 à 90 jours
                      </span>
                      <span
                        className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${
                          selectedSection === 'aging_61_90'
                            ? 'bg-orange-700 text-white'
                            : 'text-orange-700 dark:text-orange-300'
                        }`}
                      >
                        {agingData.c61_90.length} pièce{agingData.c61_90.length > 1 ? 's' : ''}
                      </span>
                    </div>

                    <div className="text-xl font-extrabold text-slate-900 dark:text-white mt-1">
                      {formatFCFA(agingData.sum61_90)}
                    </div>

                    <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 block">
                      Relance ferme / pré-contentieux
                    </span>
                  </div>

                  {/* Tranche 4: > 90 jours */}
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => handleToggleSection('aging_90_plus')}
                    onKeyDown={(e) => e.key === 'Enter' && handleToggleSection('aging_90_plus')}
                    className={`group p-4 rounded-2xl border transition-all duration-200 cursor-pointer text-left active:scale-98 relative overflow-hidden ${
                      selectedSection === 'aging_90_plus'
                        ? 'bg-rose-100/70 dark:bg-rose-950/40 border-rose-500 ring-2 ring-rose-500 shadow-md'
                        : 'bg-rose-50/50 dark:bg-rose-950/20 border-rose-200/60 dark:border-rose-900/40 hover:border-rose-500/80 hover:bg-rose-50/80 hover:shadow-sm'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-rose-800 dark:text-rose-300">
                        + de 90 jours
                      </span>
                      <span
                        className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${
                          selectedSection === 'aging_90_plus'
                            ? 'bg-rose-700 text-white'
                            : 'text-rose-700 dark:text-rose-300'
                        }`}
                      >
                        {agingData.c90_plus.length} pièce{agingData.c90_plus.length > 1 ? 's' : ''}
                      </span>
                    </div>

                    <div className="text-xl font-extrabold text-slate-900 dark:text-white mt-1">
                      {formatFCFA(agingData.sum90_plus)}
                    </div>

                    <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 block">
                      Mise en demeure / contentieux
                    </span>
                  </div>
                </div>
              </div>

              {/* Drilldown Operations Section */}
              {selectedSection ? (
                <SectionOperationsDetail
                  section={selectedSection}
                  avgPaymentDelayDays={avgPaymentDelayDays}
                  onClose={() => setSelectedSection(null)}
                  onViewInvoice={(inv) => setPreviewInvoice(inv)}
                  onRelanceInvoice={(inv) => setRelanceInvoice(inv)}
                  onRecordPayment={(invId) => {
                    setPaymentInvoiceId(invId);
                    setIsPaymentModalOpen(true);
                  }}
                />
              ) : (
                <div className="p-4 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 text-center bg-white/50 dark:bg-[#111622]/40 text-xs text-slate-400">
                  💡 Cliquez sur n’importe quel indicateur ou tranche ci-dessus pour inspecter le détail des opérations concernées.
                </div>
              )}
            </>
          )}
        </main>
      </div>

      {/* Printable Report Modal */}
      <PrintReportModal
        isOpen={isPrintModalOpen}
        onClose={() => setIsPrintModalOpen(false)}
        onOpenSidebar={() => setSidebarOpen(true)}
        totalInvoiced={totalInvoiced}
        totalPaid={totalPaid}
        recoveryRate={recoveryRate}
      />

      {/* Invoice Preview Modal */}
      <InvoicePreviewModal
        invoice={previewInvoice}
        onClose={() => setPreviewInvoice(null)}
      />

      {/* Relance Modal */}
      <RelanceModal
        invoice={relanceInvoice}
        isOpen={!!relanceInvoice}
        onClose={() => setRelanceInvoice(null)}
      />

      {/* New Payment Modal */}
      <NewPaymentModal
        isOpen={isPaymentModalOpen}
        onClose={() => {
          setIsPaymentModalOpen(false);
          setPaymentInvoiceId(undefined);
        }}
        initialInvoiceId={paymentInvoiceId}
      />
    </div>
  );
}
