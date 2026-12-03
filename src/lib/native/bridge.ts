/**
 * Pont natif TypeScript <-> Android WebView (MainActivity.java -> window.OmegaNative).
 * Permet de détecter l'application Android OMEGA FACTURE, d'exporter/partager des
 * fichiers (PDF, CSV, PNG) sans dépendre des téléchargements WebView cassés, et de
 * déclencher l'impression native via Android PrintManager.
 */

export interface OmegaNativeBridge {
  saveBase64File: (base64Data: string, fileName: string, mimeType: string) => boolean | void;
  printCurrentPage: (jobName: string) => boolean | void;
}

interface CapacitorRuntimeHint {
  isNativePlatform?: () => boolean;
  getPlatform?: () => string;
}

declare global {
  interface Window {
    OmegaNative?: OmegaNativeBridge;
    Capacitor?: CapacitorRuntimeHint;
  }
}

const USER_AGENT_TOKEN = 'OmegaFactureAndroid/';

/**
 * Détecte de manière fiable si l'application s'exécute dans la WebView Android OMEGA FACTURE.
 */
export function isOmegaAndroidApp(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }

  if (typeof window.OmegaNative !== 'undefined' && window.OmegaNative !== null) {
    return true;
  }

  if (typeof navigator !== 'undefined' && typeof navigator.userAgent === 'string') {
    if (navigator.userAgent.includes(USER_AGENT_TOKEN)) {
      return true;
    }
  }

  try {
    if (
      window.Capacitor &&
      typeof window.Capacitor.isNativePlatform === 'function' &&
      window.Capacitor.isNativePlatform() &&
      typeof window.Capacitor.getPlatform === 'function' &&
      window.Capacitor.getPlatform() === 'android'
    ) {
      return true;
    }
  } catch {
    // Ignore runtime inspection errors
  }

  return false;
}

function inferMimeTypeFromFileName(fileName: string): string {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.csv')) return 'text/csv';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.xlsx')) {
    return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  }
  if (lower.endsWith('.json')) return 'application/json';
  return 'application/octet-stream';
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Impossible de convertir le Blob en Base64.'));
      }
    };
    reader.onerror = () => reject(reader.error ?? new Error('Erreur de lecture du Blob.'));
    reader.readAsDataURL(blob);
  });
}

function extractBase64AndMime(
  input: string,
  fallbackMime?: string
): { base64: string; mimeType?: string } {
  const trimmed = input.trim();
  if (trimmed.startsWith('data:')) {
    const commaIdx = trimmed.indexOf(',');
    if (commaIdx > 0) {
      const header = trimmed.slice(5, commaIdx);
      const semiIdx = header.indexOf(';');
      const dataMime = (semiIdx > 0 ? header.slice(0, semiIdx) : header).trim();
      return {
        base64: trimmed.slice(commaIdx + 1),
        mimeType: fallbackMime || dataMime || undefined,
      };
    }
  }
  return { base64: trimmed, mimeType: fallbackMime };
}

/**
 * Enregistre et ouvre la feuille de partage Android native pour un fichier (Blob ou Base64).
 * Retourne `true` si pris en charge nativement, `false` sinon (pour laisser le fallback web agir).
 */
export async function saveFileNative(
  blobOrBase64: Blob | string,
  fileName: string,
  mimeType?: string
): Promise<boolean> {
  if (typeof window === 'undefined' || !window.OmegaNative?.saveBase64File) {
    return false;
  }

  try {
    let rawString: string;
    let detectedMime = mimeType;

    if (typeof blobOrBase64 === 'string') {
      rawString = blobOrBase64;
    } else {
      if (!detectedMime && blobOrBase64.type) {
        detectedMime = blobOrBase64.type;
      }
      rawString = await blobToDataUrl(blobOrBase64);
    }

    const parsed = extractBase64AndMime(rawString, detectedMime);
    if (!parsed.base64) {
      return false;
    }

    const safeFileName = (fileName || 'document_omega.pdf').trim() || 'document_omega.pdf';
    const resolvedMime = parsed.mimeType || inferMimeTypeFromFileName(safeFileName);

    const result = window.OmegaNative.saveBase64File(parsed.base64, safeFileName, resolvedMime);
    return result !== false;
  } catch {
    return false;
  }
}

/**
 * Déclenche l'impression native Android via PrintManager.
 * Retourne `true` si pris en charge nativement, `false` sinon (fallback `window.print()`).
 */
export function printNative(jobName = 'OMEGA FACTURE - Document'): boolean {
  if (typeof window === 'undefined' || !window.OmegaNative?.printCurrentPage) {
    return false;
  }

  try {
    const safeName = jobName.trim() || 'OMEGA FACTURE - Document';
    const result = window.OmegaNative.printCurrentPage(safeName);
    return result !== false;
  } catch {
    return false;
  }
}
