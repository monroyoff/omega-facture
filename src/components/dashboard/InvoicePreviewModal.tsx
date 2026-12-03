'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  X,
  Printer,
  Share2,
  Download,
  Mail,
  CheckCircle2,
  Calendar,
  Building,
  User,
  ShieldCheck,
  Pencil,
  BellRing,
  Menu,
  ChevronDown,
  LayoutDashboard,
  FileText,
  Users,
  Package,
  ArrowLeftRight,
  BarChart3,
  Settings,
  Plus,
  Trash2,
  Send,
  Lock,
} from 'lucide-react';
import { Invoice, InvoiceStatus } from '@/lib/types';
import { formatFCFA, formatDateFR } from '@/lib/money/format';
import { calculateInvoiceTotals } from '@/lib/invoice/calc';
import { findUemoaCountry } from '@/lib/tax/uemoa-tax';
import { StatusBadge } from '@/components/ui/Badge';
import { RelanceModal } from '@/components/invoices/RelanceModal';
import { ShareDocumentModal } from '@/components/invoices/ShareDocumentModal';
import { generateInvoicePDF } from '@/lib/pdf/invoice-pdf';
import { useInvoices } from '@/lib/store/invoice-context';

interface InvoicePreviewModalProps {
  invoice: Invoice | null;
  onClose: () => void;
}

export const InvoicePreviewModal: React.FC<InvoicePreviewModalProps> = ({
  invoice,
  onClose,
}) => {
  const router = useRouter();
  const { deleteInvoice, convertQuoteToInvoice, currentUser, showToast } = useInvoices();
  const [isRelanceOpen, setIsRelanceOpen] = useState(false);
  const [isShareModalOpen, setIsShareModalOpen] = useState(false);
  const [navMenuOpen, setNavMenuOpen] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [showConvertModal, setShowConvertModal] = useState(false);
  const [isDownloadingPDF, setIsDownloadingPDF] = useState(false);

  if (!invoice) return null;

  const docKind =
    invoice.documentKind ||
    (invoice.number.startsWith('DEV-') ? 'quote' : 'invoice');

  // Conformité comptable OHADA : toute facture déjà soldée ou ayant reçu un règlement est verrouillée
  const isLockedOhada =
    docKind !== 'quote' && (invoice.status === 'paid' || (invoice.amountPaid || 0) > 0);

  const emitterName = invoice?.sellerName || currentUser?.organization || 'Mon Entreprise';
  const emitterEmail = invoice?.sellerEmail || currentUser?.email || '';
  const emitterPhone = invoice?.sellerPhone || currentUser?.phone || '';
  const emitterAddress = invoice?.sellerAddress || currentUser?.address || currentUser?.country || '';
  const emitterTaxId = invoice?.sellerTaxId || currentUser?.ifu || '';
  const signatory = invoice?.signatoryName || invoice?.sellerName || currentUser?.name || currentUser?.organization || 'La Direction';
  const docCurrency = invoice.currency === 'XOF' ? 'FCFA' : invoice.currency || 'FCFA';
  const countryProfile = findUemoaCountry(currentUser?.country || (docCurrency === 'EUR' ? 'FR' : 'BJ'));
  const computedTotals =
    invoice.items && invoice.items.length > 0
      ? calculateInvoiceTotals(invoice.items, invoice.discount || 0, invoice.amountPaid || 0, docCurrency)
      : null;

  const handleDownloadPDF = async () => {
    if (!invoice || isDownloadingPDF) return;
    setIsDownloadingPDF(true);
    try {
      await generateInvoicePDF({
        invoice,
        companyName: emitterName,
        companyEmail: emitterEmail,
        companyPhone: emitterPhone,
        companyAddress: emitterAddress,
        companyCountry: currentUser?.country,
        companyTaxId: emitterTaxId,
        signatoryName: signatory,
        signatureImage: invoice.signatureImage || currentUser?.signatureImage,
      });
      showToast({
        title: 'Document PDF officiel téléchargé !',
        message: `Le fichier officiel ${invoice.number}.pdf a été généré et téléchargé avec succès.`,
        kind: 'success',
        number: invoice.number,
        duration: 4000,
      });
    } catch (e) {
      console.error('Erreur téléchargement PDF :', e);
      handlePrint();
    } finally {
      setIsDownloadingPDF(false);
    }
  };

  const handlePrint = () => {
    const omegaNative = typeof window !== 'undefined' ? (window as any).OmegaNative : undefined;
    if (omegaNative && typeof omegaNative.printCurrentPage === 'function') {
      omegaNative.printCurrentPage(`OMEGA FACTURE - ${invoice.number}`);
      return;
    }
    window.print();
  };

  const handleWhatsApp = () => {
    const docLabel = docKind === 'quote' ? 'votre devis' : 'votre facture';
    const text = `Bonjour ${invoice.client.name}, voici ${docLabel} ${invoice.number} d'un montant de ${formatFCFA(invoice.total, docCurrency)} émis(e) par OMEGA FACTURE. Merci de votre confiance !`;
    const cleanPhone = (invoice.client.phone || '').replace(/[^0-9]/g, '');
    const waUrl = cleanPhone
      ? `https://wa.me/${cleanPhone}?text=${encodeURIComponent(text)}`
      : `https://wa.me/?text=${encodeURIComponent(text)}`;
    window.open(waUrl, '_blank', 'noopener,noreferrer');
  };

  const handleConfirmDelete = () => {
    if (!invoice) return;
    if (isLockedOhada) {
      setShowDeleteModal(false);
      showToast({
        title: 'Facture soldée : verrouillée (conformité OHADA)',
        message: `La facture ${invoice.number} comporte déjà un règlement et ne peut plus être supprimée.`,
        kind: 'warning',
        duration: 4500,
      });
      return;
    }
    const num = invoice.number;
    deleteInvoice(invoice.id);
    setShowDeleteModal(false);
    onClose();
    showToast({
      title: `${docKind === 'quote' ? 'Devis' : 'Facture'} supprimé(e)`,
      message: `Le document ${num} a été supprimé définitivement.`,
      kind: 'delete',
      number: num,
      duration: 4000,
    });
  };

  const handleConfirmConvert = (targetStatus: InvoiceStatus = 'sent') => {
    if (!invoice) return;
    const oldNum = invoice.number;
    const converted = convertQuoteToInvoice(invoice.id, targetStatus);
    setShowConvertModal(false);
    onClose();
    showToast({
      title: 'Devis converti en Facture Envoyée !',
      message: `Le devis ${oldNum} a été converti en Facture ${converted?.number || ''} avec succès.`,
      kind: 'invoice',
      number: converted?.number,
      amount: converted?.total,
      duration: 4500,
    });
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-2 sm:p-4 md:p-6 bg-slate-950/70 backdrop-blur-sm overflow-y-auto animate-in fade-in duration-200">
      {/* Modal Container */}
      <div className="relative w-full max-w-4xl bg-slate-100 dark:bg-[#0c1017] rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden my-auto max-h-[92vh] sm:max-h-[90vh] flex flex-col">
        {/* Top Action & Navigation Bar */}
        <div className="no-print px-4 sm:px-6 py-3.5 bg-white dark:bg-[#111622] border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            {/* Quick Navigation Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setNavMenuOpen(!navMenuOpen)}
                className="flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-bold transition-all cursor-pointer ring-1 ring-slate-200 dark:ring-slate-700 shadow-2xs active:scale-95"
                title="Navigation rapide"
              >
                <Menu className="w-3.5 h-3.5 text-brand-600 dark:text-brand-400" />
                <span className="hidden sm:inline">Menu</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-slate-400 transition-transform ${
                    navMenuOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {navMenuOpen && (
                <>
                  <div
                    className="fixed inset-0 z-40"
                    onClick={() => setNavMenuOpen(false)}
                  />
                  <div className="absolute left-0 top-full mt-2 w-64 bg-white dark:bg-[#111622] rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 p-2 z-50 animate-in fade-in zoom-in-95 duration-150 text-xs">
                    <div className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 border-b border-slate-100 dark:border-slate-800 mb-1 flex items-center justify-between">
                      <span>Navigation OMEGA</span>
                      <span className="text-[9px] px-1.5 py-0.2 rounded bg-brand-50 text-brand-700 font-semibold">Accès Direct</span>
                    </div>

                    <div className="space-y-0.5">
                      {[
                        { label: 'Tableau de bord', href: '/dashboard', icon: LayoutDashboard },
                        { label: 'Factures & Devis', href: '/invoices', icon: FileText },
                        { label: 'Clients & Contacts', href: '/clients', icon: Users },
                        { label: 'Produits & Services', href: '/products', icon: Package },
                        { label: 'Paiements & Flux', href: '/payments', icon: ArrowLeftRight },
                        { label: 'Rapports financiers & KPI', href: '/reports', icon: BarChart3 },
                        { label: 'Paramètres Organisation', href: '/settings', icon: Settings },
                      ].map((m) => {
                        const Icon = m.icon;
                        return (
                          <button
                            key={m.label}
                            type="button"
                            onClick={() => {
                              setNavMenuOpen(false);
                              onClose();
                              router.push(m.href);
                            }}
                            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer text-left font-medium"
                          >
                            <Icon className="w-4 h-4 text-slate-400" />
                            <span>{m.label}</span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="pt-1.5 mt-1 border-t border-slate-100 dark:border-slate-800 space-y-1">
                      <button
                        type="button"
                        onClick={() => {
                          setNavMenuOpen(false);
                          onClose();
                          router.push('/dashboard?create=invoice');
                        }}
                        className="w-full flex items-center gap-2 px-3 py-1.5 rounded-xl bg-brand-50 dark:bg-brand-950/40 text-brand-700 dark:text-brand-300 font-semibold hover:bg-brand-100 transition-colors cursor-pointer text-left text-xs"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>+ Nouvelle Facture</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setNavMenuOpen(false);
                          onClose();
                          router.push('/dashboard?create=quote');
                        }}
                        className="w-full flex items-center gap-2 px-3 py-1.5 rounded-xl bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 font-semibold hover:bg-purple-100 transition-colors cursor-pointer text-left text-xs"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>+ Nouveau Devis</span>
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <span
                className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider ${
                  docKind === 'quote'
                    ? 'bg-purple-100 text-purple-800 border border-purple-200 dark:bg-purple-950/60 dark:text-purple-300'
                    : 'bg-brand-100 text-brand-800 border border-brand-200 dark:bg-brand-950/60 dark:text-brand-300'
                }`}
              >
                {docKind === 'quote' ? 'Devis' : 'Facture'}
              </span>
              <h3 className="font-bold text-slate-900 dark:text-white text-sm sm:text-base">
                {invoice.number}
              </h3>
              <StatusBadge status={invoice.status} />
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            {invoice.status === 'overdue' && (
              <button
                type="button"
                onClick={() => setIsRelanceOpen(true)}
                className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-md shadow-rose-600/20 active:scale-95 transition-all cursor-pointer"
                title="Relancer le client"
              >
                <BellRing className="w-3.5 h-3.5 animate-pulse" />
                <span className="hidden sm:inline">Relancer</span>
              </button>
            )}
            {!isLockedOhada && (invoice.status === 'draft' || docKind === 'quote') && (
              <Link
                href={`/invoices/${invoice.id}/edit`}
                className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 active:scale-95 text-white text-xs font-bold shadow-sm transition-all"
                title={docKind === 'quote' ? 'Modifier le devis' : 'Modifier le brouillon'}
              >
                <Pencil className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Modifier</span>
              </Link>
            )}
            {docKind === 'quote' && (
              <button
                type="button"
                onClick={() => setShowConvertModal(true)}
                className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white text-xs font-bold shadow-sm transition-all cursor-pointer"
                title="Convertir ce devis en Facture émise (statut Envoyée)"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Facturer</span>
              </button>
            )}
            {isLockedOhada ? (
              <span
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/80 text-slate-500 dark:text-slate-400 text-xs font-semibold"
                title="Facture soldée : verrouillée (conformité OHADA)"
              >
                <Lock className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden md:inline">Facture soldée : verrouillée (conformité OHADA)</span>
                <span className="md:hidden">Verrouillée</span>
              </span>
            ) : (
              <button
                type="button"
                onClick={() => setShowDeleteModal(true)}
                className="flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 text-xs font-semibold hover:bg-rose-100 dark:hover:bg-rose-900/40 transition-colors cursor-pointer active:scale-95"
                title={`Supprimer ${docKind === 'quote' ? 'ce devis' : 'cette facture'}`}
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Supprimer</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setIsShareModalOpen(true)}
              className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors cursor-pointer active:scale-95 shadow-2xs"
              title="Partager ce document (WhatsApp ou Email)"
            >
              <Share2 className="w-3.5 h-3.5 text-brand-600 dark:text-brand-400" />
              <span className="hidden sm:inline">Partager</span>
            </button>
            <button
              type="button"
              disabled={isDownloadingPDF}
              onClick={handleDownloadPDF}
              className="flex items-center gap-1.5 px-3 sm:px-3.5 py-1.5 rounded-xl bg-brand-600 hover:bg-brand-700 active:scale-95 text-white text-xs font-bold shadow-md shadow-brand-600/20 transition-all cursor-pointer disabled:opacity-50"
              title="Télécharger le document officiel en PDF (.pdf)"
            >
              <Download className={`w-3.5 h-3.5 ${isDownloadingPDF ? 'animate-bounce' : ''}`} />
              <span>{isDownloadingPDF ? 'Génération...' : 'Télécharger PDF'}</span>
            </button>
            <button
              onClick={handlePrint}
              className="flex items-center gap-1.5 px-3 sm:px-3.5 py-1.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer shadow-sm"
              title="Imprimer ou enregistrer en PDF"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Imprimer</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="min-w-[40px] min-h-[40px] flex items-center justify-center p-2 rounded-xl text-slate-400 hover:text-slate-700 active:bg-slate-200 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors ml-1 cursor-pointer touch-manipulation z-20"
              aria-label="Fermer"
            >
              <X className="w-5 h-5 pointer-events-none" />
            </button>
          </div>
        </div>

        {/* Scrollable Document Canvas */}
        <div className="flex-1 overflow-y-auto p-2 sm:p-6 md:p-8 flex justify-center items-start bg-slate-200/70 dark:bg-[#070a0f] min-h-0">
          {/* A4 Sheet Container */}
          <div
            id="invoice-printable-area"
            className="printable-document w-full max-w-[800px] h-fit min-h-full bg-white text-slate-900 rounded-2xl p-4 sm:p-8 md:p-12 shadow-paper border border-slate-200/80 select-text font-sans my-0 sm:my-2"
          >
            {/* Header: Title, Number, and Company Logo */}
            <div className="flex items-start justify-between border-b border-slate-100 pb-6 sm:pb-8 mb-6 sm:mb-8">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-widest text-brand-600 mb-1 block">
                  Document Officiel
                </span>
                <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
                  {docKind === 'quote' ? 'DEVIS ESTIMATIF' : 'FACTURE'}
                </h1>
                <p className="text-xs sm:text-sm font-semibold text-slate-500 mt-1">
                  N° {invoice.number}
                </p>
              </div>

              {/* Company Logo Badge */}
              <div className="flex items-center gap-3">
                <img
                  src="/icons/logo-shield.png"
                  alt="OMEGA FACTURE"
                  className="w-10 sm:w-12 h-10 sm:h-12 rounded-2xl object-cover shadow-md shadow-brand-600/20 ring-1 ring-white/15"
                />
                <div className="text-right hidden sm:block">
                  <div className="font-extrabold text-brand-600 dark:text-brand-400 text-sm tracking-tight">
                    OMEGA FACTURE
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {countryProfile.name} ({countryProfile.currency})
                  </div>
                </div>
              </div>
            </div>

            {/* Billed By & Billed To columns */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 sm:gap-8 pb-6 sm:pb-8 border-b border-slate-100 text-xs">
              {/* Emetteur */}
              <div className="p-3 sm:p-0 rounded-xl bg-slate-50/60 sm:bg-transparent border sm:border-0 border-slate-100">
                <span className="font-semibold text-slate-400 uppercase tracking-wider block mb-1 sm:mb-2">
                  Émis par :
                </span>
                <div className="font-bold text-slate-900 text-sm">
                  {emitterName}
                </div>
                <div className="text-slate-600 mt-1 space-y-0.5 leading-relaxed">
                  {emitterAddress && <p>{emitterAddress}</p>}
                  {emitterTaxId ? (
                    <p>IFU / NIF : {emitterTaxId}</p>
                  ) : null}
                  {emitterEmail && <p>Email : {emitterEmail}</p>}
                  {emitterPhone && <p>Tél : {emitterPhone}</p>}
                </div>
              </div>

              {/* Client */}
              <div className="p-3 sm:p-0 rounded-xl bg-slate-50/60 sm:bg-transparent border sm:border-0 border-slate-100">
                <span className="font-semibold text-slate-400 uppercase tracking-wider block mb-1 sm:mb-2">
                  {docKind === 'quote' ? 'Devis établi pour :' : 'Facturé à :'}
                </span>
                <div className="font-bold text-slate-900 text-sm">
                  {invoice.client.company || invoice.client.name}
                </div>
                <div className="text-slate-600 mt-1 space-y-0.5 leading-relaxed">
                  <p>À l’attention de : {invoice.client.name}</p>
                  <p>{invoice.client.city}, {invoice.client.country}</p>
                  {invoice.client.taxId && <p>IFU Client : {invoice.client.taxId}</p>}
                  <p>Email : {invoice.client.email}</p>
                  <p>Tél : {invoice.client.phone}</p>
                </div>
              </div>
            </div>

            {/* Dates row */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-8 py-4 sm:py-5 border-b border-slate-100 text-xs">
              <div>
                <span className="text-slate-400 block font-medium">Date d’émission :</span>
                <span className="font-bold text-slate-900 text-sm">
                  {formatDateFR(invoice.issueDate)}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block font-medium">
                  {docKind === 'quote' ? 'Validité de l’offre :' : 'Date d’échéance :'}
                </span>
                <span className="font-bold text-slate-900 text-sm">
                  {formatDateFR(invoice.dueDate)}
                </span>
              </div>
            </div>

            {/* Line Items Table */}
            <div className="py-6 overflow-x-auto w-full">
              <table className="w-full text-left text-xs border-collapse min-w-[480px]">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-400 uppercase tracking-wider text-[10px] font-semibold">
                    <th className="py-3 pr-4">Description de la prestation</th>
                    <th className="py-3 px-3 text-center">Qté</th>
                    <th className="py-3 px-3 text-right">TVA</th>
                    <th className="py-3 pl-4 text-right">Montant</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {invoice.items.map((item, idx) => (
                    <tr key={idx} className="hover:bg-slate-50/50">
                      <td className="py-3.5 pr-4 font-semibold text-slate-900">
                        {item.description}
                      </td>
                      <td className="py-3.5 px-3 text-center text-slate-600">
                        {item.quantity}
                      </td>
                      <td className="py-3.5 px-3 text-right text-slate-600">
                        {item.vatRate}%
                      </td>
                      <td className="py-3.5 pl-4 text-right font-bold text-slate-900">
                        {formatFCFA(item.total, invoice.currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Financial Summary (OHADA / UE compliant) */}
            <div className="border-t border-slate-200 pt-5 flex justify-end">
              <div className="w-full sm:w-80 space-y-2 text-xs">
                <div className="flex justify-between text-slate-600">
                  <span>Brut HT (Sous-total) :</span>
                  <span className="font-semibold text-slate-900">
                    {formatFCFA(computedTotals ? computedTotals.subtotalHT : invoice.subtotal, docCurrency)}
                  </span>
                </div>
                {(computedTotals ? computedTotals.discountAmount : invoice.discount) > 0 && (
                  <>
                    <div className="flex justify-between text-emerald-600">
                      <span>Remise globale :</span>
                      <span className="font-semibold">
                        -{formatFCFA(computedTotals ? computedTotals.discountAmount : invoice.discount, docCurrency)}
                      </span>
                    </div>
                    <div className="flex justify-between text-slate-800 font-semibold border-t border-slate-100 pt-1">
                      <span>Net Commercial HT :</span>
                      <span>
                        {formatFCFA(
                          computedTotals
                            ? computedTotals.netHT
                            : Math.max(0, invoice.subtotal - (invoice.discount || 0)),
                          docCurrency
                        )}
                      </span>
                    </div>
                  </>
                )}
                {computedTotals && computedTotals.vatBreakdown.length > 0 ? (
                  computedTotals.vatBreakdown.map((v) => (
                    <div key={v.rate} className="flex justify-between text-slate-600">
                      <span>
                        {computedTotals.vatBreakdown.length > 1
                          ? `TVA ${v.rate}% (base ${formatFCFA(v.base, docCurrency)}) :`
                          : `TVA (${v.rate}%) :`}
                      </span>
                      <span className="font-semibold text-slate-900">
                        {formatFCFA(v.vat, docCurrency)}
                      </span>
                    </div>
                  ))
                ) : (
                  <div className="flex justify-between text-slate-600">
                    <span>TVA (0%) :</span>
                    <span className="font-semibold text-slate-900">
                      {formatFCFA(invoice.vatAmount || 0, docCurrency)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between text-base font-extrabold text-slate-900 border-t-2 border-slate-900 pt-2.5">
                  <span>Total TTC :</span>
                  <span className="text-brand-600">
                    {formatFCFA(computedTotals ? computedTotals.totalTTC : invoice.total, docCurrency)}
                  </span>
                </div>

                {invoice.amountPaid > 0 && (
                  <>
                    <div className="flex justify-between text-emerald-600 pt-1 text-xs font-semibold">
                      <span>Acompte déjà réglé :</span>
                      <span>{formatFCFA(invoice.amountPaid, docCurrency)}</span>
                    </div>
                    <div className="flex justify-between text-sm font-bold text-slate-900 border-t border-slate-200 pt-1">
                      <span>Reste à payer :</span>
                      <span>
                        {formatFCFA(
                          Math.max(0, (computedTotals ? computedTotals.totalTTC : invoice.total) - invoice.amountPaid),
                          docCurrency
                        )}
                      </span>
                    </div>
                  </>
                )}
              </div>
            </div>

            {invoice.notes && invoice.notes.trim() && (
              <div className="mt-5 p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 text-xs">
                <span className="font-bold text-slate-500 uppercase tracking-wider text-[10px] block mb-1">
                  Notes &amp; Observations
                </span>
                <p className="text-slate-700 whitespace-pre-line leading-relaxed">
                  {invoice.notes}
                </p>
              </div>
            )}

            {/* Payment instructions & Signature */}
            <div className="mt-8 pt-6 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-6 text-xs">
              <div>
                <span className="font-semibold text-slate-400 uppercase tracking-wider block mb-1">
                  Moyens de Règlement Acceptés :
                </span>
                <p className="font-semibold text-slate-800">
                  {emitterPhone
                    ? `Mobile Money (MTN / Moov / Wave / Orange) : ${emitterPhone}`
                    : 'Mobile Money ou Virement Bancaire'}
                </p>
                <p className="text-slate-500 mt-0.5">
                  Règlement à l'ordre de : {emitterName}
                </p>
                <p className="text-[11px] text-slate-400 mt-2 italic">
                  {docKind === 'quote'
                    ? `Arrêté le présent devis à la somme de ${formatFCFA(invoice.total, invoice.currency)}. Validité : 30 jours à compter de la date d’émission.`
                    : `Arrêtée la présente facture à la somme exacte de ${formatFCFA(invoice.total, invoice.currency)}.`}
                </p>
              </div>

              {/* Signature block */}
              <div className="text-left sm:text-right flex flex-col items-start sm:items-end justify-between">
                <div>
                  <span className="font-semibold text-slate-400 uppercase tracking-wider block mb-1">
                    Pour {emitterName}
                  </span>
                  {invoice.signatureImage ? (
                    <div className="my-1.5 flex sm:justify-end">
                      <img
                        src={invoice.signatureImage}
                        alt={`Signature ${signatory}`}
                        className="h-12 w-auto max-w-[160px] object-contain border-b border-dashed border-slate-300 dark:border-slate-700"
                      />
                    </div>
                  ) : null}
                  <div className="text-brand-700 dark:text-brand-400 italic font-serif text-base tracking-wider pt-0.5 font-bold">
                    {signatory}
                  </div>
                  <span className="text-[10px] text-slate-400 block mt-0.5">
                    {invoice.signedAt
                      ? `Signé électroniquement le ${formatDateFR(invoice.signedAt)}`
                      : 'Signature & Cachet Numérique'}
                  </span>
                </div>
                <div className="flex items-center gap-1 text-[10px] text-emerald-600 font-semibold mt-3">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>
                    {countryProfile.region === 'europe'
                      ? `Document certifié conforme (${countryProfile.name})`
                      : 'Document certifié conforme OHADA / UEMOA'}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Relance Modal */}
      <RelanceModal
        invoice={invoice}
        isOpen={isRelanceOpen}
        onClose={() => setIsRelanceOpen(false)}
      />

      {/* Delete Confirmation Modal */}
      {showDeleteModal && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="w-full max-w-md bg-white dark:bg-[#111622] rounded-3xl p-6 shadow-2xl border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0 border border-rose-200 dark:border-rose-800">
                <Trash2 className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Supprimer ce document ?
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {docKind === 'quote' ? 'Devis' : 'Facture'} N° {invoice.number}
                </p>
              </div>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Êtes-vous sûr de vouloir supprimer définitivement {docKind === 'quote' ? 'ce devis' : 'cette facture'} pour{' '}
              <strong>{invoice.client.company || invoice.client.name}</strong> d'un montant de{' '}
              <strong>{formatFCFA(invoice.total)}</strong> ? Cette action est irréversible.
            </p>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setShowDeleteModal(false)}
                className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-bold hover:bg-slate-50 transition-colors cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 active:scale-95 text-white text-xs font-bold shadow-md shadow-rose-600/25 transition-all cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Confirmer la suppression</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Convert Quote to Invoice Modal */}
      {showConvertModal && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="w-full max-w-md bg-white dark:bg-[#111622] rounded-3xl p-6 shadow-2xl border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0 border border-emerald-200 dark:border-emerald-800">
                <FileText className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Convertir le Devis en Facture
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Devis N° {invoice.number}
                </p>
              </div>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Ce devis pour <strong>{invoice.client.company || invoice.client.name}</strong> d'un montant de{' '}
              <strong>{formatFCFA(invoice.total, docCurrency)}</strong> va être transformé en <strong>Facture officielle</strong> avec attribution automatique d'un numéro séquentiel <code>FAC-{new Date().getFullYear()}-XXXX</code> et statut <strong>« Facture envoyée »</strong>.
            </p>
            <p className="text-[11px] text-brand-600 dark:text-brand-400 font-semibold bg-brand-50 dark:bg-brand-950/40 p-2.5 rounded-xl border border-brand-200/60 dark:border-brand-800/60">
              💡 Le document sortira automatiquement de la liste des Devis pour intégrer la liste officielle de vos Factures.
            </p>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setShowConvertModal(false)}
                className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-bold hover:bg-slate-50 transition-colors cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={() => handleConfirmConvert('sent')}
                className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white text-xs font-bold shadow-md shadow-emerald-600/25 transition-all cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Convertir en Facture Envoyée</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Share Document Modal (WhatsApp or Email) */}
      <ShareDocumentModal
        isOpen={isShareModalOpen}
        invoice={invoice}
        onClose={() => setIsShareModalOpen(false)}
      />
    </div>
  );
};
