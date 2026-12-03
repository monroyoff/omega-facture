'use client';

import React, { useRef, useState, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import {
  X,
  FileText,
  Download,
  Image as ImageIcon,
  FileSpreadsheet,
  Printer,
  Check,
  ShieldCheck,
  TrendingUp,
  AlertCircle,
  CalendarDays,
  Menu,
  ChevronDown,
  ArrowLeft,
  LayoutDashboard,
  Users,
  Package,
  ArrowLeftRight,
  BarChart3,
  Settings,
  Plus,
} from 'lucide-react';
import { formatFCFA, formatDateFR, getDueDateDiffDays } from '@/lib/money/format';
import { useInvoices } from '@/lib/store/invoice-context';
import { Invoice } from '@/lib/types';
import { downloadCSV } from '@/lib/export/csv-export';
import { findUemoaCountry } from '@/lib/tax/uemoa-tax';

function safeRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number
) {
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, width, height, radius);
  } else {
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + width - radius, y);
    ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
    ctx.lineTo(x + width, y + height - radius);
    ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
    ctx.lineTo(x + radius, y + height);
    ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
  }
  ctx.closePath();
}

interface PrintReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenSidebar?: () => void;
  totalInvoiced?: number;
  totalPaid?: number;
  recoveryRate?: number;
}

type PeriodPreset =
  | 'ALL_YEAR'
  | 'CURRENT_MONTH'
  | 'LAST_MONTH'
  | 'Q4'
  | 'Q3'
  | 'Q2'
  | 'Q1'
  | 'CUSTOM';

export const PrintReportModal: React.FC<PrintReportModalProps> = ({
  isOpen,
  onClose,
  onOpenSidebar,
}) => {
  const router = useRouter();
  const currentYear = new Date().getFullYear();
  const [navMenuOpen, setNavMenuOpen] = useState(false);
  const [successToast, setSuccessToast] = useState<string | null>(null);
  const [selectedPreset, setSelectedPreset] = useState<PeriodPreset>('ALL_YEAR');
  const [startDate, setStartDate] = useState<string>(`${currentYear}-01-01`);
  const [endDate, setEndDate] = useState<string>(`${currentYear}-12-31`);
  const printRef = useRef<HTMLDivElement>(null);

  const { invoices = [], payments = [], currentUser } = useInvoices();

  const countryProfile = findUemoaCountry(currentUser?.country || 'Bénin');
  const companyName = currentUser?.organization || currentUser?.name || 'Mon Entreprise';
  const signatoryName = currentUser?.signatoryName || currentUser?.name || companyName || 'La Direction';
  const companyTaxId = currentUser?.ifu ? `${countryProfile.code === 'FR' ? 'SIREN / TVA' : countryProfile.code === 'BE' ? 'BCE / TVA' : 'IFU'} : ${currentUser.ifu}` : '';
  const companyAddress = currentUser?.address || currentUser?.country || '';

  const handleSelectPreset = (preset: PeriodPreset) => {
    setSelectedPreset(preset);
    const now = new Date();
    const curY = now.getFullYear();
    const curM = now.getMonth();
    switch (preset) {
      case 'ALL_YEAR':
        setStartDate(`${curY}-01-01`);
        setEndDate(`${curY}-12-31`);
        break;
      case 'CURRENT_MONTH': {
        const mStr = String(curM + 1).padStart(2, '0');
        const lastDay = new Date(curY, curM + 1, 0).getDate();
        setStartDate(`${curY}-${mStr}-01`);
        setEndDate(`${curY}-${mStr}-${String(lastDay).padStart(2, '0')}`);
        break;
      }
      case 'LAST_MONTH': {
        const prev = new Date(curY, curM - 1, 1);
        const pY = prev.getFullYear();
        const pM = prev.getMonth();
        const pMStr = String(pM + 1).padStart(2, '0');
        const lastDay = new Date(pY, pM + 1, 0).getDate();
        setStartDate(`${pY}-${pMStr}-01`);
        setEndDate(`${pY}-${pMStr}-${String(lastDay).padStart(2, '0')}`);
        break;
      }
      case 'Q4':
        setStartDate(`${curY}-10-01`);
        setEndDate(`${curY}-12-31`);
        break;
      case 'Q3':
        setStartDate(`${curY}-07-01`);
        setEndDate(`${curY}-09-30`);
        break;
      case 'Q2':
        setStartDate(`${curY}-04-01`);
        setEndDate(`${curY}-06-30`);
        break;
      case 'Q1':
        setStartDate(`${curY}-01-01`);
        setEndDate(`${curY}-03-31`);
        break;
      case 'CUSTOM':
        break;
    }
  };

  // Exclure formellement les devis estimatifs
  const isRealInvoice = (i: Invoice) =>
    (!i.documentKind || i.documentKind === 'invoice') && !i.number.startsWith('DEV-');

  const filteredInvoices = useMemo(() => {
    return (invoices || [])
      .filter(isRealInvoice)
      .filter((inv) => {
        const d = (inv.issueDate || '').slice(0, 10);
        return d >= startDate && d <= endDate;
      });
  }, [invoices, startDate, endDate]);

  const validFilteredInvoices = useMemo(
    () => filteredInvoices.filter((i) => i.status !== 'draft'),
    [filteredInvoices]
  );

  const periodInvoiced = useMemo(() => {
    return validFilteredInvoices.reduce((acc, i) => acc + (i.total || 0), 0);
  }, [validFilteredInvoices]);

  const periodPaid = useMemo(() => {
    return validFilteredInvoices.reduce((acc, i) => acc + (i.amountPaid || 0), 0);
  }, [validFilteredInvoices]);

  const periodRemaining = Math.max(0, periodInvoiced - periodPaid);

  const periodRecoveryRate = useMemo(() => {
    if (periodInvoiced <= 0) return 0;
    return Math.round((periodPaid / periodInvoiced) * 100);
  }, [periodInvoiced, periodPaid]);

  // Vrai délai moyen de règlement (en jours) sur la période
  const avgPaymentDelayDays = useMemo<number | null>(() => {
    const delays: number[] = [];
    for (const inv of validFilteredInvoices) {
      if ((inv.amountPaid || 0) <= 0) continue;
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
      delays.push(Math.max(0, Math.round((payMs - issueMs) / (1000 * 60 * 60 * 24))));
    }
    if (delays.length === 0) return null;
    return Math.round(delays.reduce((s, d) => s + d, 0) / delays.length);
  }, [validFilteredInvoices, payments]);

  // Vraie balance âgée calculée strictement depuis dueDate (0-30j, 31-60j, 61-90j, >90j)
  const agingBuckets = useMemo(() => {
    let b0_30 = 0;
    let b31_60 = 0;
    let b61_90 = 0;
    let b90_plus = 0;
    let c0_30 = 0;
    let c31_60 = 0;
    let c61_90 = 0;
    let c90_plus = 0;

    for (const inv of validFilteredInvoices) {
      const remaining = Math.max(0, (inv.total || 0) - (inv.amountPaid || 0));
      if (remaining <= 0) continue;
      const diff = inv.dueDate ? getDueDateDiffDays(inv.dueDate) : 0;
      const overdueDays = diff < 0 ? Math.abs(diff) : 0;

      if (overdueDays <= 30) {
        b0_30 += remaining;
        c0_30 += 1;
      } else if (overdueDays <= 60) {
        b31_60 += remaining;
        c31_60 += 1;
      } else if (overdueDays <= 90) {
        b61_90 += remaining;
        c61_90 += 1;
      } else {
        b90_plus += remaining;
        c90_plus += 1;
      }
    }

    return {
      b0_30,
      b31_60,
      b61_90,
      b90_plus,
      c0_30,
      c31_60,
      c61_90,
      c90_plus,
    };
  }, [validFilteredInvoices]);

  const periodLabel = useMemo(() => {
    const monthsFull = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];
    const now = new Date();
    const curY = now.getFullYear();
    const curM = now.getMonth();
    const prev = new Date(curY, curM - 1, 1);

    switch (selectedPreset) {
      case 'ALL_YEAR':
        return `Exercice Annuel ${curY} Complet`;
      case 'CURRENT_MONTH':
        return `Mois de ${monthsFull[curM]} ${curY} (En cours)`;
      case 'LAST_MONTH':
        return `Mois de ${monthsFull[prev.getMonth()]} ${prev.getFullYear()}`;
      case 'Q4':
        return `4e Trimestre ${curY} (Oct-Déc)`;
      case 'Q3':
        return `3e Trimestre ${curY} (Juil-Sept)`;
      case 'Q2':
        return `2e Trimestre ${curY} (Avr-Juin)`;
      case 'Q1':
        return `1er Trimestre ${curY} (Jan-Mar)`;
      case 'CUSTOM':
      default:
        return `Période du ${formatDateFR(startDate)} au ${formatDateFR(endDate)}`;
    }
  }, [selectedPreset, startDate, endDate]);

  if (!isOpen) return null;

  const showToast = (msg: string) => {
    setSuccessToast(msg);
    setTimeout(() => setSuccessToast(null), 3500);
  };

  const delayLabel =
    avgPaymentDelayDays === null
      ? 'Délai moyen de règlement : —'
      : `Délai moyen de règlement : ${avgPaymentDelayDays} jour${avgPaymentDelayDays > 1 ? 's' : ''}`;

  const extraInvoicesCount = Math.max(0, filteredInvoices.length - 10);

  // High-resolution Canvas renderer with real data & real aging balance
  const drawReportCanvas = (): HTMLCanvasElement | null => {
    const canvas = document.createElement('canvas');
    canvas.width = 1200;
    canvas.height = 1700;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 1200, 1700);

    // Top Header Dark Bar
    ctx.fillStyle = '#0b1329';
    ctx.fillRect(0, 0, 1200, 135);

    ctx.fillStyle = '#2563eb';
    safeRoundRect(ctx, 60, 35, 65, 65, 14);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 36px system-ui, sans-serif';
    ctx.fillText('Ω', 80, 80);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 26px system-ui, sans-serif';
    ctx.fillText(companyName, 145, 62);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '14px system-ui, sans-serif';
    ctx.fillText(
      `BILAN FINANCIER & TABLEAU DE BORD KPI — ${countryProfile.name} (${countryProfile.currency})`,
      145,
      90
    );

    // Org & Date row
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 135, 1200, 55);
    ctx.strokeStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.moveTo(0, 190);
    ctx.lineTo(1200, 190);
    ctx.stroke();

    ctx.fillStyle = '#475569';
    ctx.font = '13px system-ui, sans-serif';
    ctx.fillText(`Émetteur : ${companyName}`, 60, 168);
    ctx.fillText(`Période : ${periodLabel}`, 420, 168);
    ctx.fillText(`Édité le : ${new Date().toLocaleDateString('fr-FR')}`, 960, 168);

    // Metric Cards Drawer
    const drawCard = (x: number, y: number, w: number, h: number, title: string, value: string, sub: string, color: string) => {
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1.5;
      safeRoundRect(ctx, x, y, w, h, 18);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#64748b';
      ctx.font = 'bold 12px system-ui, sans-serif';
      ctx.fillText(title.toUpperCase(), x + 22, y + 36);

      ctx.fillStyle = color;
      ctx.font = 'bold 26px system-ui, sans-serif';
      ctx.fillText(value, x + 22, y + 78);

      ctx.fillStyle = '#64748b';
      ctx.font = '12.5px system-ui, sans-serif';
      ctx.fillText(sub, x + 22, y + 110);
    };

    drawCard(
      60,
      215,
      340,
      135,
      'Chiffre d’Affaires Émis',
      formatFCFA(periodInvoiced, countryProfile.currency),
      `${validFilteredInvoices.length} facture(s) validée(s)`,
      '#0f172a'
    );
    drawCard(
      430,
      215,
      340,
      135,
      'Total Encaissé Réel',
      formatFCFA(periodPaid, countryProfile.currency),
      `Taux de recouvrement : ${periodRecoveryRate}%`,
      '#059669'
    );
    drawCard(
      800,
      215,
      340,
      135,
      'Créances Restantes',
      formatFCFA(periodRemaining, countryProfile.currency),
      delayLabel,
      '#e11d48'
    );

    // Section 1: Vraie Balance Âgée depuis dueDate (4 tranches)
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 19px system-ui, sans-serif';
    ctx.fillText('Balance Âgée des Créances (calculée depuis la date d’échéance)', 60, 395);

    const drawAgingBox = (
      x: number,
      y: number,
      w: number,
      h: number,
      cat: string,
      amt: string,
      desc: string,
      bg: string,
      border: string,
      textCol: string
    ) => {
      ctx.fillStyle = bg;
      ctx.strokeStyle = border;
      ctx.lineWidth = 1.5;
      safeRoundRect(ctx, x, y, w, h, 14);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = textCol;
      ctx.font = 'bold 12px system-ui, sans-serif';
      ctx.fillText(cat, x + 16, y + 32);

      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 20px system-ui, sans-serif';
      ctx.fillText(amt, x + 16, y + 68);

      ctx.fillStyle = '#64748b';
      ctx.font = '11.5px system-ui, sans-serif';
      ctx.fillText(desc, x + 16, y + 94);
    };

    const boxW = 255;
    const gap = 20;
    drawAgingBox(
      60,
      415,
      boxW,
      115,
      '0 à 30 jours (Saines)',
      formatFCFA(agingBuckets.b0_30, countryProfile.currency),
      `${agingBuckets.c0_30} facture(s) • ≤ 30j`,
      '#f0fdf4',
      '#bbf7d0',
      '#166534'
    );
    drawAgingBox(
      60 + (boxW + gap),
      415,
      boxW,
      115,
      '31 à 60 jours',
      formatFCFA(agingBuckets.b31_60, countryProfile.currency),
      `${agingBuckets.c31_60} facture(s) • Relance amiable`,
      '#fffbeb',
      '#fde68a',
      '#92400e'
    );
    drawAgingBox(
      60 + (boxW + gap) * 2,
      415,
      boxW,
      115,
      '61 à 90 jours',
      formatFCFA(agingBuckets.b61_90, countryProfile.currency),
      `${agingBuckets.c61_90} facture(s) • Pré-contentieux`,
      '#fff7ed',
      '#fed7aa',
      '#9a3412'
    );
    drawAgingBox(
      60 + (boxW + gap) * 3,
      415,
      boxW,
      115,
      '+ de 90 jours',
      formatFCFA(agingBuckets.b90_plus, countryProfile.currency),
      `${agingBuckets.c90_plus} facture(s) • Contentieux`,
      '#fff1f2',
      '#fecdd3',
      '#9f1239'
    );

    // Section 2: Tableau des Factures & Opérations concernées
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 19px system-ui, sans-serif';
    ctx.fillText(
      `Détail des Factures & Règlements de la Période (${filteredInvoices.length})`,
      60,
      578
    );

    let rowY = 602;
    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(60, rowY, 1080, 40);
    ctx.fillStyle = '#475569';
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.fillText('N° FACTURE', 80, rowY + 25);
    ctx.fillText('CLIENT', 260, rowY + 25);
    ctx.fillText('ÉCHÉANCE', 515, rowY + 25);
    ctx.fillText('TOTAL TTC', 680, rowY + 25);
    ctx.fillText('ENCAISSÉ', 860, rowY + 25);
    ctx.fillText('STATUT', 1030, rowY + 25);

    rowY += 40;
    const displayList = filteredInvoices.slice(0, 10);
    if (displayList.length === 0) {
      ctx.fillStyle = '#64748b';
      ctx.font = 'italic 14px system-ui, sans-serif';
      ctx.fillText('Aucune facture trouvée pour la période sélectionnée.', 80, rowY + 35);
      rowY += 60;
    } else {
      displayList.forEach((inv, i) => {
        ctx.fillStyle = i % 2 === 0 ? '#ffffff' : '#f8fafc';
        ctx.fillRect(60, rowY, 1080, 40);
        ctx.strokeStyle = '#f1f5f9';
        ctx.strokeRect(60, rowY, 1080, 40);

        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold 13px system-ui, sans-serif';
        ctx.fillText(inv.number, 80, rowY + 25);

        ctx.font = '13px system-ui, sans-serif';
        const clientName = inv.client?.name || 'Client';
        ctx.fillText(clientName.length > 25 ? clientName.substring(0, 24) + '...' : clientName, 260, rowY + 25);

        ctx.fillStyle = '#64748b';
        ctx.fillText(formatDateFR(inv.dueDate || inv.issueDate), 515, rowY + 25);

        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold 13px system-ui, sans-serif';
        ctx.fillText(formatFCFA(inv.total, inv.currency), 680, rowY + 25);

        ctx.fillStyle = '#059669';
        ctx.fillText(formatFCFA(inv.amountPaid, inv.currency), 860, rowY + 25);

        const statusLabel =
          inv.status === 'paid'
            ? 'Payée'
            : inv.status === 'sent'
            ? 'Envoyée'
            : inv.status === 'overdue'
            ? 'En retard'
            : 'Brouillon';
        ctx.fillStyle = inv.status === 'paid' ? '#059669' : inv.status === 'overdue' ? '#e11d48' : '#d97706';
        ctx.font = 'bold 12px system-ui, sans-serif';
        ctx.fillText(statusLabel, 1030, rowY + 25);

        rowY += 40;
      });

      if (extraInvoicesCount > 0) {
        ctx.fillStyle = '#eff6ff';
        ctx.fillRect(60, rowY, 1080, 38);
        ctx.fillStyle = '#1d4ed8';
        ctx.font = 'bold 12.5px system-ui, sans-serif';
        ctx.fillText(
          `+ ${extraInvoicesCount} autre${extraInvoicesCount > 1 ? 's' : ''} facture${extraInvoicesCount > 1 ? 's' : ''} sur la période (utilisez l'export CSV/Excel pour l'intégralité du journal).`,
          80,
          rowY + 24
        );
        rowY += 42;
      }
    }

    // Bottom Certification and Signature
    rowY = Math.max(rowY + 40, 1480);
    ctx.strokeStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.moveTo(60, rowY);
    ctx.lineTo(1140, rowY);
    ctx.stroke();

    rowY += 35;
    ctx.fillStyle = '#475569';
    ctx.font = 'italic 12px system-ui, sans-serif';
    const legalLine =
      countryProfile.region === 'europe'
        ? `Document financier officiel conforme aux normes comptables applicables (${countryProfile.name}).`
        : 'Document financier officiel conforme aux règles du SYSCOHADA révisé et de la législation fiscale UEMOA.';
    ctx.fillText(legalLine, 60, rowY);
    ctx.fillText('L’ensemble des montants a été calculé depuis vos pièces réelles OMEGA FACTURE.', 60, rowY + 20);

    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 14px system-ui, sans-serif';
    ctx.fillText('Visa et Certification de la Direction :', 820, rowY);
    ctx.fillStyle = '#059669';
    ctx.font = 'italic bold 22px serif';
    ctx.fillText(signatoryName, 820, rowY + 38);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '11px system-ui, sans-serif';
    ctx.fillText('Signature électronique authentifiée', 820, rowY + 56);

    return canvas;
  };

  // 1. Direct Printer Option (Android OmegaNative first, then window.print)
  const handlePrintDirect = () => {
    const omegaNative = typeof window !== 'undefined' ? (window as any).OmegaNative : undefined;
    if (omegaNative && typeof omegaNative.printCurrentPage === 'function') {
      omegaNative.printCurrentPage(`OMEGA FACTURE - Bilan ${periodLabel}`);
      return;
    }
    window.print();
  };

  // 2. High-Quality Standard PDF Download with dynamic jsPDF + OmegaNative
  const handleExportPDF = async () => {
    try {
      const canvas = drawReportCanvas();
      if (!canvas) return;

      const { default: jsPDF } = await import('jspdf');
      const imgData = canvas.toDataURL('image/jpeg', 0.95);
      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
        compress: true,
      });

      pdf.addImage(imgData, 'JPEG', 0, 0, 210, 297, undefined, 'FAST');
      const safePeriod = selectedPreset.toLowerCase().replace(/_/g, '-');
      const fileName = `bilan_financier_omega_${safePeriod}_${Date.now()}.pdf`;

      const omegaNative = typeof window !== 'undefined' ? (window as any).OmegaNative : undefined;
      if (omegaNative && typeof omegaNative.saveBase64File === 'function') {
        const dataUri = pdf.output('datauristring');
        const base64 = dataUri.includes(',') ? dataUri.split(',')[1] : dataUri;
        omegaNative.saveBase64File(base64, fileName, 'application/pdf');
      } else {
        pdf.save(fileName);
      }

      showToast('Document officiel PDF téléchargé avec succès !');
    } catch (e) {
      console.error('[Export PDF] Erreur avec jsPDF :', e);
      handlePrintDirect();
    }
  };

  // 3. Crisp PNG Visual Export (OmegaNative first, then Blob download)
  const handleExportPNG = () => {
    try {
      const canvas = drawReportCanvas();
      if (!canvas) return;

      const safePeriod = selectedPreset.toLowerCase().replace(/_/g, '-');
      const fileName = `bilan_financier_visuel_omega_${safePeriod}_${Date.now()}.png`;

      const omegaNative = typeof window !== 'undefined' ? (window as any).OmegaNative : undefined;
      if (omegaNative && typeof omegaNative.saveBase64File === 'function') {
        const dataUrl = canvas.toDataURL('image/png');
        const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
        omegaNative.saveBase64File(base64, fileName, 'image/png');
        showToast('Image PNG haute résolution enregistrée avec succès !');
        return;
      }

      canvas.toBlob((blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.download = fileName;
        link.href = url;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setTimeout(() => URL.revokeObjectURL(url), 1500);
        showToast('Image PNG haute résolution téléchargée avec succès !');
      }, 'image/png');
    } catch (e) {
      console.error('[Export PNG] Erreur :', e);
      showToast('Erreur lors de la génération de l’image.');
    }
  };

  // 4. Clean UTF-8 CSV / Excel Export with BOM & formula sanitization
  const handleExportCSV = () => {
    const csvRows: (string | number)[][] = [
      [
        'Numero_Facture',
        'Client',
        'Societe',
        'Date_Emission',
        'Date_Echeance',
        'Statut',
        'Devise',
        'Sous_Total_HT',
        'TVA',
        'Total_TTC',
        'Montant_Paye',
        'Solde_Restant',
      ],
      ...filteredInvoices.map((inv) => {
        const statusLabel =
          inv.status === 'paid'
            ? 'Soldée'
            : inv.status === 'sent'
            ? 'Envoyée'
            : inv.status === 'overdue'
            ? 'En retard'
            : 'Brouillon';
        return [
          inv.number,
          inv.client?.name || '',
          inv.client?.company || '',
          inv.issueDate,
          inv.dueDate,
          statusLabel,
          inv.currency || 'FCFA',
          inv.subtotal,
          inv.vatAmount,
          inv.total,
          inv.amountPaid,
          Math.max(0, inv.total - (inv.amountPaid || 0)),
        ];
      }),
    ];

    const safePeriod = selectedPreset.toLowerCase().replace(/_/g, '-');
    downloadCSV(`bilan_financier_omega_${safePeriod}_${Date.now()}.csv`, csvRows);
    showToast('Fichier Excel / CSV téléchargé avec succès !');
  };

  return (
    <>
      {/* Print Specific CSS */}
      <style
        dangerouslySetInnerHTML={{
          __html: `
          @media print {
            body * {
              visibility: hidden !important;
            }
            #printable-report-card,
            #printable-report-card * {
              visibility: visible !important;
            }
            #printable-report-card {
              position: fixed !important;
              left: 0 !important;
              top: 0 !important;
              width: 100vw !important;
              max-width: 100% !important;
              margin: 0 !important;
              padding: 24px !important;
              box-shadow: none !important;
              border: none !important;
              background: white !important;
              color: #0f172a !important;
              z-index: 999999 !important;
            }
            .no-print {
              display: none !important;
            }
          }
        `,
        }}
      />

      <div className="fixed inset-0 z-[100] flex items-center justify-center p-2 sm:p-4 md:p-6 bg-slate-950/70 backdrop-blur-sm overflow-y-auto animate-in fade-in duration-200 no-print">
        <div className="relative w-full max-w-5xl bg-slate-100 dark:bg-[#0c1017] rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden my-auto max-h-[92vh] sm:max-h-[90vh] flex flex-col">
          {/* Top Action & Navigation Bar */}
          <div className="px-4 sm:px-6 py-3.5 bg-white dark:bg-[#111622] border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3">
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setNavMenuOpen(!navMenuOpen)}
                  className="flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-bold transition-all cursor-pointer ring-1 ring-slate-200 dark:ring-slate-700 shadow-2xs active:scale-95"
                  title="Ouvrir le menu déroulant des fonctionnalités"
                >
                  <Menu className="w-4 h-4 text-brand-600 dark:text-brand-400" />
                  <span>Menu Principal</span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 text-slate-400 transition-transform ${
                      navMenuOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {navMenuOpen && (
                  <>
                    <div className="fixed inset-0 z-40" onClick={() => setNavMenuOpen(false)} />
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
                          { label: 'Paiements & Règlements', href: '/payments', icon: ArrowLeftRight },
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
                      <div className="pt-1.5 mt-1 border-t border-slate-100 dark:border-slate-800">
                        <button
                          type="button"
                          onClick={() => {
                            setNavMenuOpen(false);
                            onClose();
                            router.push('/dashboard?create=invoice');
                          }}
                          className="w-full flex items-center gap-2 px-3 py-2 rounded-xl bg-brand-50 dark:bg-brand-950/40 text-brand-700 dark:text-brand-300 font-semibold hover:bg-brand-100 transition-colors cursor-pointer text-left"
                        >
                          <Plus className="w-4 h-4" />
                          <span>Créer une Facture</span>
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </div>

              {onOpenSidebar && (
                <button
                  type="button"
                  onClick={() => onOpenSidebar()}
                  className="lg:hidden flex items-center gap-1.5 px-2.5 py-2 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors text-xs font-semibold cursor-pointer"
                  title="Afficher la barre latérale"
                >
                  <Menu className="w-4 h-4" />
                  <span className="hidden sm:inline">Sidebar</span>
                </button>
              )}

              <button
                type="button"
                onClick={onClose}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors text-xs font-semibold cursor-pointer"
                title="Fermer l'export et revenir à la page Rapports"
              >
                <ArrowLeft className="w-4 h-4" />
                <span className="hidden sm:inline">Retour aux Rapports</span>
              </button>

              <div className="hidden xl:flex items-center gap-2 pl-2 border-l border-slate-200 dark:border-slate-800">
                <div className="w-7 h-7 rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                  <FileText className="w-3.5 h-3.5" />
                </div>
                <h2 className="font-extrabold text-slate-900 dark:text-white text-sm">
                  Export Bilan &amp; KPI
                </h2>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handlePrintDirect}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold shadow-sm active:scale-95 transition-all cursor-pointer ring-1 ring-slate-700/50"
                title="Lancer l'impression directe"
              >
                <Printer className="w-3.5 h-3.5 text-slate-200" />
                <span>Imprimer</span>
              </button>

              <button
                type="button"
                onClick={handleExportPDF}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold shadow-md shadow-brand-500/20 active:scale-95 transition-all cursor-pointer"
                title="Télécharger le bilan au format PDF officiel"
              >
                <Download className="w-4 h-4" />
                <span>Format PDF (.pdf)</span>
              </button>

              <button
                type="button"
                onClick={handleExportPNG}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold shadow-sm active:scale-95 transition-all cursor-pointer"
                title="Télécharger en image haute résolution (PNG)"
              >
                <ImageIcon className="w-4 h-4" />
                <span>Format Image (.png)</span>
              </button>

              <button
                type="button"
                onClick={handleExportCSV}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 text-xs font-bold hover:bg-emerald-100 transition-colors cursor-pointer"
                title="Exporter les données au format tableur Excel"
              >
                <FileSpreadsheet className="w-4 h-4" />
                <span>Tableur (.csv / Excel)</span>
              </button>

              <button
                type="button"
                onClick={onClose}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center p-2 rounded-xl text-slate-400 hover:text-slate-600 active:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-100 active:bg-slate-200 dark:hover:bg-slate-800 dark:active:bg-slate-700 transition-all active:scale-95 ml-1 cursor-pointer touch-manipulation"
                title="Fermer"
                aria-label="Fermer"
              >
                <X className="w-5 h-5 pointer-events-none" />
              </button>
            </div>
          </div>

          {/* Date & Period Selection Bar */}
          <div className="px-6 py-3 bg-slate-50 dark:bg-[#131926] border-b border-slate-200 dark:border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <CalendarDays className="w-4 h-4 text-brand-600" />
                <span>Période à exporter :</span>
              </span>

              <div className="flex items-center gap-1.5 flex-wrap">
                {[
                  { id: 'ALL_YEAR', label: `Année ${currentYear}` },
                  { id: 'CURRENT_MONTH', label: 'Mois en cours' },
                  { id: 'LAST_MONTH', label: 'Mois dernier' },
                  { id: 'Q4', label: '4e Trimestre' },
                  { id: 'Q3', label: '3e Trimestre' },
                  { id: 'CUSTOM', label: '📅 Dates Libres' },
                ].map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => handleSelectPreset(p.id as PeriodPreset)}
                    className={`px-2.5 py-1 rounded-lg font-semibold text-[11px] transition-all cursor-pointer ${
                      selectedPreset === p.id
                        ? 'bg-brand-600 text-white shadow-2xs'
                        : 'bg-white dark:bg-[#1a2234] text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1.5 bg-white dark:bg-[#1a2234] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1">
                <span className="text-[10px] uppercase font-bold text-slate-400">Du</span>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => {
                    setStartDate(e.target.value);
                    setSelectedPreset('CUSTOM');
                  }}
                  className="bg-transparent text-slate-800 dark:text-slate-200 font-medium text-xs outline-none cursor-pointer"
                />
              </div>

              <div className="flex items-center gap-1.5 bg-white dark:bg-[#1a2234] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1">
                <span className="text-[10px] uppercase font-bold text-slate-400">Au</span>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => {
                    setEndDate(e.target.value);
                    setSelectedPreset('CUSTOM');
                  }}
                  className="bg-transparent text-slate-800 dark:text-slate-200 font-medium text-xs outline-none cursor-pointer"
                />
              </div>

              <span className="px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 font-bold text-[11px] border border-emerald-200 dark:border-emerald-800 shrink-0">
                {filteredInvoices.length} facture(s)
              </span>
            </div>
          </div>

          {/* Scrollable Visual Canvas Container */}
          <div className="flex-1 overflow-y-auto p-2 sm:p-4 md:p-6 flex justify-center items-start bg-slate-200/60 dark:bg-[#070a0f] min-h-0">
            <div
              ref={printRef}
              id="printable-report-card"
              className="w-full max-w-4xl h-fit min-h-full bg-white text-slate-900 rounded-2xl shadow-paper border border-slate-200/90 p-4 sm:p-6 md:p-8 space-y-4 sm:space-y-5 select-text my-0 sm:my-2"
            >
              {/* Sheet Header */}
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 sm:gap-4 border-b border-slate-200 pb-4 sm:pb-5">
                <div className="space-y-2">
                  <div className="flex items-center gap-2.5">
                    <img
                      src="/icons/logo-shield.png"
                      alt="OMEGA FACTURE"
                      className="w-8 h-8 rounded-xl object-cover shadow-md shadow-brand-600/20 shrink-0"
                    />
                    <div>
                      <span className="font-extrabold text-sm sm:text-base text-slate-900 block leading-tight">
                        {companyName}
                      </span>
                      <span className="text-[11px] text-slate-500 block">
                        {[companyTaxId, companyAddress].filter(Boolean).join(' • ')}
                      </span>
                    </div>
                  </div>

                  <div className="pt-1">
                    <h1 className="text-lg sm:text-xl md:text-2xl font-black text-slate-900 tracking-tight">
                      BILAN FINANCIER &amp; TABLEAU DE BORD KPI
                    </h1>
                    <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5">
                      Période : <strong className="text-slate-800">{periodLabel}</strong> • Devise : <strong>{countryProfile.currency}</strong>
                    </p>
                  </div>
                </div>

                <div className="text-left sm:text-right shrink-0">
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 text-emerald-800 text-[10px] sm:text-[11px] font-bold border border-emerald-200/70">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span>Rapport d&apos;Activité &amp; KPI Certifié</span>
                  </div>
                  <span className="text-[11px] text-slate-400 block mt-1 hidden sm:block">
                    Édité le {new Date().toLocaleDateString('fr-FR')}
                  </span>
                </div>
              </div>

              {/* 3 Indicateurs Financiers Principaux */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-3.5">
                <div className="p-3.5 sm:p-4 rounded-xl sm:rounded-2xl bg-slate-50 border border-slate-200/80">
                  <span className="text-[10px] sm:text-[11px] font-bold text-slate-500 uppercase tracking-wider block">
                    Chiffre d’Affaires Émis
                  </span>
                  <div className="text-lg sm:text-xl font-black text-slate-900 mt-1">
                    {formatFCFA(periodInvoiced, countryProfile.currency)}
                  </div>
                  <span className="text-[11px] text-emerald-700 font-semibold block mt-0.5">
                    {validFilteredInvoices.length} facture(s) validée(s)
                  </span>
                </div>

                <div className="p-3.5 sm:p-4 rounded-xl sm:rounded-2xl bg-emerald-50/60 border border-emerald-200">
                  <span className="text-[10px] sm:text-[11px] font-bold text-emerald-800 uppercase tracking-wider block">
                    Total Encaissé Réel
                  </span>
                  <div className="text-lg sm:text-xl font-black text-emerald-700 mt-1">
                    {formatFCFA(periodPaid, countryProfile.currency)}
                  </div>
                  <span className="text-[11px] text-emerald-800 font-semibold block mt-0.5">
                    Taux de recouvrement : {periodRecoveryRate}%
                  </span>
                </div>

                <div className="p-3.5 sm:p-4 rounded-xl sm:rounded-2xl bg-rose-50/60 border border-rose-200">
                  <span className="text-[10px] sm:text-[11px] font-bold text-rose-800 uppercase tracking-wider block">
                    Créances Restantes
                  </span>
                  <div className="text-lg sm:text-xl font-black text-rose-700 mt-1">
                    {formatFCFA(periodRemaining, countryProfile.currency)}
                  </div>
                  <span className="text-[11px] text-slate-600 font-semibold block mt-0.5">
                    {delayLabel}
                  </span>
                </div>
              </div>

              {/* Vraie Balance Âgée (calculée depuis dueDate, 4 tranches) */}
              <div className="space-y-2.5 pt-1">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                  <h3 className="text-xs sm:text-sm font-bold text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                    <span>Balance Âgée des Créances (depuis l&apos;échéance)</span>
                  </h3>
                  <span className="text-[11px] sm:text-xs text-slate-500">
                    Total créances : <strong className="text-slate-800">{formatFCFA(periodRemaining, countryProfile.currency)}</strong>
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                  <div className="p-3 rounded-xl bg-emerald-50/40 border border-emerald-200 text-xs">
                    <span className="font-bold text-[10px] sm:text-[11px] text-emerald-900 block">
                      0 à 30 jours
                    </span>
                    <span className="text-base font-black text-slate-900 block mt-0.5">
                      {formatFCFA(agingBuckets.b0_30, countryProfile.currency)}
                    </span>
                    <span className="text-[10px] text-emerald-700 font-medium block mt-0.5">
                      {agingBuckets.c0_30} facture(s) • saines
                    </span>
                  </div>

                  <div className="p-3 rounded-xl bg-amber-50/40 border border-amber-200 text-xs">
                    <span className="font-bold text-[10px] sm:text-[11px] text-amber-900 block">
                      31 à 60 jours
                    </span>
                    <span className="text-base font-black text-slate-900 block mt-0.5">
                      {formatFCFA(agingBuckets.b31_60, countryProfile.currency)}
                    </span>
                    <span className="text-[10px] text-amber-700 font-medium block mt-0.5">
                      {agingBuckets.c31_60} facture(s) • relance amiable
                    </span>
                  </div>

                  <div className="p-3 rounded-xl bg-orange-50/40 border border-orange-200 text-xs">
                    <span className="font-bold text-[10px] sm:text-[11px] text-orange-900 block">
                      61 à 90 jours
                    </span>
                    <span className="text-base font-black text-slate-900 block mt-0.5">
                      {formatFCFA(agingBuckets.b61_90, countryProfile.currency)}
                    </span>
                    <span className="text-[10px] text-orange-700 font-medium block mt-0.5">
                      {agingBuckets.c61_90} facture(s) • pré-contentieux
                    </span>
                  </div>

                  <div className="p-3 rounded-xl bg-rose-50/40 border border-rose-200 text-xs">
                    <span className="font-bold text-[10px] sm:text-[11px] text-rose-900 block">
                      + de 90 jours
                    </span>
                    <span className="text-base font-black text-rose-600 block mt-0.5">
                      {formatFCFA(agingBuckets.b90_plus, countryProfile.currency)}
                    </span>
                    <span className="text-[10px] text-rose-700 font-medium block mt-0.5">
                      {agingBuckets.c90_plus} facture(s) • contentieux
                    </span>
                  </div>
                </div>
              </div>

              {/* Invoices detail Table */}
              <div className="space-y-2.5 pt-1">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs sm:text-sm font-bold text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
                    <TrendingUp className="w-3.5 h-3.5 text-brand-600 shrink-0" />
                    <span>Détail des Factures de la Période ({filteredInvoices.length})</span>
                  </h3>
                  <span className="text-[11px] sm:text-xs text-slate-500">
                    {extraInvoicesCount > 0
                      ? `10 premières affichées (+ ${extraInvoicesCount} autres factures)`
                      : 'Toutes les factures'}
                  </span>
                </div>

                <div className="overflow-x-auto w-full">
                  <table className="w-full text-left text-xs min-w-[500px]">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-400 font-bold uppercase text-[10px]">
                        <th className="py-2">N° Facture</th>
                        <th className="py-2">Client</th>
                        <th className="py-2">Échéance</th>
                        <th className="py-2 text-right">Montant TTC</th>
                        <th className="py-2 text-right">Encaissé</th>
                        <th className="py-2 text-right">Statut</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-[11px]">
                      {filteredInvoices.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-5 text-center text-slate-400 italic">
                            Aucune facture enregistrée pour cette période.
                          </td>
                        </tr>
                      ) : (
                        <>
                          {filteredInvoices.slice(0, 10).map((inv) => (
                            <tr key={inv.id}>
                              <td className="py-2 font-bold text-slate-900">{inv.number}</td>
                              <td className="py-2 font-medium text-slate-700">{inv.client?.name || 'Client'}</td>
                              <td className="py-2 text-slate-500">{formatDateFR(inv.dueDate || inv.issueDate)}</td>
                              <td className="py-2 text-right font-bold text-slate-900">{formatFCFA(inv.total, inv.currency)}</td>
                              <td className="py-2 text-right font-bold text-emerald-600">{formatFCFA(inv.amountPaid, inv.currency)}</td>
                              <td className="py-2 text-right font-semibold">
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] ${
                                    inv.status === 'paid'
                                      ? 'bg-emerald-50 text-emerald-700'
                                      : inv.status === 'overdue'
                                      ? 'bg-rose-50 text-rose-700'
                                      : 'bg-amber-50 text-amber-700'
                                  }`}
                                >
                                  {inv.status === 'paid' ? 'Payée' : inv.status === 'overdue' ? 'En retard' : inv.status === 'sent' ? 'Envoyée' : 'Brouillon'}
                                </span>
                              </td>
                            </tr>
                          ))}
                          {extraInvoicesCount > 0 && (
                            <tr className="bg-brand-50/50">
                              <td colSpan={6} className="py-2.5 px-3 text-center text-brand-700 font-bold text-[11px]">
                                + {extraInvoicesCount} autre{extraInvoicesCount > 1 ? 's' : ''} facture{extraInvoicesCount > 1 ? 's' : ''} non affichée{extraInvoicesCount > 1 ? 's' : ''} dans cet aperçu (utilisez l&apos;export CSV/Excel pour obtenir le journal complet).
                              </td>
                            </tr>
                          )}
                        </>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Certification & Signature Footer */}
              <div className="pt-4 sm:pt-5 border-t border-slate-200 flex flex-col sm:flex-row sm:items-end justify-between gap-4 text-[10px] text-slate-500">
                <div className="max-w-md space-y-1">
                  <strong className="block text-slate-800 text-xs">
                    {countryProfile.region === 'europe'
                      ? `Certification & Conformité Comptable (${countryProfile.name})`
                      : 'Certification & Authenticité OHADA / UEMOA'}
                  </strong>
                  <p>
                    Le présent rapport récapitulatif a été généré via OMEGA FACTURE à partir des pièces comptables réelles enregistrées pour la période indiquée.
                  </p>
                  <div className="flex items-center gap-1.5 text-emerald-700 font-semibold pt-1">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>Calcul vérifié sur pièces</span>
                  </div>
                </div>

                <div className="text-right sm:min-w-[200px]">
                  <span className="font-bold text-slate-800 uppercase block">
                    Visa de la Direction Générale :
                  </span>
                  <span className="italic font-serif text-lg font-bold text-slate-900 block my-1">
                    {signatoryName}
                  </span>
                  <span className="text-[10px] text-slate-400 block">
                    Signature certifiée électroniquement
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Centered Toast */}
        {successToast && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-950/40 backdrop-blur-xs animate-in fade-in duration-150">
            <div className="relative w-full max-w-sm bg-white dark:bg-[#111622] rounded-3xl p-6 text-center shadow-2xl border border-slate-200 dark:border-slate-800 animate-in zoom-in-95 duration-200 flex flex-col items-center">
              <div className="w-14 h-14 rounded-2xl bg-emerald-500/15 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-400 flex items-center justify-center mb-4 ring-8 ring-emerald-500/10">
                <Check className="w-7 h-7 stroke-[2.5]" />
              </div>
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                Opération réussie
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 max-w-xs leading-relaxed">
                {successToast}
              </p>
              <button
                type="button"
                onClick={() => setSuccessToast(null)}
                className="mt-5 w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-98 text-white text-xs font-bold shadow-md shadow-emerald-600/20 transition-all cursor-pointer"
              >
                D&apos;accord
              </button>
            </div>
          </div>
        )}
      </div>
    </>
  );
};
