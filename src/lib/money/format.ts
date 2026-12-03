/**
 * Formats a monetary amount with currency support (FCFA, XOF, XAF, EUR, USD...).
 * - FCFA / XOF / XAF: 0 decimal places (integer currency)
 * - EUR / USD: 2 decimal places
 * Example: 250000, 'FCFA' -> "250 000 FCFA"
 * Example: 2500, 'EUR' -> "2 500,00 €"
 * Example: 19.5, 'USD' -> "19,50 $"
 * Handles non-breaking spaces safely across all browsers and PDF renderers.
 */
export function formatFCFA(amount: number | bigint, currencyOverride?: string): string {
  const currUpper = (currencyOverride || 'FCFA').trim().toUpperCase();
  const isDecimal =
    currUpper === 'EUR' ||
    currUpper === '€' ||
    currUpper === 'USD' ||
    currUpper === '$';

  const rawNum = typeof amount === 'bigint' ? Number(amount) : Number(amount || 0);
  const safeNum = Number.isFinite(rawNum) ? rawNum : 0;
  const num = isDecimal
    ? Math.round((safeNum + Number.EPSILON) * 100) / 100
    : Math.round(safeNum);

  const formatted = new Intl.NumberFormat('fr-FR', {
    maximumFractionDigits: isDecimal ? 2 : 0,
    minimumFractionDigits: isDecimal ? 2 : 0,
  }).format(num);

  // Replace narrow no-break space (U+202F) or standard no-break space (U+00A0) with standard space for broad compatibility
  const cleanFormatted = formatted.replace(/[\u202F\u00A0]/g, ' ');

  if (currencyOverride) {
    if (currUpper === 'EUR' || currUpper === '€') {
      return `${cleanFormatted} €`;
    }
    if (currUpper === 'USD' || currUpper === '$') {
      return `${cleanFormatted} $`;
    }
    if (currUpper !== 'FCFA' && currUpper !== 'XOF' && currUpper !== 'XAF') {
      return `${cleanFormatted} ${currencyOverride}`;
    }
  }

  return `${cleanFormatted} FCFA`;
}

/**
 * Formats a monetary amount with an explicit currency code or symbol.
 */
export function formatCurrency(amount: number | bigint, currency: string = 'FCFA'): string {
  return formatFCFA(amount, currency);
}

/**
 * Formats an ISO date or timestamp string (YYYY-MM-DD or YYYY-MM-DDTHH:mm:ss.sssZ)
 * to French day/month/year format: DD/MM/YYYY
 * Example: "2026-10-18" -> "18/10/2026"
 * Example: "2026-12-26T16:32:22.295Z" -> "26/12/2026"
 */
export function formatDateFR(dateString: string): string {
  if (!dateString) return '';
  const cleanDate = dateString.trim().slice(0, 10);
  const [year, month, day] = cleanDate.split('-');
  if (!day || !month || !year) return dateString;
  return `${day.padStart(2, '0')}/${month.padStart(2, '0')}/${year}`;
}

/**
 * Calculates calendar day difference between dueDate and today:
 * diff = dueDate - today
 * diff === 1  -> J-1 (Veille de l'échéance / Échéance demain)
 * diff === 0  -> J (Jour J de l'échéance / Échéance aujourd'hui)
 * diff < 0    -> J+1 et plus (Échéance dépassée / En retard)
 * diff > 1    -> Échéance future saine (dans plus de 24h)
 */
export function getDueDateDiffDays(dueDateStr: string): number {
  if (!dueDateStr) return 999;
  try {
    const now = new Date();
    const todayDate = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const cleanDate = dueDateStr.trim().slice(0, 10);
    const [y, m, d] = cleanDate.split('-').map(Number);
    if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d) || !y || !m || !d) {
      return 999;
    }
    const targetDate = new Date(y, m - 1, d);
    if (Number.isNaN(targetDate.getTime())) return 999;
    const diffTime = targetDate.getTime() - todayDate.getTime();
    return Math.round(diffTime / (1000 * 60 * 60 * 24));
  } catch {
    return 999;
  }
}
