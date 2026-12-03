import { ensureTeamBucket, getSupabaseAdmin } from '@/lib/team/store';
import {
  calculatePlanPrice,
  SubscriptionDuration,
} from '@/lib/subscription/durations';

const TEAM_BUCKET = 'omega-team';

export type PaidPlan = 'pro' | 'business';

export function normalizePaidPlan(plan?: string | null): PaidPlan | null {
  const clean = String(plan || '').toLowerCase().trim();
  if (clean === 'pro' || clean === 'business') return clean;
  return null;
}

export function normalizeDuration(duration?: string | null): SubscriptionDuration {
  const clean = String(duration || '').toLowerCase().trim();
  if (clean === '1y' || clean === '12m' || clean === '12') return '1y';
  if (clean === '6m' || clean === '6') return '6m';
  if (clean === '3m' || clean === '3') return '3m';
  return '1m';
}

/**
 * Résout la durée officielle à partir du montant réellement encaissé et du plan vérifié.
 * Retourne null si le montant payé est inférieur au tarif minimum du plan.
 */
export function resolveVerifiedDurationFromAmount(
  plan: PaidPlan,
  paidAmountFCFA: number,
  requestedDuration?: string | null
): { duration: SubscriptionDuration; durationDays: number; expectedAmountFCFA: number } | null {
  const durationsDesc: SubscriptionDuration[] = ['1y', '6m', '3m', '1m'];

  // Si une durée explicite est dans les métadonnées passerelle, vérifier que le montant la couvre
  if (requestedDuration) {
    const d = normalizeDuration(requestedDuration);
    const pricing = calculatePlanPrice(plan, d);
    if (paidAmountFCFA >= pricing.totalFCFA) {
      return {
        duration: d,
        durationDays: pricing.durationDays,
        expectedAmountFCFA: pricing.totalFCFA,
      };
    }
  }

  // Sinon, déterminer la plus longue durée officiellement couverte par le montant encaissé
  for (const d of durationsDesc) {
    const pricing = calculatePlanPrice(plan, d);
    if (paidAmountFCFA >= pricing.totalFCFA) {
      return {
        duration: d,
        durationDays: pricing.durationDays,
        expectedAmountFCFA: pricing.totalFCFA,
      };
    }
  }

  return null;
}

/**
 * Calcule la nouvelle date d'expiration en conservant les jours déjà payés lors d'un renouvellement anticipé.
 */
export function computeExtendedExpiry(
  currentStatus: string | null | undefined,
  currentPlan: string | null | undefined,
  newPlan: PaidPlan,
  durationDays: number
): string {
  const nowMs = Date.now();
  let baseMs = nowMs;

  // Si renouvellement sur le même plan ou upgrade alors qu'un abonnement payant est encore actif,
  // conserver les jours restants pour ne jamais léser le client.
  if (
    currentStatus &&
    currentStatus.includes('expires:') &&
    (currentPlan === newPlan || (currentPlan === 'pro' && newPlan === 'business'))
  ) {
    const existingIso = currentStatus.split('expires:')[1]?.trim();
    const existingMs = existingIso ? new Date(existingIso).getTime() : NaN;
    if (!isNaN(existingMs) && existingMs > nowMs) {
      baseMs = existingMs;
    }
  }

  return new Date(baseMs + durationDays * 24 * 60 * 60 * 1000).toISOString();
}

/**
 * Verrou atomique anti-rejeu (idempotence) basé sur la contrainte UNIQUE de Supabase Storage (`upsert: false`).
 * Retourne `true` si cette transaction est réclamée pour la première fois, `false` si déjà traitée.
 */
export async function claimPaymentTransactionOnce(
  provider: 'fedapay' | 'paydunya',
  externalTxId: string,
  metadata: Record<string, unknown>
): Promise<boolean> {
  const cleanId = String(externalTxId || '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
  if (!cleanId) return false;

  await ensureTeamBucket();
  const admin = getSupabaseAdmin();
  const path = `processed-tx/${provider}_${cleanId}.json`;
  const payload = Buffer.from(
    JSON.stringify(
      {
        provider,
        externalTxId: cleanId,
        processedAt: new Date().toISOString(),
        ...metadata,
      },
      null,
      2
    ),
    'utf-8'
  );

  const { error } = await admin.storage.from(TEAM_BUCKET).upload(path, payload, {
    contentType: 'application/json',
    upsert: false,
    cacheControl: '0',
  });

  if (error) {
    const msg = (error.message || '').toLowerCase();
    if (msg.includes('already exists') || msg.includes('duplicate') || (error as any).statusCode === '409') {
      return false;
    }
    console.warn(`[Idempotency] Erreur claim ${path}:`, error.message);
    return false;
  }

  return true;
}

/**
 * Journalise un paiement d'abonnement SaaS hors de `public.payments` afin de ne pas
 * polluer le chiffre d'affaires encaissé du client.
 */
export async function logSubscriptionBillingReceipt(
  companyId: string,
  provider: 'fedapay' | 'paydunya',
  externalTxId: string,
  record: Record<string, unknown>
): Promise<void> {
  try {
    await ensureTeamBucket();
    const admin = getSupabaseAdmin();
    const cleanId = String(externalTxId || Date.now()).replace(/[^a-zA-Z0-9_-]/g, '');
    const path = `billing-receipts/${companyId}/${provider}_${cleanId}.json`;
    const bytes = Buffer.from(
      JSON.stringify({ ...record, recordedAt: new Date().toISOString() }, null, 2),
      'utf-8'
    );
    await admin.storage.from(TEAM_BUCKET).upload(path, bytes, {
      contentType: 'application/json',
      upsert: true,
      cacheControl: '0',
    });
  } catch (e) {
    console.warn('[BillingReceipt] Erreur archivage reçu SaaS:', e);
  }
}
