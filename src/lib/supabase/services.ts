import { createClient } from './client';
import { Client, Invoice, InvoiceItem, InvoiceBillingType, SubscriptionPlan } from '@/lib/types';
import { Product, PaymentRecord } from '@/lib/store/invoice-context';
import type { TeamRole } from '@/lib/team/types';

export const DEFAULT_COMPANY_ID = 'c0000000-0000-0000-0000-000000000001';

export interface MyCompanyAccessInfo {
  found: boolean;
  companyId?: string;
  companyName?: string;
  role?: TeamRole;
  roleLabel?: string;
  isOwner?: boolean;
  plan?: SubscriptionPlan;
  maxUsers?: number;
  subscriptionStatus?: string;
  subscriptionUpdatedAt?: string;
  companyMeta?: {
    name?: string;
    country?: string;
    defaultVat?: number;
    ifu?: string;
    rccm?: string;
    email?: string;
    phone?: string;
    address?: string;
    momoNumber?: string;
  };
}

/**
 * Récupère les en-têtes d'authentification Bearer JWT de la session Supabase courante
 */
export async function getAuthHeaders(): Promise<Record<string, string>> {
  if (typeof window === 'undefined') return {};
  try {
    const supabaseClient = createClient();
    const { data } = await supabaseClient.auth.getSession();
    const token = data?.session?.access_token;
    return token ? { Authorization: `Bearer ${token}` } : {};
  } catch {
    return {};
  }
}

/**
 * Interroge /api/team/my-company pour résoudre l'entreprise partagée (membre invité OU propriétaire)
 */
export async function fetchMyCompanyAccess(): Promise<MyCompanyAccessInfo | null> {
  if (typeof window === 'undefined') return null;
  try {
    const headers = await getAuthHeaders();
    const res = await fetch('/api/team/my-company', {
      method: 'GET',
      cache: 'no-store',
      credentials: 'same-origin',
      headers,
    });
    if (!res.ok) return null;
    const json = await res.json();
    if (json && json.success) return json as MyCompanyAccessInfo;
    return null;
  } catch {
    return null;
  }
}

/**
 * Exécute une écriture sécurisée et vérifiée par rôle via /api/company/mutate
 */
async function callCompanyMutate(
  companyId: string | undefined,
  action: string,
  payload: Record<string, any>
): Promise<{ handled: boolean; ok: boolean; data?: any; error?: string; status?: number }> {
  if (typeof window === 'undefined' || !companyId || companyId.length !== 36) {
    return { handled: false, ok: false };
  }
  try {
    const authHeaders = await getAuthHeaders();
    const res = await fetch('/api/company/mutate', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders,
      },
      body: JSON.stringify({ companyId, action, payload }),
    });
    const json = await res.json().catch(() => ({}));
    if (res.ok && json?.success) {
      return { handled: true, ok: true, data: json.data, status: res.status };
    }
    // 403 = interdit par le rôle (ne surtout pas faire de fallback direct !)
    if (res.status === 403) {
      return { handled: true, ok: false, error: json?.error, status: 403 };
    }
    return { handled: false, ok: false, error: json?.error, status: res.status };
  } catch {
    return { handled: false, ok: false };
  }
}

/**
 * Récupère ou crée la société dédiée à un utilisateur authentifié.
 * Priorité absolue : vérifie d'abord si l'utilisateur est membre actif d'une équipe centralisée.
 */
export async function getOrCreateUserCompany(
  userId?: string,
  userOrg?: string,
  userEmail?: string,
  userCountry?: string,
  defaultVat?: number
): Promise<string> {
  // 0. Priorité absolue : résolution centralisée (membre invité OU propriétaire)
  const access = await fetchMyCompanyAccess();
  if (access?.found && access.companyId) {
    return access.companyId;
  }

  const supabase = createClient();

  // 1. Recherche par user_id
  if (userId && userId.length === 36) {
    try {
      const { data, error } = await supabase
        .from('companies')
        .select('id')
        .eq('user_id', userId)
        .maybeSingle();

      if (data?.id) return data.id;
    } catch (e) {
      console.warn('[getOrCreateUserCompany] lookup by user_id error:', e);
    }
  }

  // 2. Recherche par email
  if (userEmail) {
    try {
      const { data, error } = await supabase
        .from('companies')
        .select('id, user_id')
        .eq('email', userEmail.toLowerCase().trim())
        .maybeSingle();

      if (data?.id) {
        if (userId && userId.length === 36 && !data.user_id) {
          await supabase.from('companies').update({ user_id: userId } as any).eq('id', data.id);
        }
        return data.id;
      }
    } catch (e) {
      console.warn('[getOrCreateUserCompany] lookup by email error:', e);
    }
  }

  // 3. Création automatique de l'espace société pour ce nouvel utilisateur
  const newCompanyId = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : undefined;
  const standardVat = defaultVat !== undefined ? defaultVat : (userCountry?.toLowerCase().includes('niger') ? 19 : 18);
  try {
    const { data: newComp, error } = await supabase
      .from('companies')
      .insert({
        id: newCompanyId,
        user_id: userId && userId.length === 36 ? userId : null,
        name: userOrg || 'Mon Entreprise OMEGA',
        email: userEmail ? userEmail.toLowerCase().trim() : null,
        country: userCountry || 'Bénin',
        currency: 'XOF',
        default_vat: standardVat,
        invoice_prefix: 'FAC',
        payment_terms: 15,
      } as any)
      .select('id')
      .single();

    if (newComp?.id) return newComp.id;
  } catch (e) {
    console.warn('[getOrCreateUserCompany] insert company error:', e);
  }

  return DEFAULT_COMPANY_ID;
}

/**
 * Invalide l'ETag de synchronisation local d'une société après une écriture
 */
export function invalidateSyncEtag(companyId?: string) {
  if (typeof window === 'undefined') return;
  try {
    const targetCompanyId = companyId || DEFAULT_COMPANY_ID;
    localStorage.removeItem(`facturo:v1:${targetCompanyId}:sync_etag`);
  } catch {}
}

/**
 * Charge l'ensemble des données via /api/sync avec support natif ETag + HTTP 304 Not Modified (0 octet transféré)
 * Bascule automatiquement sur le client Supabase direct si l'endpoint API est indisponible.
 */
export async function fetchSupabaseData(
  companyId?: string,
  forceFull: boolean = false
): Promise<{
  notModified?: boolean;
  clients: Client[];
  products: Product[];
  invoices: Invoice[];
  payments: PaymentRecord[];
  memberRole?: TeamRole;
  memberRoleLabel?: string;
  isCompanyOwner?: boolean;
  companyName?: string;
  companyMeta?: MyCompanyAccessInfo['companyMeta'];
  subscriptionPlan?: SubscriptionPlan;
  subscriptionStatus?: string;
  subscriptionUpdatedAt?: string;
} | null> {
  const targetCompanyId = companyId || DEFAULT_COMPANY_ID;

  // 1. Voie prioritaire Anti-Fuite : GET /api/sync avec If-None-Match + Bearer JWT -> HTTP 304 Not Modified (0 octet)
  if (typeof window !== 'undefined') {
    try {
      const supabaseClient = createClient();
      const { data: sessionData } = await supabaseClient.auth.getSession();
      const accessToken = sessionData?.session?.access_token;

      const etagKey = `facturo:v1:${targetCompanyId}:sync_etag`;
      const savedEtag = !forceFull ? localStorage.getItem(etagKey) || '' : '';
      const res = await fetch(`/api/sync?companyId=${encodeURIComponent(targetCompanyId)}`, {
        method: 'GET',
        cache: 'no-cache',
        credentials: 'same-origin',
        headers: {
          ...(savedEtag ? { 'If-None-Match': savedEtag } : {}),
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
      });

      // ⚡ HTTP 304 Not Modified : 0 octet transféré ! Aucune donnée modifiée sur le serveur.
      if (res.status === 304) {
        return {
          notModified: true,
          clients: [],
          products: [],
          invoices: [],
          payments: [],
        };
      }

      if (res.ok) {
        const headerEtag = res.headers.get('etag');
        const json = await res.json();
        if (json && json.success) {
          const nextEtag = headerEtag || json.etag;
          if (nextEtag) {
            try {
              localStorage.setItem(etagKey, nextEtag);
            } catch {}
          }
          return {
            notModified: false,
            clients: json.clients || [],
            products: json.products || [],
            invoices: json.invoices || [],
            payments: json.payments || [],
            memberRole: json.memberRole,
            memberRoleLabel: json.memberRoleLabel,
            isCompanyOwner: json.isCompanyOwner,
            companyName: json.companyName,
            companyMeta: json.companyMeta,
            subscriptionPlan: json.subscriptionPlan,
            subscriptionStatus: json.subscriptionStatus,
            subscriptionUpdatedAt: json.subscriptionUpdatedAt,
          };
        }
      }
    } catch {
      // Fallback silencieux vers l'interrogation Supabase directe ci-dessous
    }
  }

  try {
    const supabase = createClient();

    // 1. Fetch Clients
    const { data: dbClients, error: clientsErr } = await supabase
      .from('clients')
      .select('*')
      .eq('company_id', targetCompanyId)
      .order('name');

    if (clientsErr) throw clientsErr;

    const clients: Client[] = (dbClients || []).map((c) => ({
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

    const clientMap = new Map<string, Client>(clients.map((c) => [c.id, c]));

    // 2. Fetch Products
    const { data: dbProducts, error: productsErr } = await supabase
      .from('products')
      .select('*')
      .eq('company_id', targetCompanyId)
      .order('name');

    if (productsErr) throw productsErr;

    const products: Product[] = (dbProducts || []).map((p) => ({
      id: p.id,
      name: p.name,
      price: Number(p.price),
      vat: Number(p.vat_rate),
      unit: p.unit,
      cat: p.category,
      image: p.image_url || undefined,
    }));

    // 3. Fetch Invoices with items & installments
    const { data: dbInvoices, error: invoicesErr } = await supabase
      .from('invoices')
      .select(`
        *,
        invoice_items (*),
        invoice_installments (*)
      `)
      .eq('company_id', targetCompanyId)
      .order('issue_date', { ascending: false });

    if (invoicesErr) throw invoicesErr;

    const invoices: Invoice[] = (dbInvoices || []).map((inv) => {
      const client = (inv.client_id ? clientMap.get(inv.client_id) : undefined) || {
        id: inv.client_id || 'unknown',
        name: 'Client Inconnu',
        company: 'Société',
        email: '',
        phone: '',
        city: 'Cotonou',
        country: 'Bénin',
      };

      const items: InvoiceItem[] = (inv.invoice_items || []).map((it) => ({
        id: it.id,
        description: it.description,
        quantity: Number(it.quantity),
        unitPrice: Number(it.unit_price),
        discountPct: Number(it.discount_pct),
        vatRate: Number(it.vat_rate),
        total: Number(it.total),
      }));

      const splitSchedule = (inv.invoice_installments || []).map((s) => ({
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
        status: inv.status as any,
        currency: inv.currency,
        subtotal: Number(inv.subtotal),
        discount: Number(inv.discount),
        vatAmount: Number(inv.vat_amount),
        total: Number(inv.total),
        amountPaid: Number(inv.amount_paid),
        notes: inv.notes || undefined,
        type: isQuote ? 'standard' : ((inv.type as InvoiceBillingType) || 'standard'),
        splitSchedule: splitSchedule.length > 0 ? splitSchedule : undefined,
        recurrence: (inv.recurrence_config as any) || undefined,
        items,
      };
    });

    // 4. Fetch Payments
    const { data: dbPayments, error: paymentsErr } = await supabase
      .from('payments')
      .select(`
        *,
        invoices (invoice_number, client_id)
      `)
      .eq('company_id', targetCompanyId)
      .order('payment_date', { ascending: false });

    if (paymentsErr) throw paymentsErr;

    const payments: PaymentRecord[] = (dbPayments || []).map((pay) => {
      const linkedInvoice = pay.invoices as any;
      const linkedClient = linkedInvoice?.client_id ? clientMap.get(linkedInvoice.client_id) : undefined;

      return {
        id: pay.id,
        invoiceId: pay.invoice_id || '',
        invoiceNumber: linkedInvoice?.invoice_number || 'N/A',
        clientName: linkedClient?.name || 'Client',
        amount: Number(pay.amount),
        method: pay.method as any,
        reference: pay.reference || 'REF-N/A',
        date: pay.payment_date,
      };
    });

    // 5. Fetch Company subscription plan and status
    let subscriptionPlan: SubscriptionPlan | undefined = undefined;
    let subscriptionStatus: string | undefined = undefined;
    let subscriptionUpdatedAt: string | undefined = undefined;
    try {
      const { data: comp } = await supabase
        .from('companies')
        .select('subscription_plan, subscription_status, subscription_updated_at')
        .eq('id', targetCompanyId)
        .maybeSingle();
      if (comp?.subscription_plan) {
        subscriptionPlan = comp.subscription_plan as SubscriptionPlan;
      }
      if (comp?.subscription_status) {
        subscriptionStatus = comp.subscription_status;
      }
      if (comp?.subscription_updated_at) {
        subscriptionUpdatedAt = comp.subscription_updated_at;
      }
    } catch (e) { }

    return { clients, products, invoices, payments, subscriptionPlan, subscriptionStatus, subscriptionUpdatedAt };
  } catch (err) {
    console.warn('[Supabase Services] Échec du chargement distant, bascule sur cache/mock :', err);
    return null;
  }
}

/**
 * Enregistre un nouveau client dans Supabase
 */
export async function supabaseAddClient(
  client: Omit<Client, 'id'> & { id?: string },
  companyId?: string
): Promise<Client | null> {
  const effectiveCompanyId = companyId || DEFAULT_COMPANY_ID;
  const proxied = await callCompanyMutate(effectiveCompanyId, 'add_client', client as any);
  if (proxied.handled) return proxied.ok ? (proxied.data as Client) : null;

  try {
    const supabase = createClient();
    const insertPayload: Record<string, any> = {
      company_id: effectiveCompanyId,
      name: client.name,
      company: client.company || null,
      email: client.email || null,
      phone: client.phone || null,
      city: client.city || null,
      country: client.country || 'Bénin',
      tax_id: client.taxId || null,
      avatar_url: client.avatar || null,
    };
    if (client.id && client.id.length === 36) {
      insertPayload.id = client.id;
    }

    const { data, error } = await supabase
      .from('clients')
      .insert(insertPayload as any)
      .select()
      .single();

    if (error) throw error;

    return {
      id: data.id,
      name: data.name,
      company: data.company || '',
      email: data.email || '',
      phone: data.phone || '',
      city: data.city || '',
      country: data.country || 'Bénin',
      taxId: data.tax_id || undefined,
      avatar: data.avatar_url || undefined,
    };
  } catch (err) {
    console.error('[Supabase Services] Erreur création client :', err);
    return null;
  }
}

/**
 * Enregistre un nouvel article dans Supabase
 */
export async function supabaseAddProduct(
  product: Omit<Product, 'id'> & { id?: string },
  companyId?: string
): Promise<Product | null> {
  const effectiveCompanyId = companyId || DEFAULT_COMPANY_ID;
  const proxied = await callCompanyMutate(effectiveCompanyId, 'add_product', product as any);
  if (proxied.handled) return proxied.ok ? (proxied.data as Product) : null;

  try {
    const supabase = createClient();
    const insertPayload: Record<string, any> = {
      company_id: effectiveCompanyId,
      name: product.name,
      price: Math.round(product.price),
      vat_rate: product.vat,
      unit: product.unit || 'prestation',
      category: product.cat || 'Prestations',
      image_url: product.image || null,
    };
    if (product.id && product.id.length === 36) {
      insertPayload.id = product.id;
    }

    const { data, error } = await supabase
      .from('products')
      .insert(insertPayload as any)
      .select()
      .single();

    if (error) throw error;

    return {
      id: data.id,
      name: data.name,
      price: Number(data.price),
      vat: Number(data.vat_rate),
      unit: data.unit,
      cat: data.category,
      image: data.image_url || undefined,
    };
  } catch (err) {
    console.error('[Supabase Services] Erreur création produit :', err);
    return null;
  }
}

/**
 * Enregistre une nouvelle facture avec ses lignes et échéancier
 */
export async function supabaseAddInvoice(
  invoice: Invoice,
  companyId?: string
): Promise<boolean> {
  const effectiveCompanyId = companyId || DEFAULT_COMPANY_ID;
  const proxied = await callCompanyMutate(effectiveCompanyId, 'add_invoice', { invoice });
  if (proxied.handled) return proxied.ok;

  try {
    const supabase = createClient();

    // 1. Insert invoice
    const { data: invData, error: invErr } = await supabase
      .from('invoices')
      .insert({
        id: invoice.id.includes('-') && invoice.id.length === 36 ? invoice.id : undefined,
        company_id: effectiveCompanyId,
        client_id: invoice.clientId && invoice.clientId.length === 36 ? invoice.clientId : null,
        invoice_number: invoice.number,
        type: invoice.type || 'standard',
        status: invoice.status || 'draft',
        currency: invoice.currency || 'XOF',
        issue_date: invoice.issueDate,
        due_date: invoice.dueDate,
        subtotal: Math.round(invoice.subtotal),
        discount: Math.round(invoice.discount || 0),
        vat_amount: Math.round(invoice.vatAmount),
        total: Math.round(invoice.total),
        amount_paid: Math.round(invoice.amountPaid || 0),
        notes: invoice.notes || null,
        recurrence_config: (invoice.recurrence as any) || null,
      })
      .select()
      .single();

    if (invErr) throw invErr;

    const invoiceId = invData.id;

    // 2. Insert line items
    if (invoice.items && invoice.items.length > 0) {
      const itemsToInsert = invoice.items.map((item, idx) => ({
        invoice_id: invoiceId,
        description: item.description,
        quantity: item.quantity,
        unit_price: Math.round(item.unitPrice),
        discount_pct: item.discountPct || 0,
        vat_rate: item.vatRate || 18,
        total: Math.round(item.total),
        sort_order: idx + 1,
      }));

      const { error: itemsErr } = await supabase.from('invoice_items').insert(itemsToInsert);
      if (itemsErr) console.warn('[Supabase Services] Erreur insertion items :', itemsErr);
    }

    // 3. Insert installments if any
    if (invoice.splitSchedule && invoice.splitSchedule.length > 0) {
      const installmentsToInsert = invoice.splitSchedule.map((s) => ({
        invoice_id: invoiceId,
        label: s.label,
        percentage: s.percentage,
        amount: Math.round(s.amount),
        due_date: s.dueDate,
        status: 'pending',
      }));

      const { error: instErr } = await supabase.from('invoice_installments').insert(installmentsToInsert);
      if (instErr) console.warn('[Supabase Services] Erreur insertion échéances :', instErr);
    }

    return true;
  } catch (err) {
    console.error('[Supabase Services] Erreur création facture :', err);
    return false;
  }
}

/**
 * Enregistre un règlement dans Supabase
 */
export async function supabaseAddPayment(
  payment: Omit<PaymentRecord, 'id'>,
  companyId?: string
): Promise<boolean> {
  const effectiveCompanyId = companyId || DEFAULT_COMPANY_ID;
  const proxied = await callCompanyMutate(effectiveCompanyId, 'add_payment', { payment });
  if (proxied.handled) return proxied.ok;

  try {
    const supabase = createClient();
    const { error } = await supabase.from('payments').insert({
      company_id: effectiveCompanyId,
      invoice_id: payment.invoiceId && payment.invoiceId.length === 36 ? payment.invoiceId : null,
      amount: Math.round(payment.amount),
      method: payment.method,
      reference: payment.reference,
      payment_date: payment.date,
    });

    if (error) throw error;
    return true;
  } catch (err) {
    console.error('[Supabase Services] Erreur enregistrement paiement :', err);
    return false;
  }
}

/**
 * Met à jour une facture dans Supabase
 */
export async function supabaseUpdateInvoice(
  id: string,
  updates: Partial<Invoice>,
  previousInvoiceNumber?: string,
  companyId?: string
): Promise<boolean> {
  if (companyId) {
    const proxied = await callCompanyMutate(companyId, 'update_invoice', { id, updates, previousInvoiceNumber });
    if (proxied.handled) return proxied.ok;
  }
  try {
    const supabase = createClient();
    const updatePayload: Record<string, any> = {};

    if (updates.status !== undefined) updatePayload.status = updates.status;
    if (updates.amountPaid !== undefined) updatePayload.amount_paid = Math.round(updates.amountPaid);
    if (updates.total !== undefined) updatePayload.total = Math.round(updates.total);
    if (updates.subtotal !== undefined) updatePayload.subtotal = Math.round(updates.subtotal);
    if (updates.discount !== undefined) updatePayload.discount = Math.round(updates.discount);
    if (updates.vatAmount !== undefined) updatePayload.vat_amount = Math.round(updates.vatAmount);
    if (updates.dueDate !== undefined) updatePayload.due_date = updates.dueDate;
    if (updates.issueDate !== undefined) updatePayload.issue_date = updates.issueDate;
    if (updates.notes !== undefined) updatePayload.notes = updates.notes;
    if (updates.number !== undefined) updatePayload.invoice_number = updates.number;
    if (updates.documentKind !== undefined) {
      updatePayload.type = updates.type || (updates.documentKind === 'quote' ? 'quote' : 'standard');
    }

    if (Object.keys(updatePayload).length === 0) return true;

    let query = supabase.from('invoices').update(updatePayload as any);
    if (id.includes('-') && id.length === 36) {
      query = query.eq('id', id);
    } else if (previousInvoiceNumber) {
      query = query.eq('invoice_number', previousInvoiceNumber);
    } else if (updates.number) {
      query = query.eq('invoice_number', updates.number);
    } else {
      return false;
    }

    const { error } = await query;
    if (error) throw error;

    // Mise à jour des articles si fournis
    if (updates.items && updates.items.length > 0 && id.includes('-') && id.length === 36) {
      try {
        await supabase.from('invoice_items').delete().eq('invoice_id', id);
        const itemsToInsert = updates.items.map((item, idx) => ({
          invoice_id: id,
          description: item.description,
          quantity: item.quantity,
          unit_price: Math.round(item.unitPrice),
          discount_pct: item.discountPct || 0,
          vat_rate: item.vatRate || 18,
          total: Math.round(item.total),
          sort_order: idx + 1,
        }));
        await supabase.from('invoice_items').insert(itemsToInsert);
      } catch (itemErr) {
        console.warn('[Supabase Services] Erreur mise à jour articles facture :', itemErr);
      }
    }

    return true;
  } catch (err) {
    console.error('[Supabase Services] Erreur mise à jour facture :', err);
    return false;
  }
}

/**
 * Supprime une facture dans Supabase (cascade les lignes et règlements)
 */
export async function supabaseDeleteInvoice(id: string, invoiceNumber?: string, companyId?: string): Promise<boolean> {
  if (companyId) {
    const proxied = await callCompanyMutate(companyId, 'delete_invoice', { id, invoiceNumber });
    if (proxied.handled) return proxied.ok;
  }
  try {
    const supabase = createClient();
    let query = supabase.from('invoices').delete();
    if (id.includes('-') && id.length === 36) {
      query = query.eq('id', id);
    } else if (invoiceNumber) {
      query = query.eq('invoice_number', invoiceNumber);
    } else {
      return false;
    }

    const { error } = await query;
    if (error) throw error;
    return true;
  } catch (err) {
    console.error('[Supabase Services] Erreur suppression facture :', err);
    return false;
  }
}

/**
 * Met à jour un client dans Supabase
 */
export async function supabaseUpdateClient(
  id: string,
  updates: Partial<Client>,
  companyId?: string
): Promise<boolean> {
  if (companyId) {
    const proxied = await callCompanyMutate(companyId, 'update_client', { id, updates });
    if (proxied.handled) return proxied.ok;
  }
  try {
    const supabase = createClient();
    const payload: Record<string, any> = {};

    if (updates.name !== undefined) payload.name = updates.name;
    if (updates.company !== undefined) payload.company = updates.company;
    if (updates.email !== undefined) payload.email = updates.email;
    if (updates.phone !== undefined) payload.phone = updates.phone;
    if (updates.city !== undefined) payload.city = updates.city;
    if (updates.country !== undefined) payload.country = updates.country;
    if (updates.taxId !== undefined) payload.tax_id = updates.taxId;
    if (updates.avatar !== undefined) payload.avatar_url = updates.avatar;

    if (Object.keys(payload).length === 0) return true;

    const { error } = await supabase.from('clients').update(payload as any).eq('id', id);
    if (error) throw error;
    return true;
  } catch (err) {
    console.error('[Supabase Services] Erreur mise à jour client :', err);
    return false;
  }
}

/**
 * Supprime un client dans Supabase
 */
export async function supabaseDeleteClient(id: string, companyId?: string): Promise<boolean> {
  if (companyId) {
    const proxied = await callCompanyMutate(companyId, 'delete_client', { id });
    if (proxied.handled) return proxied.ok;
  }
  try {
    const supabase = createClient();
    const { error } = await supabase.from('clients').delete().eq('id', id);
    if (error) throw error;
    return true;
  } catch (err) {
    console.error('[Supabase Services] Erreur suppression client :', err);
    return false;
  }
}

/**
 * Met à jour un produit/service dans Supabase
 */
export async function supabaseUpdateProduct(
  id: string,
  updates: Partial<Product>
): Promise<boolean> {
  try {
    const supabase = createClient();
    const payload: Record<string, any> = {};

    if (updates.name !== undefined) payload.name = updates.name;
    if (updates.price !== undefined) payload.price = Math.round(updates.price);
    if (updates.vat !== undefined) payload.vat_rate = updates.vat;
    if (updates.unit !== undefined) payload.unit = updates.unit;
    if (updates.cat !== undefined) payload.category = updates.cat;
    if (updates.image !== undefined) payload.image_url = updates.image;

    if (Object.keys(payload).length === 0) return true;

    const { error } = await supabase.from('products').update(payload as any).eq('id', id);
    if (error) throw error;
    return true;
  } catch (err) {
    console.error('[Supabase Services] Erreur mise à jour produit :', err);
    return false;
  }
}

/**
 * Supprime un produit dans Supabase
 */
export async function supabaseDeleteProduct(id: string, companyId?: string): Promise<boolean> {
  if (companyId) {
    const proxied = await callCompanyMutate(companyId, 'delete_product', { id });
    if (proxied.handled) return proxied.ok;
  }
  try {
    const supabase = createClient();
    const { error } = await supabase.from('products').delete().eq('id', id);
    if (error) throw error;
    return true;
  } catch (err) {
    console.error('[Supabase Services] Erreur suppression produit :', err);
    return false;
  }
}

/**
 * Met à jour le plan d'abonnement d'une entreprise dans Supabase de façon garantie et persistante
 * Enregistre le plan et la date d'expiration exacte sous format 'active|expires:ISO' ou 'expired'
 */
export async function supabaseUpdateCompanySubscription(
  companyId: string,
  plan: SubscriptionPlan,
  durationDays: number = 30
): Promise<boolean> {
  try {
    const supabase = createClient();
    const now = new Date();
    const isFree = plan === 'free';
    const expiresAt = isFree
      ? now.toISOString()
      : new Date(now.getTime() + durationDays * 24 * 60 * 60 * 1000).toISOString();
    const statusVal = isFree ? 'expired' : `active|expires:${expiresAt}`;

    const { error } = await supabase
      .from('companies')
      .update({
        subscription_plan: plan,
        subscription_status: statusVal,
        subscription_updated_at: now.toISOString(),
        updated_at: now.toISOString(),
      })
      .eq('id', companyId);

    if (error) {
      console.warn('[Supabase Services] Erreur mise à jour plan abonnement :', error);
      return false;
    }
    return true;
  } catch (err) {
    console.error('[Supabase Services] Exception mise à jour abonnement :', err);
    return false;
  }
}

/**
 * Synchronise les coordonnées de l'entreprise vers Supabase (pour tous les membres de l'équipe)
 */
export async function supabaseUpdateCompanyProfile(
  companyId: string,
  updates: Record<string, any>
): Promise<boolean> {
  const proxied = await callCompanyMutate(companyId, 'update_company_profile', { updates });
  return proxied.handled && proxied.ok;
}



