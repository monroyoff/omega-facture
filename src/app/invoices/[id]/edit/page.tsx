'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import Link from 'next/link';
import { useRouter, useParams } from 'next/navigation';
import { Sidebar } from '@/components/layout/Sidebar';
import {
  ChevronRight,
  User,
  Building2,
  Calendar,
  Hash,
  Trash2,
  Plus,
  Send,
  Save,
  Printer,
  Mail,
  ChevronDown,
  Sparkles,
  Layers,
  Percent,
  AlertCircle,
  X,
  FileText,
  Menu,
  Globe,
  Check,
  Lock,
} from 'lucide-react';
import { useInvoices } from '@/lib/store/invoice-context';
import {
  calculateInvoiceTotals,
  isDecimalCurrency,
  roundByCurrency,
  LineItemInput,
} from '@/lib/invoice/calc';
import { formatFCFA, formatDateFR } from '@/lib/money/format';
import { NewClientModal } from '@/components/clients/NewClientModal';
import { DocumentKind } from '@/lib/types';
import {
  UEMOA_COUNTRIES,
  SUPPORTED_COUNTRIES,
  findUemoaCountry,
  getCountryStandardVatRate,
  getCountryVatRates,
  UEMOA_ALL_VAT_OPTIONS,
} from '@/lib/tax/uemoa-tax';

export default function EditInvoicePage() {
  const router = useRouter();
  const params = useParams();
  const invoiceId = params?.id as string;

  const {
    getInvoice,
    updateInvoice,
    deleteInvoice,
    convertQuoteToInvoice,
    clients,
    currentUser,
    showToast,
    userCountry,
    defaultVatRate,
    availableVatRates,
  } = useInvoices();

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [showPreview, setShowPreview] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [isClientModalOpen, setIsClientModalOpen] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [showConvertModal, setShowConvertModal] = useState(false);
  const [documentKind, setDocumentKind] = useState<DocumentKind>('invoice');
  const [docStatus, setDocStatus] = useState<import('@/lib/types').InvoiceStatus>('draft');
  const [docAmountPaid, setDocAmountPaid] = useState<number>(0);
  const initializedInvoiceIdRef = useRef<string | null>(null);

  // Form states
  const [sellerName, setSellerName] = useState(() => currentUser?.organization || currentUser?.name || 'Mon Entreprise');
  const [sellerEmail, setSellerEmail] = useState(() => currentUser?.email || '');
  const [sellerAddress, setSellerAddress] = useState(() => currentUser?.address || (currentUser?.country ? `${currentUser.country}` : 'Zone UEMOA'));

  const [selectedClientId, setSelectedClientId] = useState('');
  const [issueDate, setIssueDate] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [currency, setCurrency] = useState('FCFA');

  const [items, setItems] = useState<LineItemInput[]>([]);
  const [selectedTaxCountry, setSelectedTaxCountry] = useState<string>(() => {
    return findUemoaCountry(userCountry || 'Bénin').name;
  });
  const [isCountryMenuOpen, setIsCountryMenuOpen] = useState(false);
  const [globalVatRate, setGlobalVatRate] = useState<number>(defaultVatRate || 18);
  const [hasDiscount, setHasDiscount] = useState(false);
  const [discountAmount, setDiscountAmount] = useState(0);

  // Canonical country object
  const currentCountryObj = useMemo(() => {
    return findUemoaCountry(selectedTaxCountry);
  }, [selectedTaxCountry]);

  // Dynamic VAT rate options for the selected country
  const currentCountryVatOptions = useMemo(() => {
    return getCountryVatRates(currentCountryObj.name);
  }, [currentCountryObj]);

  // Switch country and immediately update applied VAT rate, currency and all invoice line items
  const handleTaxCountryChange = (countryNameOrCode: string) => {
    const target = findUemoaCountry(countryNameOrCode);
    setSelectedTaxCountry(target.name);
    setCurrency(target.currency || 'FCFA');
    const newStandardVat = target.standardVatRate;
    setGlobalVatRate(newStandardVat);
    setItems((prev) =>
      prev.map((it) => ({
        ...it,
        vatRate: newStandardVat,
      }))
    );
    setIsCountryMenuOpen(false);
  };

  // Change VAT rate globally across all line items
  const handleGlobalVatRateChange = (newRate: number) => {
    setGlobalVatRate(newRate);
    setItems((prev) =>
      prev.map((it) => ({
        ...it,
        vatRate: newRate,
      }))
    );
  };

  // Charger la facture existante UNE SEULE FOIS par ID (évite d'écraser la saisie lors du sync 60s)
  const liveInvoice = invoiceId ? getInvoice(invoiceId) : undefined;
  const isLockedOhada =
    documentKind !== 'quote' &&
    (docStatus === 'paid' ||
      docAmountPaid > 0 ||
      liveInvoice?.status === 'paid' ||
      (liveInvoice?.amountPaid || 0) > 0);

  useEffect(() => {
    if (!invoiceId) return;
    if (initializedInvoiceIdRef.current === invoiceId) return;
    const inv = getInvoice(invoiceId);
    if (inv) {
      initializedInvoiceIdRef.current = invoiceId;
      if (inv.documentKind) {
        setDocumentKind(inv.documentKind);
      } else if (inv.number.startsWith('DEV-')) {
        setDocumentKind('quote');
      } else {
        setDocumentKind('invoice');
      }
      setDocStatus(inv.status);
      setDocAmountPaid(inv.amountPaid || 0);
      setSelectedClientId(inv.clientId || inv.client.id);
      setIssueDate(inv.issueDate);
      setDueDate(inv.dueDate);
      setInvoiceNumber(inv.number);
      setCurrency(inv.currency === 'XOF' ? 'FCFA' : inv.currency || 'FCFA');

      const invClient = clients.find((c) => c.id === (inv.clientId || inv.client.id)) || inv.client;
      const initialCountry = invClient?.country || userCountry || 'Bénin';
      setSelectedTaxCountry(initialCountry);

      const activeVat = inv.items.find((it) => (it.vatRate || 0) > 0)?.vatRate;
      if (activeVat !== undefined) {
        setGlobalVatRate(activeVat);
      } else {
        setGlobalVatRate(inv.items.length > 0 ? inv.items[0].vatRate ?? 0 : getCountryStandardVatRate(initialCountry));
      }

      setItems(
        inv.items.map((it) => ({
          description: it.description,
          quantity: it.quantity,
          unitPrice: it.unitPrice,
          discountPct: it.discountPct || 0,
          vatRate: it.vatRate,
        }))
      );
      if (inv.discount && inv.discount > 0) {
        setHasDiscount(true);
        setDiscountAmount(inv.discount);
      } else {
        setHasDiscount(false);
        setDiscountAmount(0);
      }
      if (inv.sellerName) setSellerName(inv.sellerName);
      else if (currentUser?.organization) setSellerName(currentUser.organization);
      if (inv.sellerEmail) setSellerEmail(inv.sellerEmail);
      else if (currentUser?.email) setSellerEmail(currentUser.email);
      if (inv.sellerAddress) setSellerAddress(inv.sellerAddress);
    }
  }, [invoiceId, getInvoice, clients, userCountry, currentUser]);

  const currentClient = useMemo(() => {
    return clients.find((c) => c.id === selectedClientId) || liveInvoice?.client || clients[0];
  }, [clients, selectedClientId, liveInvoice]);

  const totals = useMemo(() => {
    return calculateInvoiceTotals(items, hasDiscount ? discountAmount : 0, docAmountPaid, currency);
  }, [items, hasDiscount, discountAmount, docAmountPaid, currency]);

  const allowDecimals = isDecimalCurrency(currency);

  const notifyLockedOhada = () => {
    showToast({
      title: 'Facture soldée : verrouillée (conformité OHADA)',
      message: `La facture ${invoiceNumber} comporte déjà un règlement et ne peut être ni modifiée, ni repassée en brouillon, ni supprimée.`,
      kind: 'warning',
      duration: 4500,
    });
  };

  const handleAddItem = () => {
    const fallbackVat = globalVatRate !== undefined ? globalVatRate : getCountryStandardVatRate(selectedTaxCountry);
    setItems((prev) => [
      ...prev,
      {
        description: '',
        quantity: 1,
        unitPrice: 0,
        discountPct: 0,
        vatRate: fallbackVat,
      },
    ]);
  };

  const handleUpdateItem = (index: number, field: keyof LineItemInput, value: any) => {
    setItems((prev) => {
      const copy = [...prev];
      copy[index] = { ...copy[index], [field]: value };
      return copy;
    });
  };

  const handleRemoveItem = (index: number) => {
    if (items.length <= 1) return;
    setItems((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSaveDraft = () => {
    if (!invoiceId) return;
    if (isLockedOhada) {
      notifyLockedOhada();
      return;
    }
    updateInvoice(invoiceId, {
      clientId: selectedClientId,
      client: currentClient,
      documentKind,
      issueDate,
      dueDate,
      number: invoiceNumber,
      currency: currency === 'FCFA' ? 'XOF' : currency,
      subtotal: totals.subtotalHT,
      discount: totals.discountAmount,
      vatAmount: totals.vatAmount,
      total: totals.totalTTC,
      sellerName,
      sellerEmail,
      sellerAddress,
      items: items.map((it, idx) => ({
        id: `item-${idx + 1}`,
        description: it.description,
        quantity: it.quantity,
        unitPrice: it.unitPrice,
        discountPct: it.discountPct || 0,
        vatRate: it.vatRate,
        total: roundByCurrency(it.quantity * it.unitPrice * (1 - (it.discountPct || 0) / 100), currency),
      })),
      status: documentKind === 'quote' ? (docStatus === 'draft' ? 'draft' : 'sent') : 'draft',
    });
    const isQuote = documentKind === 'quote';
    showToast({
      title: isQuote ? 'Devis mis à jour' : 'Brouillon mis à jour',
      message: `${isQuote ? 'Devis' : 'Brouillon de facture'} ${invoiceNumber} sauvegardé avec succès.`,
      kind: 'draft',
      number: invoiceNumber,
      amount: totals.totalTTC,
      duration: 4000,
    });
    router.push('/invoices');
  };

  const handleFinalizeAndSend = () => {
    if (!invoiceId) return;
    if (isLockedOhada) {
      notifyLockedOhada();
      return;
    }
    updateInvoice(invoiceId, {
      clientId: selectedClientId,
      client: currentClient,
      documentKind,
      issueDate,
      dueDate,
      number: invoiceNumber,
      currency: currency === 'FCFA' ? 'XOF' : currency,
      subtotal: totals.subtotalHT,
      discount: totals.discountAmount,
      vatAmount: totals.vatAmount,
      total: totals.totalTTC,
      sellerName,
      sellerEmail,
      sellerAddress,
      items: items.map((it, idx) => ({
        id: `item-${idx + 1}`,
        description: it.description,
        quantity: it.quantity,
        unitPrice: it.unitPrice,
        discountPct: it.discountPct || 0,
        vatRate: it.vatRate,
        total: roundByCurrency(it.quantity * it.unitPrice * (1 - (it.discountPct || 0) / 100), currency),
      })),
      status: 'sent',
    });
    const isQuote = documentKind === 'quote';
    showToast({
      title: isQuote ? 'Devis émis avec succès' : 'Facture émise avec succès',
      message: `${isQuote ? 'Devis' : 'Facture'} ${invoiceNumber} validé et enregistré avec succès.`,
      kind: isQuote ? 'quote' : 'invoice',
      number: invoiceNumber,
      amount: totals.totalTTC,
      duration: 4500,
    });
    router.push('/invoices');
  };

  const handleConfirmDelete = () => {
    if (!invoiceId) return;
    if (isLockedOhada) {
      setShowDeleteModal(false);
      notifyLockedOhada();
      return;
    }
    deleteInvoice(invoiceId);
    setShowDeleteModal(false);
    router.push('/invoices');
  };

  const handleConvertQuoteToInvoice = () => {
    if (!invoiceId) return;
    const converted = convertQuoteToInvoice(invoiceId, 'sent', {
      clientId: selectedClientId,
      client: currentClient,
      issueDate,
      dueDate,
      currency: currency === 'FCFA' ? 'XOF' : currency,
      subtotal: totals.subtotalHT,
      discount: totals.discountAmount,
      vatAmount: totals.vatAmount,
      total: totals.totalTTC,
      sellerName,
      sellerEmail,
      sellerAddress,
      items: items.map((it, idx) => ({
        id: `item-${idx + 1}`,
        description: it.description,
        quantity: it.quantity,
        unitPrice: it.unitPrice,
        discountPct: it.discountPct || 0,
        vatRate: it.vatRate,
        total: roundByCurrency(it.quantity * it.unitPrice * (1 - (it.discountPct || 0) / 100), currency),
      })),
    });
    setShowConvertModal(false);
    showToast({
      title: 'Devis converti en Facture',
      message: `Devis ${invoiceNumber} converti avec succès en Facture ${converted?.number || ''} (Envoyée).`,
      kind: 'invoice',
      number: converted?.number,
      amount: totals.totalTTC,
      duration: 4500,
    });
    router.push('/invoices');
  };

  return (
    <div className="min-h-screen bg-[#F8F9FA] dark:bg-[#070a0f] flex flex-col">
      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} activePath="/invoices" />

      <div className="lg:pl-72 flex flex-col flex-1 min-w-0 w-full overflow-x-hidden">
        <header className="sticky top-0 z-30 min-h-[4rem] pt-[env(safe-area-inset-top)] bg-white/80 dark:bg-[#0c1017]/80 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800/80 px-4 sm:px-8 flex items-center justify-between">
          <div className="flex items-center gap-1.5 sm:gap-2 text-xs sm:text-sm min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="p-1.5 sm:p-2 rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 lg:hidden shrink-0 cursor-pointer"
              aria-label="Ouvrir le menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <Link href="/dashboard" className="text-slate-400 hover:text-slate-600 font-medium shrink-0">Dashboard</Link>
            <ChevronRight className="w-3.5 h-3.5 text-slate-300 shrink-0" />
            <Link href="/invoices" className="text-slate-400 hover:text-slate-600 font-medium shrink-0">Factures</Link>
            <ChevronRight className="w-3.5 h-3.5 text-slate-300 shrink-0 hidden sm:inline" />
            <span className="font-semibold text-slate-800 dark:text-slate-200 truncate max-w-[120px] sm:max-w-xs">
              {documentKind === 'quote'
                ? `Modifier (${invoiceNumber})`
                : `Modifier (${invoiceNumber})`}
            </span>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5">
            {documentKind === 'quote' && (
              <button
                type="button"
                onClick={() => setShowConvertModal(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white text-xs font-bold shadow-sm transition-all cursor-pointer"
                title="Convertir ce devis en Facture émise (statut Envoyée)"
              >
                <Send className="w-3.5 h-3.5" />
                <span className="hidden md:inline">Convertir en Facture</span>
                <span className="md:hidden">Facturer</span>
              </button>
            )}

            {isLockedOhada ? (
              <span
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 text-xs font-semibold"
                title="Facture soldée : verrouillée (conformité OHADA)"
              >
                <Lock className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Verrouillée OHADA</span>
              </span>
            ) : (
              <button
                type="button"
                onClick={() => setShowDeleteModal(true)}
                className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 text-xs font-semibold hover:bg-rose-100 dark:hover:bg-rose-900/40 transition-colors active:scale-95 cursor-pointer"
                title={`Supprimer ${documentKind === 'quote' ? 'ce devis' : 'cette facture'}`}
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Supprimer</span>
              </button>
            )}

            <span className="text-xs font-medium text-slate-600 dark:text-slate-400 hidden lg:inline ml-1">
              Aperçu
            </span>
            <button
              onClick={() => setShowPreview(!showPreview)}
              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ${
                showPreview ? 'bg-brand-600' : 'bg-slate-300 dark:bg-slate-700'
              }`}
              role="switch"
              aria-checked={showPreview}
            >
              <span
                className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ${
                  showPreview ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>

            {/* Close / Return to Dashboard cross button */}
            <Link
              href="/dashboard"
              className="min-w-[40px] min-h-[40px] sm:min-w-[44px] sm:min-h-[44px] flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl bg-slate-100 hover:bg-rose-50 hover:text-rose-600 active:bg-rose-100 dark:bg-slate-800 dark:hover:bg-rose-950/40 dark:hover:text-rose-400 dark:active:bg-rose-900/60 text-slate-700 dark:text-slate-200 font-bold text-xs border border-slate-200 dark:border-slate-700 transition-all active:scale-95 shadow-2xs shrink-0 cursor-pointer touch-manipulation relative z-30 select-none"
              title="Fermer et retourner au Tableau de bord"
              aria-label="Fermer et retourner au Tableau de bord"
            >
              <X className="w-5 h-5 sm:w-4 sm:h-4 text-slate-600 dark:text-slate-300 pointer-events-none shrink-0" />
              <span className="hidden sm:inline font-semibold pointer-events-none">Fermer</span>
            </Link>
          </div>
        </header>

        <main className="flex-1 p-3.5 sm:p-6 lg:p-8 max-w-[1600px] w-full mx-auto min-w-0">
          {/* Alert: OHADA Lock vs Editing Draft or Issued Quote */}
          {isLockedOhada ? (
            <div className="mb-6 p-4 sm:p-5 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border-2 border-rose-300 dark:border-rose-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start sm:items-center gap-3 text-xs sm:text-sm text-rose-900 dark:text-rose-200">
                <div className="w-9 h-9 rounded-xl bg-rose-600 text-white flex items-center justify-center shrink-0">
                  <Lock className="w-4 h-4" />
                </div>
                <div>
                  <div className="font-extrabold">Facture soldée : verrouillée (conformité OHADA)</div>
                  <p className="text-xs text-rose-700 dark:text-rose-300 mt-0.5">
                    La facture <strong>{invoiceNumber}</strong> comporte déjà un encaissement ({formatFCFA(docAmountPaid, currency)}). Conformément aux règles d&apos;inaltérabilité comptable SYSCOHADA, elle ne peut être ni modifiée, ni repassée en brouillon, ni supprimée.
                  </p>
                </div>
              </div>
              <Link
                href="/invoices"
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shrink-0 text-center"
              >
                Retour aux factures
              </Link>
            </div>
          ) : (
            <div className="mb-6 p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 flex items-center justify-between">
              <div className="flex items-center gap-3 text-xs sm:text-sm text-amber-800 dark:text-amber-200">
                <AlertCircle className="w-5 h-5 text-amber-600 shrink-0" />
                <span>
                  {documentKind === 'quote' ? (
                    docStatus === 'sent' ? (
                      <>Vous modifiez actuellement le <strong>Devis émis {invoiceNumber}</strong>. Vos ajustements seront appliqués directement.</>
                    ) : (
                      <>Vous modifiez actuellement le <strong>brouillon de devis {invoiceNumber}</strong>.</>
                    )
                  ) : (
                    <>Vous modifiez actuellement le <strong>brouillon {invoiceNumber}</strong>. Les modifications ne figeront le document que lors de son émission finale.</>
                  )}
                </span>
              </div>
              <span className={`px-2.5 py-1 text-xs font-semibold rounded-full ${
                documentKind === 'quote' && docStatus === 'sent'
                  ? 'bg-purple-100 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300 border border-purple-200'
                  : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300'
              }`}>
                {documentKind === 'quote' ? (docStatus === 'sent' ? 'Devis Émis' : 'Brouillon') : 'Brouillon'}
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Form Left Column */}
            <fieldset disabled={isLockedOhada} className={`${showPreview ? 'lg:col-span-7 xl:col-span-6' : 'lg:col-span-12'} space-y-6 ${isLockedOhada ? 'opacity-65 pointer-events-none select-none' : ''}`}>
              <div className="bg-white dark:bg-[#111622] rounded-3xl border border-slate-200/80 dark:border-slate-800/80 p-6 shadow-card space-y-5">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
                  <User className="w-4 h-4 text-brand-600" />
                  {documentKind === 'quote' ? 'Informations du Devis' : 'Informations de la Facture'}
                </h2>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="relative">
                    <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 block mb-1">
                      Émetteur *
                    </label>
                    <input
                      type="text"
                      value={sellerName}
                      onChange={(e) => setSellerName(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-xs sm:text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl font-medium"
                    />
                  </div>

                  <div className="relative">
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                        Facturé à (Client) *
                      </label>
                      <button
                        type="button"
                        onClick={() => setIsClientModalOpen(true)}
                        className="text-[11px] font-bold text-brand-600 hover:underline"
                      >
                        + Nouveau client
                      </button>
                    </div>
                    <select
                      value={selectedClientId}
                      onChange={(e) => setSelectedClientId(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-xs sm:text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl font-medium cursor-pointer"
                    >
                      {clients.map((cli) => (
                        <option key={cli.id} value={cli.id}>
                          {cli.company} ({cli.name})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Dates sur la même ligne même sur mobile */}
                <div className="grid grid-cols-2 gap-2 sm:gap-4">
                  <div className="col-span-1">
                    <label className="text-[10px] sm:text-[11px] font-semibold text-slate-600 dark:text-slate-300 block mb-1 truncate">
                      Date d’émission *
                    </label>
                    <input
                      type="date"
                      value={issueDate}
                      onChange={(e) => setIssueDate(e.target.value)}
                      className="w-full px-2.5 sm:px-3 py-2 text-xs sm:text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl"
                    />
                  </div>
                  <div className="col-span-1">
                    <label className="text-[10px] sm:text-[11px] font-semibold text-slate-600 dark:text-slate-300 block mb-1 truncate">
                      {documentKind === 'quote' ? 'Validité d’offre *' : 'Date d’échéance *'}
                    </label>
                    <input
                      type="date"
                      value={dueDate}
                      onChange={(e) => setDueDate(e.target.value)}
                      className="w-full px-2.5 sm:px-3 py-2 text-xs sm:text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 block mb-1">
                    Numéro de {documentKind === 'quote' ? 'Devis' : 'Facture'}
                  </label>
                  <input
                    type="text"
                    value={invoiceNumber}
                    onChange={(e) => setInvoiceNumber(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-xs sm:text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl font-mono font-bold"
                  />
                </div>
              </div>

              {/* SECTION: OPTIONS FISCALES & DÉDUCTIONS (Positionnée avant Lignes de Facturation) */}
              <div className="bg-white dark:bg-[#111622] rounded-3xl border border-slate-200/80 dark:border-slate-800/80 p-3.5 sm:p-5 shadow-card space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Globe className="w-3.5 h-3.5 text-brand-600 shrink-0" />
                    <h3 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider truncate">
                      Options fiscales <span className="hidden sm:inline">&amp; Déductions</span>
                    </h3>
                  </div>
                  {/* Badge compact en tête : seulement pays et taux */}
                  <span className="text-[10px] font-bold text-brand-700 dark:text-brand-300 bg-brand-50 dark:bg-brand-950/60 px-2 py-0.5 rounded-full border border-brand-200/60 dark:border-brand-800/60 flex items-center gap-1 shrink-0">
                    <span>{currentCountryObj.flag}</span>
                    <span>{currentCountryObj.name}</span>
                    <span className="font-mono font-black">• {globalVatRate}%</span>
                  </span>
                </div>

                {/* Pays fiscal et Taux de TVA sur la MÊME LIGNE même sur mobile (grid-cols-2) */}
                <div className="grid grid-cols-2 gap-2 sm:gap-2.5">
                  {/* 1. Bouton CTA Pays fiscal : compact, élégant, trigramme ISO (FRA, MLI, BFA...) et nom du pays */}
                  <div className="relative col-span-1">
                    <button
                      type="button"
                      onClick={() => setIsCountryMenuOpen((prev) => !prev)}
                      className={`w-full h-10 px-2 sm:px-3 rounded-xl bg-slate-50 dark:bg-slate-900/80 border text-left flex items-center justify-between gap-1 transition-all cursor-pointer shadow-2xs group ${
                        isCountryMenuOpen
                          ? 'border-brand-500 ring-2 ring-brand-500/20 bg-white dark:bg-slate-900'
                          : 'border-slate-200 dark:border-slate-800 hover:border-brand-400 dark:hover:border-brand-600'
                      }`}
                      title="Changer le pays fiscal de facturation"
                    >
                      <div className="flex items-center gap-1.5 min-w-0 flex-1">
                        <span className="text-base sm:text-lg leading-none shrink-0">{currentCountryObj.flag}</span>
                        <span className="text-[10px] font-mono font-black uppercase px-1 py-0.5 rounded bg-brand-50 dark:bg-brand-950/60 text-brand-600 dark:text-brand-400 border border-brand-200/50 shrink-0">
                          {currentCountryObj.iso3}
                        </span>
                        <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {currentCountryObj.name}
                        </span>
                      </div>
                      <ChevronDown className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform duration-150 ${isCountryMenuOpen ? 'rotate-180 text-brand-600' : ''}`} />
                    </button>

                    {/* Popover déroulant large, net et jamais tronqué */}
                    {isCountryMenuOpen && (
                      <>
                        <div
                          className="fixed inset-0 z-40"
                          onClick={() => setIsCountryMenuOpen(false)}
                        />
                        <div className="absolute left-0 top-full mt-1.5 z-50 w-72 sm:w-80 max-w-[calc(100vw-2rem)] bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-700 p-1.5 max-h-72 overflow-y-auto animate-in fade-in zoom-in-95 duration-100">
                          <div className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 border-b border-slate-100 dark:border-slate-800 mb-1 flex items-center justify-between">
                            <span>Choisir le pays fiscal</span>
                            <span className="text-[9px] text-brand-600 dark:text-brand-400 font-extrabold">10 pays disponibles</span>
                          </div>
                          <div className="space-y-0.5">
                            {SUPPORTED_COUNTRIES.map((c) => {
                              const isSelected = c.code === currentCountryObj.code;
                              return (
                                <button
                                  key={c.code}
                                  type="button"
                                  onClick={() => handleTaxCountryChange(c.name)}
                                  className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-left transition-all cursor-pointer ${
                                    isSelected
                                      ? 'bg-brand-600 text-white font-bold shadow-xs'
                                      : 'hover:bg-slate-100 dark:hover:bg-slate-800/80 text-slate-800 dark:text-slate-200'
                                  }`}
                                >
                                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                    <span className="text-xl shrink-0">{c.flag}</span>
                                    <span className={`text-[10px] font-mono font-black uppercase px-1.5 py-0.5 rounded ${
                                      isSelected ? 'bg-white/20 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                                    }`}>
                                      {c.iso3}
                                    </span>
                                    <span className="text-xs sm:text-sm font-bold truncate block">{c.name}</span>
                                  </div>
                                  <div className="flex items-center gap-1.5 shrink-0 ml-2">
                                    <span className={`text-[11px] font-extrabold px-1.5 py-0.5 rounded ${
                                      isSelected ? 'bg-white/20 text-white' : 'bg-brand-50 dark:bg-brand-950/60 text-brand-600 dark:text-brand-400'
                                    }`}>
                                      {c.standardVatRate}%
                                    </span>
                                    {isSelected && <Check className="w-3.5 h-3.5 text-white shrink-0" />}
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </>
                    )}
                  </div>

                  {/* 2. Sélecteur TVA compact assorti sur la MÊME LIGNE */}
                  <div className="relative col-span-1 h-10 px-2 sm:px-3 rounded-xl bg-slate-50 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-1 shadow-2xs">
                    <div className="flex items-center gap-1 shrink-0">
                      <Percent className="w-3.5 h-3.5 text-brand-600 dark:text-brand-400" />
                      <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 whitespace-nowrap hidden sm:inline">
                        TVA :
                      </span>
                    </div>
                    <div className="relative flex-1 min-w-0">
                      <select
                        value={globalVatRate}
                        onChange={(e) => handleGlobalVatRateChange(parseFloat(e.target.value))}
                        className="w-full py-1 pl-0.5 pr-4 sm:pr-5 bg-transparent text-xs font-bold text-slate-900 dark:text-white border-0 focus:ring-0 cursor-pointer appearance-none truncate"
                      >
                        {currentCountryVatOptions.map((opt) => (
                          <option
                            key={opt.rate}
                            value={opt.rate}
                            className="text-slate-900 dark:text-white bg-white dark:bg-slate-900"
                          >
                            {opt.label}
                          </option>
                        ))}
                      </select>
                      <ChevronDown className="w-3 h-3 text-slate-400 absolute right-0 top-1/2 -translate-y-1/2 pointer-events-none" />
                    </div>
                  </div>
                </div>

                {/* 3. Ligne dédiée et spacieuse pour la Remise Commerciale (aucune coupure de saisie) */}
                <div className="p-2 sm:px-3 sm:py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shadow-2xs">
                  <label className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-300 cursor-pointer select-none shrink-0">
                    <input
                      type="checkbox"
                      checked={hasDiscount}
                      onChange={(e) => setHasDiscount(e.target.checked)}
                      className="rounded border-slate-300 text-brand-600 focus:ring-brand-500 h-4 w-4 cursor-pointer"
                    />
                    <span className="text-xs">Remise</span>
                  </label>

                  {hasDiscount ? (
                    <div className="flex items-center gap-1.5 flex-1 max-w-[200px] justify-end">
                      <div className="relative w-full">
                        <input
                          type="number"
                          step={allowDecimals ? '0.01' : '1'}
                          min="0"
                          value={discountAmount === 0 ? '' : discountAmount}
                          placeholder="0"
                          onChange={(e) =>
                            setDiscountAmount(
                              e.target.value === ''
                                ? 0
                                : allowDecimals
                                ? parseFloat(e.target.value) || 0
                                : parseInt(e.target.value, 10) || 0
                            )
                          }
                          className="w-full pl-2.5 pr-14 py-1.5 text-xs sm:text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-right font-extrabold text-rose-600 focus:outline-none focus:ring-2 focus:ring-rose-500/20 shadow-xs"
                        />
                        <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[11px] font-bold text-slate-400 pointer-events-none">
                          {currency}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <span className="text-[11px] text-slate-400 font-medium">0 {currency}</span>
                  )}
                </div>
              </div>

              {/* Items */}
              <div className="bg-white dark:bg-[#111622] rounded-3xl border border-slate-200/80 dark:border-slate-800/80 p-6 shadow-card space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
                    <Layers className="w-4 h-4 text-brand-600" />
                    Lignes de Facturation
                  </h2>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] text-slate-400 font-semibold">Devise :</span>
                    <select
                      value={currency}
                      onChange={(e) => setCurrency(e.target.value)}
                      className="px-2.5 py-1 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-900 dark:text-white font-semibold cursor-pointer"
                    >
                      <option value="FCFA">FCFA (XOF)</option>
                      <option value="EUR">EUR (€)</option>
                      <option value="USD">USD ($)</option>
                    </select>
                  </div>
                </div>

                <div className="space-y-3">
                  {items.map((item, index) => {
                    const lineTotal = roundByCurrency(
                      (item.quantity || 0) * (item.unitPrice || 0) * (1 - (item.discountPct || 0) / 100),
                      currency
                    );
                    return (
                      <div
                        key={index}
                        className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 space-y-3"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
                            Article {index + 1}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRemoveItem(index)}
                            disabled={items.length <= 1}
                            className="text-slate-400 hover:text-rose-600 disabled:opacity-30"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>

                        <input
                          type="text"
                          value={item.description}
                          onChange={(e) => handleUpdateItem(index, 'description', e.target.value)}
                          className="w-full px-3 py-2 text-xs sm:text-sm bg-white dark:bg-[#111622] border border-slate-200 dark:border-slate-800 rounded-xl font-medium"
                        />

                        <div className="grid grid-cols-12 gap-3 items-center">
                          <div className="col-span-3">
                            <label className="text-[10px] text-slate-400 block mb-0.5">Qté</label>
                            <input
                              type="number"
                              min="0.1"
                              step="0.5"
                              value={item.quantity}
                              onChange={(e) =>
                                handleUpdateItem(index, 'quantity', parseFloat(e.target.value) || 0)
                              }
                              className="w-full px-2 py-1.5 text-xs text-center font-bold bg-white dark:bg-[#111622] border border-slate-200 dark:border-slate-800 rounded-lg"
                            />
                          </div>

                          <div className="col-span-4">
                            <label className="text-[10px] text-slate-400 block mb-0.5">TVA</label>
                            <select
                              value={item.vatRate}
                              onChange={(e) =>
                                handleUpdateItem(index, 'vatRate', parseFloat(e.target.value))
                              }
                              className="w-full px-2 py-1.5 text-xs font-semibold bg-white dark:bg-[#111622] border border-slate-200 dark:border-slate-800 rounded-lg cursor-pointer"
                            >
                              {currentCountryVatOptions.map((opt) => (
                                <option key={opt.rate} value={opt.rate}>
                                  {opt.label}
                                </option>
                              ))}
                              {!currentCountryVatOptions.some((opt) => opt.rate === item.vatRate) && (
                                <option value={item.vatRate}>{item.vatRate}%</option>
                              )}
                            </select>
                          </div>

                          <div className="col-span-5">
                            <label className="text-[10px] text-slate-400 block mb-0.5">Prix ({currency})</label>
                            <input
                              type="number"
                              step={allowDecimals ? '0.01' : '1'}
                              value={item.unitPrice}
                              onChange={(e) =>
                                handleUpdateItem(
                                  index,
                                  'unitPrice',
                                  allowDecimals
                                    ? parseFloat(e.target.value) || 0
                                    : parseInt(e.target.value, 10) || 0
                                )
                              }
                              className="w-full px-2 py-1.5 text-xs text-right font-bold bg-white dark:bg-[#111622] border border-slate-200 dark:border-slate-800 rounded-lg"
                            />
                          </div>
                        </div>

                        <div className="text-right text-xs text-slate-500">
                          Total ligne : <strong className="text-slate-900 dark:text-white font-bold">{formatFCFA(lineTotal, currency)}</strong>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={handleAddItem}
                  className="w-full py-2.5 rounded-2xl border-2 border-dashed border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-brand-600 text-xs font-bold flex items-center justify-center gap-2"
                >
                  <Plus className="w-4 h-4" />
                  <span>Ajouter une ligne</span>
                </button>
              </div>

              {/* Mobile Action Bar: Save & Finalize */}
              {!isLockedOhada && (
                <div className="flex sm:hidden items-center gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowDeleteModal(true)}
                    className="min-w-[42px] min-h-[42px] flex items-center justify-center p-2.5 rounded-2xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-300 text-xs font-bold shadow-2xs active:scale-95 shrink-0"
                    title="Supprimer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                  {documentKind === 'quote' && (
                    <button
                      type="button"
                      onClick={() => setShowConvertModal(true)}
                      className="flex-1 flex items-center justify-center gap-1.5 px-3 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-md active:scale-95 transition-all"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Facturer</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleSaveDraft}
                    className="flex-1 flex items-center justify-center gap-1.5 px-3 py-3 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold shadow-2xs active:scale-95 transition-all"
                  >
                    <Save className="w-3.5 h-3.5 text-slate-500" />
                    <span>{documentKind === 'quote' ? 'Enregistrer' : 'Sauvegarder'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleFinalizeAndSend}
                    className="flex-1 flex items-center justify-center gap-1.5 px-4 py-3 rounded-2xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold shadow-md active:scale-95 transition-all"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{documentKind === 'quote' ? 'Mettre à jour' : 'Émettre'}</span>
                  </button>
                </div>
              )}
            </fieldset>

            {/* Right Preview */}
            {showPreview && (
              <div className="lg:col-span-5 xl:col-span-6 sticky top-20 space-y-4">
                <div className="flex items-center justify-between bg-white dark:bg-[#111622] p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-card">
                  <span className="font-extrabold text-slate-900 dark:text-white text-base">
                    Aperçu
                  </span>

                  <div className="flex items-center gap-2">
                    {isLockedOhada ? (
                      <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 text-xs font-bold border border-slate-200 dark:border-slate-700">
                        <Lock className="w-3.5 h-3.5" />
                        <span>Facture soldée : verrouillée (conformité OHADA)</span>
                      </span>
                    ) : (
                      <>
                        {documentKind === 'quote' && (
                          <button
                            type="button"
                            onClick={() => setShowConvertModal(true)}
                            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition-all cursor-pointer active:scale-95"
                            title="Convertir ce devis en Facture émise"
                          >
                            <Send className="w-3.5 h-3.5" />
                            <span>Facturer</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setShowDeleteModal(true)}
                          className="flex items-center gap-1 px-2.5 py-2 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-300 text-xs font-bold hover:bg-rose-100 dark:hover:bg-rose-900/40 transition-colors shadow-2xs cursor-pointer active:scale-95"
                          title={`Supprimer ${documentKind === 'quote' ? 'ce devis' : 'cette facture'}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">Supprimer</span>
                        </button>
                        <button
                          onClick={handleSaveDraft}
                          className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold hover:bg-slate-50 transition-colors shadow-2xs"
                        >
                          <Save className="w-3.5 h-3.5" />
                          <span>{documentKind === 'quote' ? 'Enregistrer' : 'Sauvegarder'}</span>
                        </button>
                        <button
                          onClick={handleFinalizeAndSend}
                          className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold shadow-md transition-all"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>{documentKind === 'quote' ? 'Mettre à jour le Devis' : 'Émettre la facture'}</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {/* A4 Sheet */}
                <div className="bg-white text-slate-900 rounded-2xl p-6 sm:p-10 shadow-paper border border-slate-200/90 text-xs select-text">
                  <div className="flex items-start justify-between border-b border-slate-100 pb-6 mb-6">
                    <div>
                      <span className={`text-[10px] font-bold uppercase tracking-widest block mb-1 ${
                        documentKind === 'quote' ? 'text-purple-600' : 'text-amber-600'
                      }`}>
                        {documentKind === 'quote'
                          ? (docStatus === 'sent' ? 'Devis émis en cours de modification' : 'Brouillon de devis en modification')
                          : 'Brouillon en cours de modification'}
                      </span>
                      <h3 className="text-2xl font-extrabold text-slate-900 tracking-tight">
                        {documentKind === 'quote' ? 'DEVIS ESTIMATIF' : 'FACTURE'}
                      </h3>
                      <p className="text-xs font-semibold text-slate-500 mt-0.5">N° {invoiceNumber}</p>
                    </div>
                    <div className="w-10 h-10 rounded-xl bg-[#004D38] flex items-center justify-center text-[#25E098]">
                      <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M12 2L14.5 9.5L22 12L14.5 14.5L12 22L9.5 14.5L2 12L9.5 9.5L12 2Z" />
                      </svg>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-6 pb-6 border-b border-slate-100">
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-1">Émis par :</span>
                      <div className="font-bold text-slate-900 text-xs">{sellerName}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5"><p>{sellerEmail}</p><p>{sellerAddress}</p></div>
                    </div>
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-1">
                        {documentKind === 'quote' ? 'Devis établi pour :' : 'Facturé à :'}
                      </span>
                      <div className="font-bold text-slate-900 text-xs">{currentClient?.company}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5"><p>{currentClient?.email}</p><p>{currentClient?.city}, {currentClient?.country}</p></div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-6 py-4 border-b border-slate-100">
                    <div>
                      <span className="text-[10px] text-slate-400 block font-medium">Date d’émission :</span>
                      <span className="font-bold text-slate-800 text-xs">{formatDateFR(issueDate)}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 block font-medium">
                        {documentKind === 'quote' ? 'Validité de l’offre :' : 'Date d’échéance :'}
                      </span>
                      <span className="font-bold text-slate-800 text-xs">{formatDateFR(dueDate)}</span>
                    </div>
                  </div>

                  <div className="py-4">
                    <table className="w-full text-left text-[11px]">
                      <thead>
                        <tr className="border-b border-slate-200 text-slate-400 font-semibold text-[10px]">
                          <th className="py-2 pr-2">Article</th>
                          <th className="py-2 px-2 text-center">Qté</th>
                          <th className="py-2 px-2 text-right">TVA</th>
                          <th className="py-2 pl-2 text-right">Montant</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {items.map((it, idx) => {
                          const itemTotal = roundByCurrency(
                            (it.quantity || 0) * (it.unitPrice || 0) * (1 - (it.discountPct || 0) / 100),
                            currency
                          );
                          return (
                            <tr key={idx}>
                              <td className="py-2.5 pr-2 font-medium text-slate-800">{it.description}</td>
                              <td className="py-2.5 px-2 text-center text-slate-600">{it.quantity}</td>
                              <td className="py-2.5 px-2 text-right text-slate-600">{it.vatRate}%</td>
                              <td className="py-2.5 pl-2 text-right font-bold text-slate-900">{formatFCFA(itemTotal, currency)}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  <div className="border-t border-slate-200 pt-4 space-y-1.5 text-right">
                    <div className="flex justify-between text-slate-600 text-xs">
                      <span>Brut HT (Sous-total) :</span>
                      <span className="font-semibold text-slate-900">{formatFCFA(totals.subtotalHT, currency)}</span>
                    </div>
                    {totals.discountAmount > 0 && (
                      <>
                        <div className="flex justify-between text-rose-600 text-xs">
                          <span>Remise globale :</span>
                          <span className="font-semibold">- {formatFCFA(totals.discountAmount, currency)}</span>
                        </div>
                        <div className="flex justify-between text-slate-800 text-xs font-semibold">
                          <span>Net Commercial HT :</span>
                          <span>{formatFCFA(totals.netHT, currency)}</span>
                        </div>
                      </>
                    )}
                    {totals.vatBreakdown.length > 0 ? (
                      totals.vatBreakdown.map((v) => (
                        <div key={v.rate} className="flex justify-between text-slate-600 text-xs">
                          <span>
                            {totals.vatBreakdown.length > 1
                              ? `TVA ${v.rate}% (base ${formatFCFA(v.base, currency)}) :`
                              : `TVA (${v.rate}%) :`}
                          </span>
                          <span className="font-semibold text-slate-900">{formatFCFA(v.vat, currency)}</span>
                        </div>
                      ))
                    ) : (
                      <div className="flex justify-between text-slate-600 text-xs">
                        <span>TVA (0%) :</span>
                        <span className="font-semibold text-slate-900">{formatFCFA(0, currency)}</span>
                      </div>
                    )}
                    <div className="flex justify-between text-sm font-extrabold text-slate-900 border-t border-slate-200 pt-2">
                      <span>Total TTC :</span>
                      <span className="text-brand-600 text-base">{formatFCFA(totals.totalTTC, currency)}</span>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </main>
      </div>

      <NewClientModal
        isOpen={isClientModalOpen}
        onClose={() => setIsClientModalOpen(false)}
        onClientCreated={(created) => setSelectedClientId(created.id)}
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
                  {documentKind === 'quote' ? 'Devis' : 'Facture'} N° {invoiceNumber}
                </p>
              </div>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Êtes-vous sûr de vouloir supprimer définitivement {documentKind === 'quote' ? 'ce devis' : 'cette facture'} pour{' '}
              <strong>{currentClient?.company || currentClient?.name}</strong> d'un montant de{' '}
              <strong>{formatFCFA(totals.totalTTC)}</strong> ? Cette action est irréversible.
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
                  Devis N° {invoiceNumber}
                </p>
              </div>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Ce devis pour <strong>{currentClient?.company || currentClient?.name}</strong> d'un montant de{' '}
              <strong>{formatFCFA(totals.totalTTC, currency)}</strong> va être transformé en <strong>Facture officielle</strong> avec attribution automatique d'un numéro séquentiel <code>FAC-{new Date().getFullYear()}-XXXX</code> et statut <strong>« Facture envoyée »</strong>.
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
                onClick={handleConvertQuoteToInvoice}
                className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white text-xs font-bold shadow-md shadow-emerald-600/25 transition-all cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Convertir en Facture Envoyée</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
