import { NextRequest, NextResponse } from 'next/server';
import { createFedaPayTransaction } from '@/lib/payments/fedapay';
import {
  getAuthenticatedUser,
  getSupabaseAdmin,
  resolveUserCompanyAccess,
  verifyCompanyMembership,
} from '@/lib/team/store';
import { calculatePlanPrice } from '@/lib/subscription/durations';
import { normalizeDuration, normalizePaidPlan } from '@/lib/payments/idempotency';

export const dynamic = 'force-dynamic';

/**
 * Route POST pour initier un paiement FedaPay sécurisé (Abonnement SaaS ou Facture).
 * - Exige une session Supabase authentifiée.
 * - Calcule strictement le montant des abonnements côté serveur (aucun mode Test 100 F, aucun montant libre).
 */
export async function POST(req: NextRequest) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!user) {
      return NextResponse.json(
        { success: false, error: 'Authentification requise pour initier un paiement.' },
        { status: 401 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const {
      amount,
      description,
      invoiceId,
      invoiceNumber,
      customerName,
      customerEmail,
      customerPhone,
      companyId,
      plan,
      duration,
    } = body;

    // Résoudre et vérifier l'entreprise de l'utilisateur authentifié
    const access =
      companyId && String(companyId).length === 36
        ? await verifyCompanyMembership(user, String(companyId))
        : await resolveUserCompanyAccess(user);

    if (!access) {
      return NextResponse.json(
        { success: false, error: 'Aucune entreprise active associée à votre compte.' },
        { status: 403 }
      );
    }

    const requestedPlan = normalizePaidPlan(plan);
    let serverAmount = 0;
    let serverDescription = '';
    let serverDuration: string | undefined;
    let serverDurationDays: number | undefined;
    let serverMonths: number | undefined;
    let verifiedInvoiceId: string | undefined;
    let verifiedInvoiceNumber: string | undefined;

    if (requestedPlan) {
      if (!access.permissions.canManageBilling) {
        return NextResponse.json(
          { success: false, error: 'Seul le Propriétaire ou un Administrateur peut gérer l’abonnement.' },
          { status: 403 }
        );
      }

      const validDuration = normalizeDuration(duration);
      const pricing = calculatePlanPrice(requestedPlan, validDuration);
      serverAmount = pricing.totalFCFA;
      serverDuration = pricing.duration;
      serverDurationDays = pricing.durationDays;
      serverMonths = pricing.months;
      serverDescription = `Abonnement ${requestedPlan === 'business' ? 'Plan Business' : 'Plan Pro'} (${pricing.months} mois) — OMEGA FACTURE`;
    } else if (invoiceId && String(invoiceId).length === 36) {
      // Paiement d'une facture appartenant strictement à l'entreprise
      const admin = getSupabaseAdmin();
      const { data: inv } = await admin
        .from('invoices')
        .select('id, invoice_number, total, amount_paid')
        .eq('id', String(invoiceId))
        .eq('company_id', access.companyId)
        .maybeSingle();

      if (!inv) {
        return NextResponse.json(
          { success: false, error: 'Facture introuvable dans votre entreprise.' },
          { status: 404 }
        );
      }

      const remaining = Math.max(0, Number(inv.total || 0) - Number(inv.amount_paid || 0));
      const requestedAmt = Math.round(Number(amount || remaining));
      if (!requestedAmt || requestedAmt < 100 || requestedAmt > Math.max(remaining, Number(inv.total || 0))) {
        return NextResponse.json(
          { success: false, error: 'Montant de règlement invalide pour cette facture.' },
          { status: 400 }
        );
      }

      serverAmount = requestedAmt;
      verifiedInvoiceId = inv.id;
      verifiedInvoiceNumber = inv.invoice_number;
      serverDescription = description || `Règlement facture ${inv.invoice_number}`;
    } else {
      return NextResponse.json(
        { success: false, error: 'Montant invalide.' },
        { status: 400 }
      );
    }

    const result = await createFedaPayTransaction({
      amount: Math.round(serverAmount),
      description: serverDescription,
      invoiceId: verifiedInvoiceId,
      invoiceNumber: verifiedInvoiceNumber || invoiceNumber,
      customerName: customerName || access.company?.name || 'Abonné OMEGA FACTURE',
      customerEmail: customerEmail || user.email || '',
      customerPhone,
      companyId: access.companyId,
      userId: user.id,
      plan: requestedPlan || undefined,
      duration: serverDuration,
      durationDays: serverDurationDays,
      months: serverMonths,
    });

    if (!result.success || !result.checkoutUrl) {
      return NextResponse.json(
        {
          success: false,
          error: result.error || 'Impossible d’initialiser le paiement sécurisé FedaPay.',
        },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      checkoutUrl: result.checkoutUrl,
      transactionId: result.transactionId,
      token: result.token,
      amount: serverAmount,
    });
  } catch (err: any) {
    console.error('[API Create Checkout FedaPay] Erreur :', err?.message || err);
    return NextResponse.json(
      { success: false, error: 'Erreur serveur lors de l’initialisation du paiement.' },
      { status: 500 }
    );
  }
}
