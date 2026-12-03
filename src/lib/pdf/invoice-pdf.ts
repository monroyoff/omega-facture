import { Invoice } from '@/lib/types';
import { formatFCFA, formatDateFR } from '@/lib/money/format';
import { calculateInvoiceTotals, VatBreakdownItem } from '@/lib/invoice/calc';
import { findUemoaCountry, UemoaCountry } from '@/lib/tax/uemoa-tax';

/**
 * Helper sécurisé pour tracer des rectangles à angles arrondis sur Canvas
 * Fonctionne sur tous les navigateurs même anciens sans risquer d'exception.
 */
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

/**
 * Découpe un texte en plusieurs lignes tenant dans maxWidth pixels.
 */
function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines?: number
): string[] {
  if (!text) return [];
  const paragraphs = text.split(/\r?\n/);
  const lines: string[] = [];

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      lines.push('');
      continue;
    }
    const words = trimmed.split(/\s+/);
    let currentLine = '';

    for (const word of words) {
      const candidate = currentLine ? `${currentLine} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) {
        currentLine = candidate;
      } else {
        if (currentLine) {
          lines.push(currentLine);
          currentLine = word;
        } else {
          // Mot unique plus long que maxWidth : césure propre
          let chunk = word;
          while (chunk.length > 1 && ctx.measureText(chunk + '…').width > maxWidth) {
            chunk = chunk.slice(0, -1);
          }
          lines.push(chunk + '…');
          currentLine = '';
        }
      }
      if (maxLines && lines.length >= maxLines) break;
    }
    if (currentLine && (!maxLines || lines.length < maxLines)) {
      lines.push(currentLine);
    }
    if (maxLines && lines.length >= maxLines) break;
  }

  if (maxLines && lines.length > maxLines) {
    const truncated = lines.slice(0, maxLines);
    const last = truncated[maxLines - 1];
    truncated[maxLines - 1] = last.length > 3 ? `${last.slice(0, -3)}…` : `${last}…`;
    return truncated;
  }

  return lines;
}

export interface GenerateInvoicePDFOptions {
  invoice: Invoice;
  companyName?: string;
  companyAddress?: string;
  companyCountry?: string;
  companyTaxId?: string;
  companyPhone?: string;
  companyEmail?: string;
  signatoryName?: string;
  signatureImage?: string;
}

/**
 * Helper de chargement d'image pour signature électronique
 */
function loadSignatureImg(dataUrl?: string): Promise<HTMLImageElement | null> {
  if (!dataUrl || typeof window === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

/**
 * Détecte le profil fiscal / pays de l'entreprise émettrice sans forcer Cotonou ou UEMOA
 * si l'entreprise est établie en France, en Belgique ou ailleurs.
 */
function resolveCompanyCountry(
  propCountry: string | undefined,
  companyAddress: string,
  currency: string
): UemoaCountry | null {
  if (propCountry && propCountry.trim()) {
    return findUemoaCountry(propCountry);
  }
  const addrLower = (companyAddress || '').toLowerCase();
  if (addrLower.includes('belgique') || addrLower.includes('bruxelles') || addrLower.includes('liège') || addrLower.includes('liege')) {
    return findUemoaCountry('BE');
  }
  if (addrLower.includes('france') || addrLower.includes('paris') || addrLower.includes('lyon') || addrLower.includes('marseille') || addrLower.includes('bordeaux')) {
    return findUemoaCountry('FR');
  }
  if (addrLower.includes('sénégal') || addrLower.includes('senegal') || addrLower.includes('dakar')) {
    return findUemoaCountry('SN');
  }
  if (addrLower.includes('ivoire') || addrLower.includes('abidjan')) {
    return findUemoaCountry('CI');
  }
  if (addrLower.includes('togo') || addrLower.includes('lomé') || addrLower.includes('lome')) {
    return findUemoaCountry('TG');
  }
  if (addrLower.includes('niger') || addrLower.includes('niamey')) {
    return findUemoaCountry('NE');
  }
  if (addrLower.includes('mali') || addrLower.includes('bamako')) {
    return findUemoaCountry('ML');
  }
  if (addrLower.includes('burkina') || addrLower.includes('ouagadougou')) {
    return findUemoaCountry('BF');
  }
  if (addrLower.includes('bissau')) {
    return findUemoaCountry('GW');
  }
  if (addrLower.includes('bénin') || addrLower.includes('benin') || addrLower.includes('cotonou')) {
    return findUemoaCountry('BJ');
  }

  const currUpper = (currency || 'FCFA').toUpperCase();
  if (currUpper === 'EUR' || currUpper === '€') {
    return findUemoaCountry('FR');
  }
  if (currUpper === 'FCFA' || currUpper === 'XOF' || currUpper === 'XAF') {
    return findUemoaCountry('BJ');
  }
  return null;
}

function getShortTaxLabel(country: UemoaCountry | null): string {
  if (!country) return 'N° Fiscal';
  if (country.code === 'FR') return 'SIREN / TVA';
  if (country.code === 'BE') return 'BCE / TVA';
  if (country.code === 'CI') return 'NCC';
  if (country.code === 'SN') return 'NINEA';
  if (country.code === 'BJ' || country.code === 'BF') return 'IFU';
  return 'NIF';
}

/**
 * Générateur officiel de PDF haute résolution Multi-Pages pour Factures et Devis OMEGA FACTURE.
 * - Import dynamique de jsPDF pour alléger le bundle initial.
 * - Pagination multi-pages automatique (zéro débordement sur le pied de page).
 * - Récapitulatif fiscal conforme OHADA / UE : Brut HT -> Remise globale -> Net Commercial HT -> TVA ventilée -> Total TTC.
 * - Support du pont natif Android WebView (window.OmegaNative?.saveBase64File).
 */
export async function generateInvoicePDF({
  invoice,
  companyName: propCompanyName,
  companyAddress: propCompanyAddress,
  companyCountry: propCompanyCountry,
  companyTaxId: propCompanyTaxId,
  companyPhone: propCompanyPhone,
  companyEmail: propCompanyEmail,
  signatoryName: propSignatoryName,
  signatureImage: propSignatureImage,
}: GenerateInvoicePDFOptions): Promise<boolean> {
  const companyName = propCompanyName || invoice.sellerName || 'Mon Entreprise';
  const companyAddress = propCompanyAddress || invoice.sellerAddress || propCompanyCountry || '';
  const companyTaxId = propCompanyTaxId || invoice.sellerTaxId || '';
  const companyPhone = propCompanyPhone || invoice.sellerPhone || '';
  const companyEmail = propCompanyEmail || invoice.sellerEmail || '';
  const signatoryName =
    propSignatoryName || invoice.signatoryName || invoice.sellerName || companyName || 'La Direction';
  const signatureImage = propSignatureImage || invoice.signatureImage;

  const docCurrency = invoice.currency === 'XOF' ? 'FCFA' : invoice.currency || 'FCFA';
  const resolvedCountry = resolveCompanyCountry(propCompanyCountry, companyAddress, docCurrency);
  const isEurope = resolvedCountry?.region === 'europe' || docCurrency.toUpperCase() === 'EUR';
  const isUemoa = resolvedCountry?.region === 'uemoa';
  const taxIdLabel = getShortTaxLabel(resolvedCountry);

  const isQuote = invoice.documentKind === 'quote' || invoice.number.startsWith('DEV-');
  const docTitle = isQuote ? 'DEVIS ESTIMATIF' : 'FACTURE OFFICIELLE';
  const accentColor = isQuote ? '#7c3aed' : '#2563eb';
  const accentLight = isQuote ? '#d8b4fe' : '#93c5fd';
  const accentBorder = isQuote ? '#ddd6fe' : '#bfdbfe';

  // Pré-charger la signature électronique & jsPDF dynamiquement en parallèle
  const [sigImg, { default: jsPDF }] = await Promise.all([
    loadSignatureImg(signatureImage),
    import('jspdf'),
  ]);

  const PAGE_W = 1240;
  const PAGE_H = 1754;
  const CONTENT_MAX_Y = 1580; // Réserve pour pied de page / pagination

  const pages: { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D }[] = [];

  const createPage = (isFirstPage: boolean) => {
    const canvas = document.createElement('canvas');
    canvas.width = PAGE_W;
    canvas.height = PAGE_H;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Impossible d’initialiser le contexte Canvas 2D.');
    }

    // Fond blanc immaculé
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, PAGE_W, PAGE_H);

    if (!isFirstPage) {
      // En-tête compact de continuation (pages 2+)
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, PAGE_W, 92);

      ctx.fillStyle = accentColor;
      safeRoundRect(ctx, 60, 20, 52, 52, 12);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 30px system-ui, -apple-system, sans-serif';
      ctx.fillText('Ω', 74, 57);

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 20px system-ui, -apple-system, sans-serif';
      ctx.fillText(companyName, 128, 46);

      ctx.fillStyle = '#94a3b8';
      ctx.font = '12px system-ui, -apple-system, sans-serif';
      ctx.fillText(`${docTitle} — Suite des prestations`, 128, 68);

      ctx.textAlign = 'right';
      ctx.fillStyle = accentLight;
      ctx.font = 'bold 16px monospace';
      ctx.fillText(`N° ${invoice.number}`, 1180, 54);
      ctx.textAlign = 'left';
    }

    const entry = { canvas, ctx };
    pages.push(entry);
    return entry;
  };

  const drawTableHeader = (ctx: CanvasRenderingContext2D, y: number) => {
    ctx.fillStyle = '#0f172a';
    safeRoundRect(ctx, 60, y, 1120, 42, 10);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.fillText('DESCRIPTION DES PRESTATIONS / PRODUITS', 80, y + 26);
    ctx.fillText('QTÉ', 640, y + 26);
    ctx.fillText('PRIX UNIT. HT', 725, y + 26);
    ctx.fillText('REM.', 895, y + 26);
    ctx.fillText('TVA', 975, y + 26);
    ctx.textAlign = 'right';
    ctx.fillText('TOTAL HT', 1160, y + 26);
    ctx.textAlign = 'left';
    return y + 46;
  };

  // ==================== PAGE 1 : HEADER INSTITUTIONNEL ====================
  let current = createPage(true);
  let ctx = current.ctx;

  // Barre supérieure institutionnelle
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, PAGE_W, 140);

  // Logo Ω
  ctx.fillStyle = accentColor;
  safeRoundRect(ctx, 60, 35, 70, 70, 16);
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 40px system-ui, -apple-system, sans-serif';
  ctx.fillText('Ω', 80, 84);

  // Nom entreprise & sous-titre adapté au pays
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 26px system-ui, -apple-system, sans-serif';
  ctx.fillText(companyName, 150, 65);

  const headerSubtitle = isEurope
    ? `Facturation Électronique Certifiée — ${resolvedCountry?.name || 'Europe'} (${docCurrency})`
    : isUemoa
    ? `Système de Facturation & Devis Certifié — ${resolvedCountry?.name || 'Zone UEMOA'} (SYSCOHADA)`
    : 'Système de Facturation & Devis Certifié — OMEGA FACTURE';

  ctx.fillStyle = '#94a3b8';
  ctx.font = '13px system-ui, -apple-system, sans-serif';
  ctx.fillText(headerSubtitle, 150, 92);

  // Bloc Document Type & Numéro à droite du header
  ctx.textAlign = 'right';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 24px system-ui, -apple-system, sans-serif';
  ctx.fillText(docTitle, 1180, 65);

  ctx.fillStyle = accentLight;
  ctx.font = 'bold 16px monospace';
  ctx.fillText(`N° ${invoice.number}`, 1180, 92);
  ctx.textAlign = 'left';

  // Bande métadonnées & statut
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 140, PAGE_W, 50);
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, 190);
  ctx.lineTo(PAGE_W, 190);
  ctx.stroke();

  ctx.fillStyle = '#475569';
  ctx.font = '13px system-ui, sans-serif';
  ctx.fillText(`Date d'émission : ${formatDateFR(invoice.issueDate)}`, 60, 171);
  ctx.fillText(
    `${isQuote ? 'Validité offre' : 'Échéance'} : ${formatDateFR(invoice.dueDate)}`,
    420,
    171
  );

  // Badge de statut
  const statusLabel = isQuote
    ? invoice.status === 'sent'
      ? 'DEVIS ÉMIS'
      : 'BROUILLON'
    : invoice.status === 'paid'
    ? 'RÈGLEMENT SOLDÉ'
    : invoice.status === 'sent'
    ? 'ENVOYÉE / EN ATTENTE'
    : invoice.status === 'overdue'
    ? 'EN RETARD'
    : 'BROUILLON';

  const statusBg =
    invoice.status === 'paid'
      ? '#ecfdf5'
      : invoice.status === 'overdue'
      ? '#fff1f2'
      : '#eff6ff';
  const statusText =
    invoice.status === 'paid'
      ? '#059669'
      : invoice.status === 'overdue'
      ? '#e11d48'
      : '#2563eb';

  ctx.fillStyle = statusBg;
  safeRoundRect(ctx, 960, 150, 220, 30, 8);
  ctx.fill();
  ctx.fillStyle = statusText;
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(statusLabel, 1070, 170);
  ctx.textAlign = 'left';

  // ==================== 2 COLONNES : ÉMETTEUR & DESTINATAIRE ====================
  // Boîte Émetteur
  ctx.fillStyle = '#f8fafc';
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1;
  safeRoundRect(ctx, 60, 215, 530, 170, 14);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#64748b';
  ctx.font = 'bold 11px system-ui, sans-serif';
  ctx.fillText('ÉMETTEUR DU DOCUMENT', 85, 245);

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 16px system-ui, sans-serif';
  ctx.fillText(companyName, 85, 272);

  ctx.fillStyle = '#475569';
  ctx.font = '13px system-ui, sans-serif';
  let emitterY = 298;
  if (companyAddress) {
    const addrLines = wrapCanvasText(ctx, companyAddress, 480, 2);
    for (const line of addrLines) {
      ctx.fillText(line, 85, emitterY);
      emitterY += 20;
    }
  }
  if (companyTaxId) {
    ctx.fillText(`${taxIdLabel} : ${companyTaxId}`, 85, emitterY);
    emitterY += 22;
  }
  const emitterContactParts: string[] = [];
  if (companyEmail) emitterContactParts.push(`Email : ${companyEmail}`);
  if (companyPhone) emitterContactParts.push(`Tél : ${companyPhone}`);
  if (emitterContactParts.length > 0) {
    ctx.fillText(emitterContactParts.join(' — '), 85, emitterY);
  }

  // Boîte Client / Destinataire
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = accentBorder;
  ctx.lineWidth = 1.5;
  safeRoundRect(ctx, 650, 215, 530, 170, 14);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = accentColor;
  ctx.font = 'bold 11px system-ui, sans-serif';
  ctx.fillText(isQuote ? 'DEVIS ÉTABLI POUR' : 'FACTURÉ À', 675, 245);

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 16px system-ui, sans-serif';
  const clientCompany = invoice.client?.company || invoice.client?.name || 'Client';
  ctx.fillText(clientCompany, 675, 272);

  ctx.fillStyle = '#475569';
  ctx.font = '13px system-ui, sans-serif';
  let clientY = 298;
  if (invoice.client?.name) {
    ctx.fillText(`Contact : ${invoice.client.name}`, 675, clientY);
    clientY += 22;
  }
  const clientLoc = [invoice.client?.city, invoice.client?.country].filter(Boolean).join(', ');
  const clientTaxLabel = invoice.client?.country
    ? getShortTaxLabel(findUemoaCountry(invoice.client.country))
    : taxIdLabel;
  const locAndTaxParts: string[] = [];
  if (clientLoc) locAndTaxParts.push(clientLoc);
  if (invoice.client?.taxId) locAndTaxParts.push(`${clientTaxLabel} : ${invoice.client.taxId}`);
  if (locAndTaxParts.length > 0) {
    ctx.fillText(locAndTaxParts.join(' • '), 675, clientY);
    clientY += 22;
  }
  const clientContactParts: string[] = [];
  if (invoice.client?.email) clientContactParts.push(`Email : ${invoice.client.email}`);
  if (invoice.client?.phone) clientContactParts.push(`Tél : ${invoice.client.phone}`);
  if (clientContactParts.length > 0) {
    ctx.fillText(clientContactParts.join(' — '), 675, clientY);
  }

  // ==================== TABLEAU DES ARTICLES (MULTI-PAGES) ====================
  let tableY = drawTableHeader(ctx, 415);

  const items = invoice.items || [];
  items.forEach((item, index) => {
    ctx.font = '13px system-ui, sans-serif';
    const desc = item.description || 'Prestation de services';
    const descLines = wrapCanvasText(ctx, desc, 535, 3);
    const rowHeight = Math.max(44, 22 + descLines.length * 18);

    // Changement de page propre si la ligne dépasse la zone utile
    if (tableY + rowHeight > CONTENT_MAX_Y) {
      current = createPage(false);
      ctx = current.ctx;
      tableY = drawTableHeader(ctx, 118);
    }

    ctx.fillStyle = index % 2 === 0 ? '#ffffff' : '#f8fafc';
    ctx.fillRect(60, tableY, 1120, rowHeight);
    ctx.strokeStyle = '#f1f5f9';
    ctx.lineWidth = 1;
    ctx.strokeRect(60, tableY, 1120, rowHeight);

    // Description multi-lignes
    ctx.fillStyle = '#1e293b';
    ctx.font = '13px system-ui, sans-serif';
    const textStartY = descLines.length === 1 ? tableY + 27 : tableY + 23;
    descLines.forEach((line, lIdx) => {
      ctx.fillText(line, 80, textStartY + lIdx * 18);
    });

    const midY = tableY + Math.round(rowHeight / 2) + 5;

    // Quantité
    ctx.fillStyle = '#475569';
    ctx.font = '13px system-ui, sans-serif';
    ctx.fillText(String(item.quantity), 648, midY);

    // Prix Unitaire
    ctx.fillText(formatFCFA(item.unitPrice, docCurrency), 725, midY);

    // Remise
    ctx.fillStyle = item.discountPct ? '#059669' : '#94a3b8';
    ctx.fillText(item.discountPct ? `${item.discountPct}%` : '-', 895, midY);

    // Taux TVA de la ligne
    const itemVat = item.vatRate ?? 0;
    ctx.fillStyle = '#475569';
    ctx.fillText(`${itemVat}%`, 975, midY);

    // Total Ligne HT
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(formatFCFA(item.total, docCurrency), 1160, midY);
    ctx.textAlign = 'left';

    tableY += rowHeight;
  });

  // ==================== CALCUL FISCAL CONFORME OHADA / UE ====================
  let subtotalHT: number;
  let globalDiscountAmt: number;
  let netHT: number;
  let vatBreakdown: VatBreakdownItem[];
  let totalTTC: number;

  if (items.length > 0) {
    const computed = calculateInvoiceTotals(
      items,
      invoice.discount || 0,
      invoice.amountPaid || 0,
      docCurrency
    );
    subtotalHT = computed.subtotalHT;
    globalDiscountAmt = computed.discountAmount;
    netHT = computed.netHT;
    vatBreakdown = computed.vatBreakdown;
    totalTTC = computed.totalTTC;
  } else {
    subtotalHT = invoice.subtotal || 0;
    globalDiscountAmt = invoice.discount || 0;
    netHT = Math.max(0, subtotalHT - globalDiscountAmt);
    vatBreakdown = invoice.vatAmount > 0 ? [{ rate: 18, base: netHT, vat: invoice.vatAmount }] : [{ rate: 0, base: netHT, vat: 0 }];
    totalTTC = invoice.total || netHT + (invoice.vatAmount || 0);
  }

  // Pré-calcul de la hauteur nécessaire pour le bloc Résumé + Notes + Pied de page Signature
  const summaryLinesCount =
    1 + // Brut HT
    (globalDiscountAmt > 0 ? 2 : 0) + // Remise globale + Net Commercial HT
    Math.max(1, vatBreakdown.length) + // Lignes TVA ventilées par taux
    (!isQuote ? 2 : 0); // Montant encaissé + Solde restant dû

  const summaryBoxHeight = Math.max(255, 36 + summaryLinesCount * 32 + 66 + 18);

  // Pré-mesure des notes utilisateur si présentes
  const trimmedNotes = (invoice.notes || '').trim();
  ctx.font = '12px system-ui, sans-serif';
  const noteLines = trimmedNotes ? wrapCanvasText(ctx, trimmedNotes, 580, 6) : [];
  const leftBoxHeight = Math.max(
    summaryBoxHeight,
    205 + (noteLines.length > 0 ? 38 + noteLines.length * 18 : 0)
  );

  const blockHeight = Math.max(summaryBoxHeight, leftBoxHeight);
  const footerHeight = 195;

  // Vérifier si le bloc Récapitulatif + Pied de page tient sur la page courante
  if (tableY + 28 + blockHeight + 28 + footerHeight > PAGE_H - 20) {
    current = createPage(false);
    ctx = current.ctx;
    tableY = 120;
  } else {
    tableY += 28;
  }

  // ==================== BLOC TOTAL & VENTILATION TVA À DROITE ====================
  const summaryX = 710;
  const summaryW = 470;
  ctx.fillStyle = '#f8fafc';
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1.5;
  safeRoundRect(ctx, summaryX, tableY, summaryW, blockHeight, 16);
  ctx.fill();
  ctx.stroke();

  let sY = tableY + 34;
  const drawSummaryLine = (label: string, value: string, bold = false, color = '#1e293b') => {
    ctx.fillStyle = bold ? '#0f172a' : '#64748b';
    ctx.font = bold ? 'bold 12.5px system-ui, sans-serif' : '12.5px system-ui, sans-serif';
    ctx.fillText(label, summaryX + 22, sY);

    ctx.fillStyle = color;
    ctx.font = bold ? 'bold 14.5px system-ui, sans-serif' : '12.5px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(value, summaryX + summaryW - 22, sY);
    ctx.textAlign = 'left';
    sY += 32;
  };

  // 1. Brut HT
  drawSummaryLine('Brut HT (Sous-total) :', formatFCFA(subtotalHT, docCurrency));

  // 2. Remise globale & Net Commercial HT (si remise)
  if (globalDiscountAmt > 0) {
    drawSummaryLine(
      'Remise globale :',
      `-${formatFCFA(globalDiscountAmt, docCurrency)}`,
      false,
      '#059669'
    );
    drawSummaryLine('Net Commercial HT :', formatFCFA(netHT, docCurrency), true, '#0f172a');
  }

  // 3. TVA ventilée par taux (sur Net Commercial HT)
  if (vatBreakdown.length === 0) {
    drawSummaryLine('TVA (0%) :', formatFCFA(0, docCurrency));
  } else {
    for (const group of vatBreakdown) {
      const label =
        vatBreakdown.length > 1
          ? `TVA ${group.rate}% (base ${formatFCFA(group.base, docCurrency)}) :`
          : `TVA (${group.rate}%) :`;
      drawSummaryLine(label, formatFCFA(group.vat, docCurrency));
    }
  }

  // 4. Bannière Total TTC
  ctx.fillStyle = accentColor;
  safeRoundRect(ctx, summaryX + 15, sY - 10, summaryW - 30, 48, 10);
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 14px system-ui, sans-serif';
  ctx.fillText('TOTAL NET À PAYER TTC :', summaryX + 28, sY + 20);
  ctx.font = 'bold 17px system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(formatFCFA(totalTTC, docCurrency), summaryX + summaryW - 28, sY + 20);
  ctx.textAlign = 'left';
  sY += 58;

  // 5. Acomptes & Solde restant dû pour les factures
  if (!isQuote) {
    const remaining = Math.max(0, totalTTC - (invoice.amountPaid || 0));
    drawSummaryLine(
      'Montant déjà encaissé :',
      formatFCFA(invoice.amountPaid || 0, docCurrency),
      false,
      '#059669'
    );
    drawSummaryLine(
      'Solde Restant Dû :',
      formatFCFA(remaining, docCurrency),
      true,
      remaining > 0 ? '#e11d48' : '#059669'
    );
  }

  // ==================== BLOC MODALITÉS DE PAIEMENT & NOTES À GAUCHE ====================
  const notesX = 60;
  const notesW = 625;
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1.5;
  safeRoundRect(ctx, notesX, tableY, notesW, blockHeight, 16);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 14px system-ui, sans-serif';
  ctx.fillText('MODALITÉS DE RÈGLEMENT & NOTES', notesX + 25, tableY + 34);

  let nY = tableY + 64;
  ctx.fillStyle = '#475569';
  ctx.font = '12px system-ui, sans-serif';
  ctx.fillText('• Modalités de paiement :', notesX + 25, nY);
  nY += 20;

  ctx.fillStyle = '#059669';
  ctx.font = 'bold 12px monospace';
  const paymentMethodLine = isEurope
    ? companyPhone
      ? `Virement bancaire (SEPA / IBAN) ou Carte — Contact : ${companyPhone}`
      : 'Virement bancaire (SEPA / IBAN) ou Carte Bancaire'
    : companyPhone
    ? `Mobile Money (MTN / Moov / Wave / Orange) : ${companyPhone}`
    : 'Mobile Money ou Virement Bancaire direct';
  ctx.fillText(`  ${paymentMethodLine}`, notesX + 25, nY);
  nY += 24;

  ctx.fillStyle = '#475569';
  ctx.font = '12px system-ui, sans-serif';
  ctx.fillText('• Bénéficiaire du règlement :', notesX + 25, nY);
  nY += 20;
  ctx.fillStyle = '#2563eb';
  ctx.font = '12px system-ui, sans-serif';
  ctx.fillText(`  Règlement à l'ordre de : ${companyName}`, notesX + 25, nY);
  nY += 24;

  ctx.fillStyle = '#64748b';
  ctx.font = 'italic 11px system-ui, sans-serif';
  if (isQuote) {
    ctx.fillText(
      'Mention à apposer pour validation : « Bon pour accord et commande », daté et signé.',
      notesX + 25,
      nY
    );
  } else {
    const latePenaltyText = isEurope
      ? 'Pénalités de retard exigibles après échéance + indemnité forfaitaire de recouvrement de 40 € (art. L441-10).'
      : 'Pénalités de retard applicables après échéance : 1,5% par mois. Pas d’escompte pour paiement anticipé.';
    const penaltyLines = wrapCanvasText(ctx, latePenaltyText, notesW - 50, 2);
    for (const pLine of penaltyLines) {
      ctx.fillText(pLine, notesX + 25, nY);
      nY += 16;
    }
  }

  // Affichage des notes / observations spécifiques de la facture
  if (noteLines.length > 0) {
    nY += 14;
    ctx.strokeStyle = '#f1f5f9';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(notesX + 25, nY - 6);
    ctx.lineTo(notesX + notesW - 25, nY - 6);
    ctx.stroke();

    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.fillText('NOTES & OBSERVATIONS :', notesX + 25, nY + 12);
    nY += 30;

    ctx.fillStyle = '#334155';
    ctx.font = '12px system-ui, sans-serif';
    for (const line of noteLines) {
      ctx.fillText(line, notesX + 25, nY);
      nY += 18;
    }
  }

  // ==================== PIED DE PAGE FINAL : CERTIFICATION & SIGNATURE ====================
  const footerY = Math.max(tableY + blockHeight + 30, 1520);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(60, footerY);
  ctx.lineTo(1180, footerY);
  ctx.stroke();

  const legalFooterLine =
    resolvedCountry?.code === 'FR'
      ? 'Facture conforme aux dispositions du Code général des impôts (art. 289) et du Code de commerce — France.'
      : resolvedCountry?.code === 'BE'
      ? 'Facture conforme au Code de la TVA belge et aux directives européennes en vigueur — Belgique.'
      : isUemoa
      ? `Réglementation fiscale et comptable SYSCOHADA / Zone UEMOA${resolvedCountry ? ` (${resolvedCountry.name})` : ''}.`
      : 'Document comptable certifié conforme aux réglementations fiscales en vigueur.';

  ctx.fillStyle = '#64748b';
  ctx.font = 'italic 11px system-ui, sans-serif';
  ctx.fillText(
    'Document financier officiel émis et certifié conforme par le système comptable OMEGA FACTURE.',
    60,
    footerY + 30
  );
  ctx.fillText(legalFooterLine, 60, footerY + 48);

  if (companyAddress) {
    ctx.fillStyle = '#94a3b8';
    ctx.font = '10.5px system-ui, sans-serif';
    ctx.fillText(`${companyName} — ${companyAddress}`, 60, footerY + 70);
  }

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.fillText(`Pour ${companyName} :`, 880, footerY + 26);

  if (sigImg) {
    ctx.drawImage(sigImg, 880, footerY + 32, 180, 48);
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.fillText(signatoryName, 880, footerY + 94);
  } else {
    ctx.fillStyle = accentColor;
    ctx.font = 'italic bold 20px serif';
    ctx.fillText(signatoryName, 880, footerY + 60);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px system-ui, sans-serif';
    ctx.fillText('Signature électronique certifiée', 880, footerY + 82);
  }

  // ==================== NUMÉROTATION DES PAGES SUR TOUTES LES PAGES ====================
  const totalPages = pages.length;
  pages.forEach((p, idx) => {
    const pCtx = p.ctx;
    pCtx.fillStyle = '#94a3b8';
    pCtx.font = '11px system-ui, sans-serif';
    pCtx.textAlign = 'right';
    pCtx.fillText(`Page ${idx + 1} / ${totalPages}`, 1180, PAGE_H - 36);
    if (totalPages > 1 && idx < totalPages - 1) {
      pCtx.textAlign = 'left';
      pCtx.fillStyle = '#64748b';
      pCtx.font = 'italic 11px system-ui, sans-serif';
      pCtx.fillText(`N° ${invoice.number} — Suite à la page suivante…`, 60, PAGE_H - 36);
    }
    pCtx.textAlign = 'left';
  });

  // ==================== ASSEMBLAGE PDF & EXPORT (ANDROID NATIVE + WEB) ====================
  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  pages.forEach((p, idx) => {
    if (idx > 0) pdf.addPage();
    const imgData = p.canvas.toDataURL('image/jpeg', 0.94);
    pdf.addImage(imgData, 'JPEG', 0, 0, 210, 297, undefined, 'FAST');
  });

  const safeNumber = (invoice.number || 'DOCUMENT').replace(/[^a-zA-Z0-9_-]/g, '_');
  const safeClient = (invoice.client?.company || invoice.client?.name || 'client')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .substring(0, 24);
  const fileName = `${safeNumber}_${safeClient}.pdf`;

  const omegaNative =
    typeof window !== 'undefined' ? (window as any).OmegaNative : undefined;
  if (omegaNative && typeof omegaNative.saveBase64File === 'function') {
    try {
      const dataUri = pdf.output('datauristring');
      const base64 = dataUri.includes(',') ? dataUri.split(',')[1] : dataUri;
      omegaNative.saveBase64File(base64, fileName, 'application/pdf');
      return true;
    } catch (nativeErr) {
      console.warn('[generateInvoicePDF] Fallback web après erreur OmegaNative :', nativeErr);
    }
  }

  pdf.save(fileName);
  return true;
}
