/**
 * Utilitaire d'exportation CSV universel, sécurisé et certifié pour OMEGA FACTURE
 * Compatible Microsoft Excel (FR), Apple Numbers, Google Sheets et LibreOffice.
 *
 * - Neutralisation anti-injection de formules Excel (préfixe ' devant =, +, -, @, \t, \r)
 * - Encodage UTF-8 avec BOM (\uFEFF) pour préserver tous les caractères accentués
 * - Délimiteur point-virgule (;) par défaut pour compatibilité Excel francophone
 * - Échappement strict RFC 4180 (guillemets doublés, protection des retours à la ligne)
 * - Support natif Android WebView via window.OmegaNative?.saveBase64File
 */

export interface ExportCSVOptions {
  filename: string;
  delimiter?: string;
}

const EXCEL_FORMULA_TRIGGER = /^[=+\-@\t\r]/;

/**
 * Neutralise toute tentative d'injection de formule Excel (DDE / CSV Injection).
 */
function neutralizeFormulaCell(raw: string): string {
  const trimmedLeading = raw.replace(/^[ ]+/, '');
  if (EXCEL_FORMULA_TRIGGER.test(raw) || EXCEL_FORMULA_TRIGGER.test(trimmedLeading)) {
    return `'${raw}`;
  }
  return raw;
}

/**
 * Encode une chaîne UTF-8 en base64 de façon fiable sur tous les navigateurs et WebViews.
 */
function utf8ToBase64(text: string): string {
  if (typeof TextEncoder !== 'undefined') {
    const bytes = new TextEncoder().encode(text);
    let binary = '';
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      binary += String.fromCharCode(...Array.from(bytes.subarray(i, i + chunkSize)));
    }
    return btoa(binary);
  }
  return btoa(unescape(encodeURIComponent(text)));
}

export function downloadCSV(
  filename: string,
  rows: (string | number | undefined | null)[][],
  options?: { delimiter?: string }
): void {
  // Délimiteur point-virgule (;) pour ouverture directe sans décalage dans Excel francophone
  const delimiter = options?.delimiter || ';';

  const formattedContent = rows
    .map((row) =>
      row
        .map((val) => {
          if (val === undefined || val === null) return '';
          if (typeof val === 'number') {
            return Number.isFinite(val) ? String(val) : '0';
          }
          const safeStr = neutralizeFormulaCell(String(val));
          return `"${safeStr.replace(/"/g, '""')}"`;
        })
        .join(delimiter)
    )
    .join('\r\n');

  const csvPayload = '\uFEFF' + formattedContent;
  const baseName = filename.replace(/[^a-zA-Z0-9._-]/g, '_');
  const safeFilename = baseName.endsWith('.csv') ? baseName : `${baseName}.csv`;

  // Support pont natif Android WebView (Capacitor / MainActivity)
  const omegaNative =
    typeof window !== 'undefined' ? (window as any).OmegaNative : undefined;
  if (omegaNative && typeof omegaNative.saveBase64File === 'function') {
    try {
      const base64 = utf8ToBase64(csvPayload);
      omegaNative.saveBase64File(base64, safeFilename, 'text/csv');
      return;
    } catch (nativeErr) {
      console.warn('[downloadCSV] Fallback web après erreur OmegaNative :', nativeErr);
    }
  }

  // Fallback téléchargement web via Blob natif UTF-8 + BOM
  const blob = new Blob([csvPayload], {
    type: 'text/csv;charset=utf-8;',
  });

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', safeFilename);
  link.style.display = 'none';

  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 2000);
}
