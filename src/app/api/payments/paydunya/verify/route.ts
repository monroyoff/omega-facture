import { NextRequest, NextResponse } from 'next/server';
import { confirmPayDunyaInvoice } from '@/lib/payments/paydunya';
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
 * Route POST /api/payments/paydunya/verify
 * Vérifie strictement auprès de l'API PayDunya une transaction réelle, contrôle le montant,
 * garantit l'anti-rejeu atomique et active l'abonnement pour l'entreprise authentifiée.
 */
export async function POST(req: NextRequest) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!user) {
      return NextResponse.json(
        { success: false, error: 'Authentification requise.' },
        { status: 401 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const token = String(body.token || '').trim();

    if (!token || token.startsWith('test_')) {
      return NextResponse.json(
        { success: false, error: 'Token de transaction PayDunya valide requis.' },
        { status: 400 }
      );
    }

    const verifyRes = await confirmPayDunyaInvoice(token);
    const txStatus = String(verifyRes.status || 'pending').toLowerCase();
    const isConfirmed = verifyRes.success && (txStatus === 'completed' || txStatus === 'success');

    if (!isConfirmed) {
      return NextResponse.json(
        {
          success: false,
          status: txStatus,
          error: 'Paiement non confirmé par PayDunya.',
        },
        { status: 402 }
      );
    }

    const customData = (verifyRes.customData || {}) as Record<string, any>;
    const paidAmount = Math.round(Number(verifyRes.amount || 0));

    const metaCompanyId = String(customData.company_id || customData.companyId || '').trim();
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

    const confirmedPlan =
      normalizePaidPlan(customData.plan) ||
      (paidAmount >= 15000 ? 'business' : paidAmount >= 5000 ? 'pro' : null);

    if (!confirmedPlan) {
      return NextResponse.json(
        { success: false, error: 'Montant encaissé insuffisant pour un abonnement.' },
        { status: 400 }
      );
    }

    const verifiedTier = resolveVerifiedDurationFromAmount(
      confirmedPlan,
      paidAmount,
      customData.duration
    );

    if (!verifiedTier) {
      return NextResponse.json(
        { success: false, error: 'Montant insuffisant par rapport au tarif officiel.' },
        { status: 400 }
      );
    }

    const claimed = await claimPaymentTransactionOnce('paydunya', token, {
      companyId: access.companyId,
      userId: user.id,
      plan: confirmedPlan,
      amount: paidAmount,
      durationDays: verifiedTier.durationDays,
      source: 'verify',
    });

    const admin = getSupabaseAdmin();
    if (!claimed) {
      return NextResponse.json({
        success: true,
        alreadyProcessed: true,
        status: 'completed',
        plan: confirmedPlan,
        durationDays: verifiedTier.durationDays,
        amount: paidAmount,
        message: 'Abonnement déjà validé pour cette transaction.',
      });
    }

    const now = new Date();
    const expiresAt = computeExtendedExpiry(
      access.company?.subscription_status,
      access.company?.subscription_plan,
      confirmedPlan,
      verifiedTier.durationDays
    );
    const subscriptionStatus = `active|expires:${expiresAt}`;

    await admin
      .from('companies')
      .update({
        subscription_plan: confirmedPlan,
        subscription_status: subscriptionStatus,
        subscription_updated_at: now.toISOString(),
        updated_at: now.toISOString(),
      } as any)
      .eq('id', access.companyId);

    await logSubscriptionBillingReceipt(access.companyId, 'paydunya', token, {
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
      message: `Abonnement ${confirmedPlan.toUpperCase()} activé avec succès.`,
    });
  } catch (error: any) {
    console.error('[API Verify PayDunya] Erreur :', error?.message || error);
    return NextResponse.json(
      { success: false, error: 'Erreur interne de vérification.' },
      { status: 500 }
    );
  }
}

export async function GET() {
  return NextResponse.json(
    { success: false, error: 'Méthode non autorisée.' },
    { status: 405 }
  );
}
