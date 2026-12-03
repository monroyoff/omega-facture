import { NextRequest, NextResponse } from 'next/server';
import { confirmFedaPayTransaction } from '@/lib/payments/fedapay';
import {
  getAuthenticatedUser,
  getSupabaseAdmin,
  resolveUserCompanyAccess,
  verifyCompanyMembership,
} from '@/lib/team/store';
import {
  claimPaymentTransactionOnce,
  computeExtendedExpiry,
  logSubscriptionBillingReceipt,
  normalizePaidPlan,
  resolveVerifiedDurationFromAmount,
} from '@/lib/payments/idempotency';

export const dynamic = 'force-dynamic';

/**
 * Route POST /api/payments/fedapay/verify
 * Vérifie strictement auprès de l'API FedaPay une transaction réelle, contrôle le montant payé,
 * garantit l'anti-rejeu atomique et active l'abonnement pour l'entreprise authentifiée uniquement.
 */
export async function POST(req: NextRequest) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!user) {
      return NextResponse.json(
        { success: false, error: 'Authentification requise pour vérifier un paiement.' },
        { status: 401 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const transactionId = String(body.transactionId || body.id || '').trim();

    if (!transactionId || !/^\d+$/.test(transactionId)) {
      return NextResponse.json(
        { success: false, error: 'Identifiant de transaction FedaPay valide requis.' },
        { status: 400 }
      );
    }

    // 1. Interrogation serveur-à-serveur obligatoire de FedaPay (zéro bypass, zéro test_)
    const verifyRes = await confirmFedaPayTransaction(transactionId);
    const txStatus = String(verifyRes.status || 'pending').toLowerCase();
    const isApproved = verifyRes.success && (txStatus === 'approved' || txStatus === 'transferred');

    if (!isApproved) {
      return NextResponse.json(
        {
          success: false,
          status: txStatus,
          error: 'Transaction non confirmée par FedaPay.',
        },
        { status: 402 }
      );
    }

    const customMeta = (verifyRes.customMetadata || {}) as Record<string, any>;
    const paidAmount = Math.round(Number(verifyRes.amount || 0));

    // 2. Déterminer l'entreprise autorisée pour l'utilisateur authentifié
    const metaCompanyId = String(customMeta.company_id || customMeta.companyId || '').trim();
    const access =
      metaCompanyId.length === 36
        ? await verifyCompanyMembership(user, metaCompanyId)
        : await resolveUserCompanyAccess(user);

    if (!access) {
      return NextResponse.json(
        { success: false, error: 'Transaction non rattachée à votre entreprise.' },
        { status: 403 }
      );
    }

    if (metaCompanyId && metaCompanyId.length === 36 && metaCompanyId !== access.companyId) {
      return NextResponse.json(
        { success: false, error: 'Incohérence d’entreprise sur la transaction.' },
        { status: 403 }
      );
    }

    // 3. Déterminer et vérifier strictement le plan + montant réellement encaissé
    const confirmedPlan =
      normalizePaidPlan(customMeta.plan) ||
      (paidAmount >= 15000 ? 'business' : paidAmount >= 5000 ? 'pro' : null);

    if (!confirmedPlan) {
      return NextResponse.json(
        { success: false, error: 'Montant encaissé insuffisant pour activer un abonnement.' },
        { status: 400 }
      );
    }

    const verifiedTier = resolveVerifiedDurationFromAmount(
      confirmedPlan,
      paidAmount,
      customMeta.duration || customMeta.months
    );

    if (!verifiedTier) {
      return NextResponse.json(
        {
          success: false,
          error: `Montant payé (${paidAmount} FCFA) inférieur au tarif officiel du plan ${confirmedPlan.toUpperCase()}.`,
        },
        { status: 400 }
      );
    }

    // 4. Verrou anti-rejeu atomique : si le webhook a déjà activé cette transaction, retourner succès idempotent sans re-prolonger
    const claimed = await claimPaymentTransactionOnce('fedapay', transactionId, {
      companyId: access.companyId,
      userId: user.id,
      plan: confirmedPlan,
      amount: paidAmount,
      durationDays: verifiedTier.durationDays,
      source: 'verify',
    });

    const admin = getSupabaseAdmin();

    if (!claimed) {
      const { data: comp } = await admin
        .from('companies')
        .select('subscription_plan, subscription_status')
        .eq('id', access.companyId)
        .maybeSingle();

      const existingExpiry =
        comp?.subscription_status?.includes('expires:')
          ? comp.subscription_status.split('expires:')[1]
          : undefined;

      return NextResponse.json({
        success: true,
        alreadyProcessed: true,
        status: 'completed',
        plan: comp?.subscription_plan || confirmedPlan,
        durationDays: verifiedTier.durationDays,
        expiresAt: existingExpiry,
        amount: paidAmount,
        message: 'Abonnement déjà validé et actif pour cette transaction.',
      });
    }

    // 5. Prolongation sans perte des jours restants + mise à jour via service_role uniquement
    const now = new Date();
    const expiresAt = computeExtendedExpiry(
      access.company?.subscription_status,
      access.company?.subscription_plan,
      confirmedPlan,
      verifiedTier.durationDays
    );
    const subscriptionStatus = `active|expires:${expiresAt}`;

    const { error: updateErr } = await admin
      .from('companies')
      .update({
        subscription_plan: confirmedPlan,
        subscription_status: subscriptionStatus,
        subscription_updated_at: now.toISOString(),
        updated_at: now.toISOString(),
      } as any)
      .eq('id', access.companyId);

    if (updateErr) {
      throw updateErr;
    }

    // Archivage du reçu SaaS hors de public.payments (ne pollue pas le CA client)
    await logSubscriptionBillingReceipt(access.companyId, 'fedapay', transactionId, {
      plan: confirmedPlan,
      duration: verifiedTier.duration,
      durationDays: verifiedTier.durationDays,
      amount: paidAmount,
      expiresAt,
      userId: user.id,
      source: 'verify',
    });

    return NextResponse.json({
      success: true,
      status: 'completed',
      plan: confirmedPlan,
      durationDays: verifiedTier.durationDays,
      expiresAt,
      amount: paidAmount,
      message: `Abonnement ${confirmedPlan.toUpperCase()} activé avec succès (${verifiedTier.durationDays} jours).`,
    });
  } catch (error: any) {
    console.error('[API Verify FedaPay] Erreur :', error?.message || error);
    return NextResponse.json(
      { success: false, error: 'Erreur interne lors de la vérification du paiement.' },
      { status: 500 }
    );
  }
}

/**
 * GET désactivé pour empêcher l'énumération non authentifiée des transactions FedaPay.
 */
export async function GET() {
  return NextResponse.json(
    { success: false, error: 'Méthode non autorisée. Utilisez POST avec authentification.' },
    { status: 405 }
  );
}
