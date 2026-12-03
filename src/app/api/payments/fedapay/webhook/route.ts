import { NextRequest, NextResponse } from 'next/server';
import { verifyFedaPayWebhookSignature } from '@/lib/payments/fedapay';
import { getSupabaseAdmin } from '@/lib/team/store';
import {
  claimPaymentTransactionOnce,
  computeExtendedExpiry,
  logSubscriptionBillingReceipt,
  normalizePaidPlan,
  resolveVerifiedDurationFromAmount,
} from '@/lib/payments/idempotency';

export const dynamic = 'force-dynamic';

/**
 * Endpoint Webhook FedaPay sécurisé
 * URL de production : https://omegafacture.site/api/payments/fedapay/webhook
 * - Signature HMAC-SHA256 + timestamp strictement obligatoires
 * - Idempotence atomique anti-rejeu
 * - Contrôle strict du montant & isolation inter-entreprises (company_id)
 */
export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.text();
    const signature = req.headers.get('x-fedapay-signature') || '';

    // 1. Vérification stricte de la signature cryptographique (aucun bypass)
    if (!verifyFedaPayWebhookSignature(rawBody, signature)) {
      console.warn('[FedaPay Webhook] Rejet : signature invalide ou absente.');
      return NextResponse.json({ error: 'Invalid FedaPay Signature' }, { status: 401 });
    }

    let payload: any = {};
    try {
      payload = JSON.parse(rawBody);
    } catch {
      return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 });
    }

    const eventName = String(payload.name || payload.event || '');
    const transaction = payload.entity || payload.transaction || payload.data || payload;
    const status = String(transaction?.status || '').toLowerCase();

    const isApproved =
      eventName === 'transaction.approved' ||
      status === 'approved' ||
      status === 'transferred';

    if (!isApproved) {
      return NextResponse.json({ success: true, message: 'Event received but not actionable' });
    }

    const transactionId = String(transaction?.id || '').trim();
    if (!transactionId) {
      return NextResponse.json({ error: 'Missing transaction id' }, { status: 400 });
    }

    const amount = Math.round(Number(transaction.amount || 0));
    const metadata = transaction.custom_metadata || transaction.metadata || {};
    const companyId = String(metadata.company_id || metadata.companyId || '').trim();
    const userId = String(metadata.user_id || metadata.userId || '').trim();
    const invoiceId = String(metadata.invoice_id || metadata.invoiceId || '').trim();
    const invoiceNumber = String(metadata.invoice_number || metadata.invoiceNumber || '').trim();
    const customerName =
      (transaction.customer?.firstname
        ? `${transaction.customer.firstname} ${transaction.customer.lastname || ''}`.trim()
        : '') ||
      metadata.customer_name ||
      'Client FedaPay';
    const customerPhone =
      transaction.customer?.phone_number?.number || metadata.customer_phone || '';

    const supabase = getSupabaseAdmin();
    const requestedPlan = normalizePaidPlan(metadata.plan);

    // A. Cas 1 : Abonnement SaaS (Plan Pro / Business)
    if (requestedPlan) {
      const verifiedTier = resolveVerifiedDurationFromAmount(
        requestedPlan,
        amount,
        metadata.duration || metadata.months
      );

      if (!verifiedTier) {
        console.warn(`[FedaPay Webhook] Montant ${amount} insuffisant pour plan ${requestedPlan}`);
        return NextResponse.json({ success: false, error: 'Insufficient amount for plan' }, { status: 400 });
      }

      let targetCompany: any = null;
      if (companyId.length === 36) {
        const { data } = await supabase
          .from('companies')
          .select('id, subscription_plan, subscription_status')
          .eq('id', companyId)
          .maybeSingle();
        targetCompany = data;
      } else if (userId.length === 36) {
        const { data } = await supabase
          .from('companies')
          .select('id, subscription_plan, subscription_status')
          .eq('user_id', userId)
          .maybeSingle();
        targetCompany = data;
      }

      if (!targetCompany?.id) {
        console.warn('[FedaPay Webhook] Société introuvable pour transaction', transactionId);
        return NextResponse.json({ success: false, error: 'Company not found' }, { status: 404 });
      }

      // Anti-rejeu atomique
      const claimed = await claimPaymentTransactionOnce('fedapay', transactionId, {
        companyId: targetCompany.id,
        plan: requestedPlan,
        amount,
        durationDays: verifiedTier.durationDays,
        source: 'webhook',
      });

      if (!claimed) {
        return NextResponse.json({ success: true, alreadyProcessed: true });
      }

      const now = new Date();
      const expiresAt = computeExtendedExpiry(
        targetCompany.subscription_status,
        targetCompany.subscription_plan,
        requestedPlan,
        verifiedTier.durationDays
      );
      const subscriptionStatus = `active|expires:${expiresAt}`;

      await supabase
        .from('companies')
        .update({
          subscription_plan: requestedPlan,
          subscription_status: subscriptionStatus,
          subscription_updated_at: now.toISOString(),
          updated_at: now.toISOString(),
        } as any)
        .eq('id', targetCompany.id);

      // Reçu SaaS stocké hors de public.payments (ne pollue pas le CA du client)
      await logSubscriptionBillingReceipt(targetCompany.id, 'fedapay', transactionId, {
        plan: requestedPlan,
        duration: verifiedTier.duration,
        durationDays: verifiedTier.durationDays,
        amount,
        expiresAt,
        customerName,
        customerPhone,
        source: 'webhook',
      });

      return NextResponse.json({
        success: true,
        action: 'subscription_upgraded',
        plan: requestedPlan,
        durationDays: verifiedTier.durationDays,
        expiresAt,
      });
    }

    // B. Cas 2 : Règlement d'une facture client (strictement scopé par company_id)
    if ((invoiceId && invoiceId.length === 36) || (invoiceNumber && companyId.length === 36)) {
      let query = supabase.from('invoices').select('*');
      if (invoiceId && invoiceId.length === 36) {
        query = query.eq('id', invoiceId);
        if (companyId.length === 36) {
          query = query.eq('company_id', companyId);
        }
      } else {
        query = query.eq('invoice_number', invoiceNumber).eq('company_id', companyId);
      }

      const { data: foundInvoices } = await query;
      const targetInvoice = foundInvoices && foundInvoices.length > 0 ? foundInvoices[0] : null;

      if (targetInvoice && targetInvoice.company_id) {
        const targetCompanyId = targetInvoice.company_id;
        const claimed = await claimPaymentTransactionOnce('fedapay', transactionId, {
          companyId: targetCompanyId,
          invoiceId: targetInvoice.id,
          amount,
          source: 'webhook-invoice',
        });

        if (!claimed) {
          return NextResponse.json({ success: true, alreadyProcessed: true });
        }

        const currentPaid = Number(targetInvoice.amount_paid || 0);
        const newPaid = currentPaid + amount;
        const totalAmount = Number(targetInvoice.total || 0);
        const isFullyPaid = totalAmount > 0 && newPaid >= totalAmount;

        await supabase
          .from('invoices')
          .update({
            amount_paid: newPaid,
            status: isFullyPaid ? 'paid' : targetInvoice.status,
            updated_at: new Date().toISOString(),
          } as any)
          .eq('id', targetInvoice.id)
          .eq('company_id', targetCompanyId);

        await supabase.from('payments').insert({
          invoice_id: targetInvoice.id,
          company_id: targetCompanyId,
          amount,
          payment_date: new Date().toISOString().split('T')[0],
          method: 'mobile_money',
          reference: `FedaPay: ${transactionId}`,
          notes: `Règlement automatique FedaPay • Tél: ${customerPhone} • Client: ${customerName}`,
        } as any);

        return NextResponse.json({
          success: true,
          action: 'invoice_updated',
          invoice_number: targetInvoice.invoice_number,
          amount_paid: newPaid,
          status: isFullyPaid ? 'paid' : targetInvoice.status,
        });
      }
    }

    return NextResponse.json({ success: true, action: 'ignored_unmatched' });
  } catch (error: any) {
    console.error('[FedaPay Webhook] Erreur interne :', error?.message || error);
    return NextResponse.json(
      { success: false, error: 'Webhook processing error' },
      { status: 500 }
    );
  }
}

export async function GET() {
  return NextResponse.json({
    status: 'active',
    endpoint: '/api/payments/fedapay/webhook',
    service: 'OMEGA FACTURE — FedaPay Webhook (Signed)',
    ready: true,
  });
}
