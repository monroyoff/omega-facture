import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { createClient as createServerSupabase } from '@/lib/supabase/server';
import { createClient as createSupabaseJsClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/supabase/database.types';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function normalizeEtag(val: string | null): string {
  if (!val) return '';
  return val.trim().replace(/^W\//i, '').replace(/^"+|"+$/g, '');
}

/**
 * GET /api/sync?companyId=<uuid>
 * Endpoint de synchronisation anti-fuite de bande passante (100% conforme RLS multi-tenant) :
 * - Authentifie strictement la requête (Bearer JWT ou cookies SSR Supabase)
 * - Interroge les 5 tables Supabase en parallèle sous l'identité auth.uid() de l'utilisateur
 * - Calcule un ETag cryptographique déterministe (zéro champ volatil)
 * - Si If-None-Match correspond -> HTTP 304 Not Modified avec STRICTEMENT 0 octet transféré
 */
export async function GET(req: NextRequest) {
  try {
    const companyId = (req.nextUrl.searchParams.get('companyId') || '').trim();
    if (!companyId || !UUID_REGEX.test(companyId)) {
      return NextResponse.json(
        { success: false, error: 'Paramètre companyId invalide ou manquant.' },
        { status: 400 }
      );
    }

    const authHeader = req.headers.get('authorization');
    const hasBearer = Boolean(authHeader && authHeader.toLowerCase().startsWith('bearer '));

    const supabase = hasBearer
      ? createSupabaseJsClient<Database>(
          process.env.NEXT_PUBLIC_SUPABASE_URL!,
          process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
          {
            global: {
              headers: {
                Authorization: authHeader!,
              },
            },
            auth: {
              persistSession: false,
              autoRefreshToken: false,
            },
          }
        )
      : createServerSupabase();

    // Vérification stricte de la session authentifiée (respect intégral de RLS multi-tenant)
    const {
      data: { user },
      error: authErr,
    } = await supabase.auth.getUser();

    if (authErr || !user) {
      return NextResponse.json(
        { success: false, error: 'Authentification requise pour la synchronisation.' },
        { status: 401 }
      );
    }

    const [clientsRes, productsRes, invoicesRes, paymentsRes, companyRes] = await Promise.all([
      supabase.from('clients').select('*').eq('company_id', companyId).order('name'),
      supabase.from('products').select('*').eq('company_id', companyId).order('name'),
      supabase
        .from('invoices')
        .select('*, invoice_items (*), invoice_installments (*)')
        .eq('company_id', companyId)
        .order('issue_date', { ascending: false }),
      supabase
        .from('payments')
        .select('*, invoices (invoice_number, client_id)')
        .eq('company_id', companyId)
        .order('payment_date', { ascending: false }),
      supabase
        .from('companies')
        .select('subscription_plan, subscription_status, subscription_updated_at')
        .eq('id', companyId)
        .maybeSingle(),
    ]);

    if (clientsRes.error) throw clientsRes.error;
    if (productsRes.error) throw productsRes.error;
    if (invoicesRes.error) throw invoicesRes.error;
    if (paymentsRes.error) throw paymentsRes.error;

    const clients = (clientsRes.data || []).map((c) => ({
      id: c.id,
      name: c.name,
      company: c.company || '',
      email: c.email || '',
      phone: c.phone || '',
      city: c.city || '',
      country: c.country || 'Bénin',
      taxId: c.tax_id || undefined,
      avatar: c.avatar_url || undefined,
    }));

    const clientMap = new Map(clients.map((c) => [c.id, c]));

    const products = (productsRes.data || []).map((p) => ({
      id: p.id,
      name: p.name,
      price: Number(p.price),
      vat: Number(p.vat_rate),
      unit: p.unit,
      cat: p.category,
      image: p.image_url || undefined,
    }));

    const invoices = (invoicesRes.data || []).map((inv: any) => {
      const client = (inv.client_id ? clientMap.get(inv.client_id) : undefined) || {
        id: inv.client_id || 'unknown',
        name: 'Client Inconnu',
        company: 'Société',
        email: '',
        phone: '',
        city: 'Cotonou',
        country: 'Bénin',
      };

      const items = (inv.invoice_items || []).map((it: any) => ({
        id: it.id,
        description: it.description,
        quantity: Number(it.quantity),
        unitPrice: Number(it.unit_price),
        discountPct: Number(it.discount_pct),
        vatRate: Number(it.vat_rate),
        total: Number(it.total),
      }));

      const splitSchedule = (inv.invoice_installments || []).map((s: any) => ({
        id: s.id,
        label: s.label,
        percentage: Number(s.percentage),
        amount: Number(s.amount),
        dueDate: s.due_date,
      }));

      const isQuote = (inv.invoice_number || '').startsWith('DEV-') || inv.type === 'quote';

      return {
        id: inv.id,
        number: inv.invoice_number,
        documentKind: isQuote ? 'quote' : 'invoice',
        clientId: inv.client_id || '',
        client,
        issueDate: inv.issue_date,
        dueDate: inv.due_date,
        status: inv.status,
        currency: inv.currency,
        subtotal: Number(inv.subtotal),
        discount: Number(inv.discount),
        vatAmount: Number(inv.vat_amount),
        total: Number(inv.total),
        amountPaid: Number(inv.amount_paid),
        notes: inv.notes || undefined,
        type: isQuote ? 'standard' : inv.type || 'standard',
        splitSchedule: splitSchedule.length > 0 ? splitSchedule : undefined,
        recurrence: inv.recurrence_config || undefined,
        items,
      };
    });

    const payments = (paymentsRes.data || []).map((pay: any) => {
      const linkedInvoice = pay.invoices as any;
      const linkedClient = linkedInvoice?.client_id ? clientMap.get(linkedInvoice.client_id) : undefined;
      return {
        id: pay.id,
        invoiceId: pay.invoice_id || '',
        invoiceNumber: linkedInvoice?.invoice_number || 'N/A',
        clientName: linkedClient?.name || 'Client',
        amount: Number(pay.amount),
        method: pay.method,
        reference: pay.reference || 'REF-N/A',
        date: pay.payment_date,
      };
    });

    const comp = companyRes.data as any;
    const payload = {
      clients,
      products,
      invoices,
      payments,
      subscriptionPlan: comp?.subscription_plan || undefined,
      subscriptionStatus: comp?.subscription_status || undefined,
      subscriptionUpdatedAt: comp?.subscription_updated_at || undefined,
    };

    // Empreinte cryptographique déterministe (aucun champ volatil)
    const serialized = JSON.stringify(payload);
    const hash = crypto.createHash('md5').update(serialized).digest('hex');
    const etag = `"${hash}"`;

    // Vérification conditionnelle HTTP 304 Not Modified -> 0 octet transféré !
    const ifNoneMatch = normalizeEtag(req.headers.get('if-none-match'));
    const queryEtag = normalizeEtag(req.nextUrl.searchParams.get('etag'));

    if ((ifNoneMatch && ifNoneMatch === hash) || (queryEtag && queryEtag === hash)) {
      return new NextResponse(null, {
        status: 304,
        headers: {
          ETag: etag,
          'Cache-Control': 'private, no-cache, must-revalidate',
          Vary: 'If-None-Match, Authorization',
        },
      });
    }

    return NextResponse.json(
      {
        success: true,
        notModified: false,
        etag,
        ...payload,
      },
      {
        status: 200,
        headers: {
          ETag: etag,
          'Cache-Control': 'private, no-cache, must-revalidate',
          Vary: 'If-None-Match, Authorization',
        },
      }
    );
  } catch (err: any) {
    console.warn('[/api/sync] Erreur :', err?.message || err);
    return NextResponse.json(
      { success: false, error: 'Impossible de synchroniser les données.' },
      { status: 500 }
    );
  }
}
