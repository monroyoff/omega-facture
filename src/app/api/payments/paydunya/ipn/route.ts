import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { getSupabaseAdmin } from '@/lib/team/store';
import { timingSafeEqualStr } from '@/lib/security/server-security';
import {
  claimPaymentTransactionOnce,
  computeExtendedExpiry,
  logSubscriptionBillingReceipt,
  normalizePaidPlan,
  resolveVerifiedDurationFromAmount,
} from '@/lib/payments/idempotency';

export const dynamic = 'force-dynamic';

/**
 * Endpoint IPN PayDunya durci :
 * - Hash SHA-512 strictement obligatoire (aucun bypass si absent, zéro clé en dur)
 * - Idempotence anti-rejeu atomique
 * - Correction colonne `total` (au lieu de `total_amount`) + scoping `company_id`
 * - Abonnements SaaS archivés hors de `public.payments`
 */
export async function POST(req: NextRequest) {
  try {
    const contentType = req.headers.get('content-type') || '';
    let payload: any = {};

    if (contentType.includes('application/json')) {
      payload = await req.json();
    } else if (
      contentType.includes('application/x-www-form-urlencoded') ||
      contentType.includes('multipart/form-data')
    ) {
      const formData = await req.formData();
      const entries: Record<string, any> = {};
      formData.forEach((value, key) => {
        entries[key] = value;
      });
      if (entries.data && typeof entries.data === 'string') {
        try {
          payload = { data: JSON.parse(entries.data) };
        } catch {
          payload = entries;
        }
      } else {
        payload = entries;
      }
    } else {
      const rawText = await req.text();
      try {
        payload = JSON.parse(rawText);
      } catch {
        const params = new URLSearchParams(rawText);
        payload = Object.fromEntries(params.entries());
      }
    }

    const data = payload.data || payload;
    const invoiceData = data.invoice || {};
    const customData = data.custom_data || {};
    const status = String(data.status || '').toLowerCase();
    const token = String(invoiceData.token || data.token || '').trim();
    const receivedHash = String(data.hash || '').trim();

    // 1. Vérification cryptographique SHA-512 STRICTEMENT OBLIGATOIRE (zéro clé en dur, zéro bypass)
    const masterKey = (process.env.PAYDUNYA_MASTER_KEY || '').trim();
    if (!masterKey || !receivedHash || !token) {
      console.warn('[PayDunya IPN] Rejet : masterKey, hash ou token manquant.');
      return NextResponse.json(
        { error: 'Missing or unconfigured PayDunya signature' },
        { status: 401 }
      );
    }

    const computedHashMasterOnly = crypto
      .createHash('sha512')
      .update(masterKey)
      .digest('hex');
    const computedHashWithToken = crypto
      .createHash('sha512')
      .update(masterKey + token)
      .digest('hex');

    const validHash =
      timingSafeEqualStr(computedHashMasterOnly, receivedHash) ||
      timingSafeEqualStr(computedHashWithToken, receivedHash);

    if (!validHash) {
      console.warn('[PayDunya IPN] Signature SHA-512 invalide.');
      return NextResponse.json(
        { error: 'Invalid PayDunya Hash Signature' },
        { status: 401 }
      );
    }

    if (status === 'completed' || status === 'success') {
      const amountPaid = Math.round(Number(invoiceData.total_amount || data.total_amount || 0));
      const transactionId = String(
        invoiceData.palco_transaction_id || invoiceData.transaction_id || token
      ).trim();
      const customerName = invoiceData.customer?.name || customData.customer_name || 'Client PayDunya';
      const customerPhone = invoiceData.customer?.phone || customData.customer_phone || '';
      const invoiceId = String(customData.invoice_id || customData.invoiceId || '').trim();
      const invoiceNumber = String(customData.invoice_number || customData.invoiceNumber || '').trim();
      const companyId = String(customData.company_id || customData.companyId || '').trim();
      const userId = String(customData.user_id || customData.userId || '').trim();
      const requestedPlan = normalizePaidPlan(customData.plan);

      const supabase = getSupabaseAdmin();

      // Cas 1 : Abonnement SaaS
      if (requestedPlan) {
        const verifiedTier = resolveVerifiedDurationFromAmount(
          requestedPlan,
          amountPaid,
          customData.duration
        );
        if (!verifiedTier) {
          return NextResponse.json({ error: 'Insufficient amount for plan' }, { status: 400 });
        }

        let targetCompany: any = null;
        if (companyId.length === 36) {
          const { data: comp } = await supabase
            .from('companies')
            .select('id, subscription_plan, subscription_status')
            .eq('id', companyId)
            .maybeSingle();
          targetCompany = comp;
        } else if (userId.length === 36) {
          const { data: comp } = await supabase
            .from('companies')
            .select('id, subscription_plan, subscription_status')
            .eq('user_id', userId)
            .maybeSingle();
          targetCompany = comp;
        }

        if (!targetCompany?.id) {
          return NextResponse.json({ error: 'Company not found' }, { status: 404 });
        }

        const claimed = await claimPaymentTransactionOnce('paydunya', transactionId, {
          companyId: targetCompany.id,
          plan: requestedPlan,
          amount: amountPaid,
          source: 'ipn',
        });

        if (!claimed) {
          return new NextResponse('OK', { status: 200, headers: { 'Content-Type': 'text/plain' } });
        }

        const now = new Date();
        const expiresAt = computeExtendedExpiry(
          targetCompany.subscription_status,
          targetCompany.subscription_plan,
          requestedPlan,
          verifiedTier.durationDays
        );

        await supabase
          .from('companies')
          .update({
            subscription_plan: requestedPlan,
            subscription_status: `active|expires:${expiresAt}`,
            subscription_updated_at: now.toISOString(),
            updated_at: now.toISOString(),
          } as any)
          .eq('id', targetCompany.id);

        await logSubscriptionBillingReceipt(targetCompany.id, 'paydunya', transactionId, {
          plan: requestedPlan,
          duration: verifiedTier.duration,
          durationDays: verifiedTier.durationDays,
          amount: amountPaid,
          expiresAt,
          customerName,
          customerPhone,
          source: 'ipn',
        });

        return new NextResponse('OK', { status: 200, headers: { 'Content-Type': 'text/plain' } });
      }

      // Cas 2 : Règlement d'une facture client (strictement scopé par company_id + colonne `total`)
      let targetInvoice: any = null;
      if (invoiceId.length === 36) {
        let q = supabase.from('invoices').select('*').eq('id', invoiceId);
        if (companyId.length === 36) q = q.eq('company_id', companyId);
        const { data: inv } = await q.maybeSingle();
        targetInvoice = inv;
      } else if (invoiceNumber && companyId.length === 36) {
        const { data: inv } = await supabase
          .from('invoices')
          .select('*')
          .eq('invoice_number', invoiceNumber)
          .eq('company_id', companyId)
          .maybeSingle();
        targetInvoice = inv;
      }

      if (targetInvoice) {
        const claimed = await claimPaymentTransactionOnce('paydunya', transactionId, {
          companyId: targetInvoice.company_id,
          invoiceId: targetInvoice.id,
          amount: amountPaid,
          source: 'ipn-invoice',
        });

        if (!claimed) {
          return new NextResponse('OK', { status: 200, headers: { 'Content-Type': 'text/plain' } });
        }

        const previousPaid = Number(targetInvoice.amount_paid || 0);
        const newTotalPaid = previousPaid + amountPaid;
        const invoiceTotal = Number(targetInvoice.total || 0);
        const isFullyPaid = invoiceTotal > 0 && newTotalPaid >= invoiceTotal;

        await supabase
          .from('invoices')
          .update({
            amount_paid: newTotalPaid,
            status: isFullyPaid ? 'paid' : targetInvoice.status === 'draft' ? 'sent' : targetInvoice.status,
            updated_at: new Date().toISOString(),
          } as any)
          .eq('id', targetInvoice.id)
          .eq('company_id', targetInvoice.company_id);

        await supabase.from('payments').insert({
          company_id: targetInvoice.company_id,
          invoice_id: targetInvoice.id,
          amount: amountPaid,
          method: 'mobile_money',
          reference: `PayDunya: ${transactionId}`,
          payment_date: new Date().toISOString().split('T')[0],
          notes: `Règlement automatique PayDunya IPN • Tél: ${customerPhone} • Client: ${customerName}`,
        } as any);
      }
    }

    return new NextResponse('OK', {
      status: 200,
      headers: { 'Content-Type': 'text/plain' },
    });
  } catch (error: any) {
    console.error('[PayDunya IPN] Erreur interne :', error?.message || error);
    return NextResponse.json({ success: false, error: 'Internal IPN Error' }, { status: 500 });
  }
}

export async function GET() {
  return NextResponse.json({
    status: 'active',
    endpoint: '/api/payments/paydunya/ipn',
    service: 'OMEGA FACTURE — PayDunya IPN Webhook (Signed)',
    ready: true,
  });
}
