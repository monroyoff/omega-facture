/**
 * Pure calculation engine for invoices (OHADA / UEMOA & EU compliant).
 * Rules:
 * - FCFA / XOF / XAF are integer currencies (0 decimal). EUR / USD preserve 2 decimals.
 * - Line total HT = roundByCurrency(quantity * unit_price * (1 - discountPct / 100)).
 * - Subtotal HT (Brut HT) = sum of line totals.
 * - Global discount is deducted from Subtotal HT -> Net Commercial HT (netHT = subtotalHT - globalDiscount).
 * - Global discount is prorated across each VAT rate group so VAT is calculated strictly on Net Commercial HT.
 * - Total TTC = Net HT + Total VAT.
 */

export interface LineItemInput {
  description: string;
  quantity: number;
  unitPrice: number;
  discountPct?: number;
  vatRate: number; // 0, 5, 5.5, 6, 9, 10, 12, 18, 19, 20, 21, etc.
}

export interface VatBreakdownItem {
  rate: number;
  base: number;
  vat: number;
}

export interface InvoiceTotals {
  subtotalHT: number;
  discountAmount: number;
  globalDiscount: number;
  netHT: number;
  vatGroups: VatBreakdownItem[];
  vatBreakdown: VatBreakdownItem[];
  vatAmount: number;
  totalVAT: number;
  totalTTC: number;
  netToPay: number;
}

/**
 * Returns true if the currency supports 2 decimal places (EUR, USD, etc.),
 * false for integer currencies (FCFA, XOF, XAF).
 */
export function isDecimalCurrency(currency?: string): boolean {
  if (!currency) return false;
  const c = currency.trim().toUpperCase();
  if (c === 'FCFA' || c === 'XOF' || c === 'XAF' || c === 'CFA') return false;
  return c === 'EUR' || c === '€' || c === 'USD' || c === '$' || c === 'GBP' || c === 'CHF' || c === 'CAD';
}

/**
 * Rounds a numeric amount according to the currency's precision rules.
 */
export function roundByCurrency(value: number, currency: string = 'FCFA'): number {
  if (!Number.isFinite(value)) return 0;
  if (isDecimalCurrency(currency)) {
    return Math.round((value + Number.EPSILON) * 100) / 100;
  }
  return Math.round(value);
}

export function calculateInvoiceTotals(
  items: LineItemInput[],
  globalDiscount: number = 0,
  amountPaid: number = 0,
  currency: string = 'FCFA'
): InvoiceTotals {
  let subtotalHT = 0;
  const grossVatBases: Record<number, number> = {};
  const decimal = isDecimalCurrency(currency);

  for (const item of items || []) {
    const qty = Math.max(0, Number(item.quantity) || 0);
    const rawPrice = Math.max(0, Number(item.unitPrice) || 0);
    const price = decimal ? rawPrice : Math.round(rawPrice);
    const disc = Math.min(100, Math.max(0, Number(item.discountPct) || 0));

    // Line HT calculation
    const lineTotal = roundByCurrency(qty * price * (1 - disc / 100), currency);
    subtotalHT = roundByCurrency(subtotalHT + lineTotal, currency);

    // Accumulate gross HT base per VAT rate (preserve 0% explicitly)
    const rate = Math.max(0, Number(item.vatRate ?? 0) || 0);
    grossVatBases[rate] = roundByCurrency((grossVatBases[rate] || 0) + lineTotal, currency);
  }

  // Apply global discount on Brut HT to obtain Net Commercial HT
  const discount = Math.min(
    subtotalHT,
    Math.max(0, roundByCurrency(Number(globalDiscount) || 0, currency))
  );
  const netHT = Math.max(0, roundByCurrency(subtotalHT - discount, currency));

  // Prorate global discount across VAT rate groups so sum(netBases) === netHT
  const sortedRates = Object.entries(grossVatBases)
    .map(([rateStr, grossBase]) => ({ rate: Number(rateStr), grossBase }))
    .sort((a, b) => a.rate - b.rate);

  let totalVAT = 0;
  const vatBreakdown: VatBreakdownItem[] = [];

  if (sortedRates.length > 0) {
    let largestIdx = 0;
    for (let i = 1; i < sortedRates.length; i++) {
      if (sortedRates[i].grossBase > sortedRates[largestIdx].grossBase) {
        largestIdx = i;
      }
    }

    let allocatedNetBase = 0;
    const netBases: number[] = new Array(sortedRates.length).fill(0);

    for (let i = 0; i < sortedRates.length; i++) {
      if (i === largestIdx) continue;
      const proratedBase =
        subtotalHT > 0 ? (sortedRates[i].grossBase / subtotalHT) * netHT : 0;
      const roundedBase = roundByCurrency(proratedBase, currency);
      netBases[i] = roundedBase;
      allocatedNetBase = roundByCurrency(allocatedNetBase + roundedBase, currency);
    }

    netBases[largestIdx] = Math.max(0, roundByCurrency(netHT - allocatedNetBase, currency));

    for (let i = 0; i < sortedRates.length; i++) {
      const rate = sortedRates[i].rate;
      const base = netBases[i];
      const vat = rate > 0 ? roundByCurrency((base * rate) / 100, currency) : 0;
      totalVAT = roundByCurrency(totalVAT + vat, currency);
      vatBreakdown.push({ rate, base, vat });
    }
  }

  // OHADA / EU compliant Total TTC = Net Commercial HT + Total VAT
  const totalTTC = Math.max(0, roundByCurrency(netHT + totalVAT, currency));
  const paid = Math.min(totalTTC, Math.max(0, roundByCurrency(Number(amountPaid) || 0, currency)));
  const netToPay = Math.max(0, roundByCurrency(totalTTC - paid, currency));

  return {
    subtotalHT,
    discountAmount: discount,
    globalDiscount: discount,
    netHT,
    vatGroups: vatBreakdown,
    vatBreakdown,
    vatAmount: totalVAT,
    totalVAT,
    totalTTC,
    netToPay,
  };
}
