import { NextRequest, NextResponse } from 'next/server';
import { createPayDunyaInvoice } from '@/lib/payments/paydunya';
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
 * Route POST sécurisée pour initier un paiement PayDunya (Abonnement ou Facture).
 * - Exige authentification Supabase
 * - Calcule les tarifs d'abonnement exclusivement côté serveur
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

    const access =
      companyId && String(companyId).length === 36
        ? await verifyCompanyMembership(user, String(companyId))
        : await resolveUserCompanyAccess(user);

    if (!access) {
      return NextResponse.json(
        { success: false, error: 'Entreprise introuvable ou accès refusé.' },
        { status: 403 }
      );
    }

    const requestedPlan = normalizePaidPlan(plan);
    let serverAmount = 0;
    let serverDesc = description || '';
    let verifiedInvoiceId: string | undefined;
    let verifiedInvoiceNumber: string | undefined;

    if (requestedPlan) {
      if (!access.permissions.canManageBilling) {
        return NextResponse.json(
          { success: false, error: 'Droits insuffisants pour gérer l’abonnement.' },
          { status: 403 }
        );
      }
      const pricing = calculatePlanPrice(requestedPlan, normalizeDuration(duration));
      serverAmount = pricing.totalFCFA;
      serverDesc = `Abonnement ${requestedPlan.toUpperCase()} (${pricing.months} mois) — OMEGA FACTURE`;
    } else if (invoiceId && String(invoiceId).length === 36) {
      const admin = getSupabaseAdmin();
      const { data: inv } = await admin
        .from('invoices')
        .select('id, invoice_number, total, amount_paid')
        .eq('id', String(invoiceId))
        .eq('company_id', access.companyId)
        .maybeSingle();

      if (!inv) {
        return NextResponse.json({ success: false, error: 'Facture introuvable.' }, { status: 404 });
      }
      const remaining = Math.max(0, Number(inv.total || 0) - Number(inv.amount_paid || 0));
      const requestedAmt = Math.round(Number(amount || remaining));
      if (!requestedAmt || requestedAmt < 100 || requestedAmt > Math.max(remaining, Number(inv.total || 0))) {
        return NextResponse.json({ success: false, error: 'Montant invalide.' }, { status: 400 });
      }
      serverAmount = requestedAmt;
      verifiedInvoiceId = inv.id;
      verifiedInvoiceNumber = inv.invoice_number;
      serverDesc = description || `Règlement facture ${inv.invoice_number}`;
    } else {
      return NextResponse.json({ success: false, error: 'Montant ou cible invalide.' }, { status: 400 });
    }

    const result = await createPayDunyaInvoice({
      amount: serverAmount,
      description: serverDesc,
      invoiceId: verifiedInvoiceId,
      invoiceNumber: verifiedInvoiceNumber || invoiceNumber,
      customerName: customerName || access.company?.name,
      customerEmail: customerEmail || user.email || '',
      customerPhone,
      companyId: access.companyId,
      userId: user.id,
      plan: requestedPlan || undefined,
    });

    if (!result.success || !result.checkoutUrl) {
      return NextResponse.json(
        { success: false, error: result.error || 'Impossible d’initialiser le paiement PayDunya.' },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      checkoutUrl: result.checkoutUrl,
      token: result.token,
      amount: serverAmount,
    });
  } catch (err: any) {
    console.error('[API Create Checkout PayDunya] Erreur :', err?.message || err);
    return NextResponse.json(
      { success: false, error: 'Erreur serveur interne.' },
      { status: 500 }
    );
  }
}
