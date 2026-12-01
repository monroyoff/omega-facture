import { NextRequest, NextResponse } from 'next/server';
import {
  getAuthenticatedUser,
  getSupabaseAdmin,
  verifyCompanyMembership,
} from '@/lib/team/store';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * POST /api/company/mutate
 * Point d'écriture centralisé et sécurisé pour tous les membres d'une même entreprise.
 * - Vérifie le JWT Supabase (Bearer ou cookies SSR)
 * - Vérifie l'appartenance active à companyId (propriétaire OU membre invité)
 * - Applique strictement les permissions du rôle (owner, admin, accountant, sales, viewer)
 * - Exécute la mutation dans Supabase sous le company_id partagé
 */
export async function POST(req: NextRequest) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!user) {
      return NextResponse.json({ success: false, error: 'Authentification requise.' }, { status: 401 });
    }

    const body = await req.json();
    const companyId = String(body?.companyId || '').trim();
    const action = String(body?.action || '').trim();
    const payload = body?.payload || {};

    if (!companyId || companyId.length !== 36 || !action) {
      return NextResponse.json({ success: false, error: 'Paramètres de mutation invalides.' }, { status: 400 });
    }

    const access = await verifyCompanyMembership(user, companyId);
    if (!access) {
      return NextResponse.json(
        { success: false, error: 'Accès refusé : vous n’appartenez pas à cette entreprise.' },
        { status: 403 }
      );
    }

    const perms = access.permissions;
    const admin = getSupabaseAdmin();

    // Vérification fine des permissions par action
    switch (action) {
      case 'add_client':
      case 'update_client':
        if (!perms.canManageClients) {
          return NextResponse.json({ success: false, error: 'Votre rôle ne permet pas de modifier les clients.' }, { status: 403 });
        }
        break;
      case 'delete_client':
        if (!perms.canDeleteClients) {
          return NextResponse.json({ success: false, error: 'Votre rôle ne permet pas de supprimer un client.' }, { status: 403 });
        }
        break;
      case 'add_product':
      case 'update_product':
      case 'delete_product':
        if (!perms.canManageProducts) {
          return NextResponse.json({ success: false, error: 'Votre rôle ne permet pas de modifier le catalogue.' }, { status: 403 });
        }
        break;
      case 'add_invoice':
        if (!perms.canCreateInvoices) {
          return NextResponse.json({ success: false, error: 'Votre rôle est en lecture seule.' }, { status: 403 });
        }
        break;
      case 'update_invoice':
        if (!perms.canEditInvoices) {
          return NextResponse.json({ success: false, error: 'Votre rôle ne permet pas de modifier une facture.' }, { status: 403 });
        }
        break;
      case 'delete_invoice':
        if (!perms.canDeleteInvoices) {
          return NextResponse.json({ success: false, error: 'Votre rôle ne permet pas de supprimer une facture.' }, { status: 403 });
        }
        break;
      case 'add_payment':
        if (!perms.canRecordPayments) {
          return NextResponse.json({ success: false, error: 'Votre rôle ne permet pas d’enregistrer des paiements.' }, { status: 403 });
        }
        break;
      case 'update_company_profile':
        if (!perms.canEditSettings) {
          return NextResponse.json({ success: false, error: 'Seul un Administrateur peut modifier les paramètres de l’entreprise.' }, { status: 403 });
        }
        break;
      default:
        return NextResponse.json({ success: false, error: `Action non supportée : ${action}` }, { status: 400 });
    }

    // Exécution sécurisée strictement scopée sur companyId
    if (action === 'add_client') {
      const insertPayload: Record<string, any> = {
        company_id: companyId,
        name: payload.name,
        company: payload.company || null,
        email: payload.email || null,
        phone: payload.phone || null,
        city: payload.city || null,
        country: payload.country || 'Bénin',
        tax_id: payload.taxId || null,
        avatar_url: payload.avatar || null,
      };
      if (payload.id && String(payload.id).length === 36) insertPayload.id = payload.id;
      const { data, error } = await admin.from('clients').insert(insertPayload as any).select().single();
      if (error) throw error;
      return NextResponse.json({
        success: true,
        data: {
          id: data.id,
          name: data.name,
          company: data.company || '',
          email: data.email || '',
          phone: data.phone || '',
          city: data.city || '',
          country: data.country || 'Bénin',
          taxId: data.tax_id || undefined,
          avatar: data.avatar_url || undefined,
        },
      });
    }

    if (action === 'update_client') {
      const updates: Record<string, any> = {};
      if (payload.updates?.name !== undefined) updates.name = payload.updates.name;
      if (payload.updates?.company !== undefined) updates.company = payload.updates.company;
      if (payload.updates?.email !== undefined) updates.email = payload.updates.email;
      if (payload.updates?.phone !== undefined) updates.phone = payload.updates.phone;
      if (payload.updates?.city !== undefined) updates.city = payload.updates.city;
      if (payload.updates?.country !== undefined) updates.country = payload.updates.country;
      if (payload.updates?.taxId !== undefined) updates.tax_id = payload.updates.taxId;
      if (payload.updates?.avatar !== undefined) updates.avatar_url = payload.updates.avatar;
      if (Object.keys(updates).length > 0) {
        const { error } = await admin.from('clients').update(updates as any).eq('id', payload.id).eq('company_id', companyId);
        if (error) throw error;
      }
      return NextResponse.json({ success: true });
    }

    if (action === 'delete_client') {
      const { error } = await admin.from('clients').delete().eq('id', payload.id).eq('company_id', companyId);
      if (error) throw error;
      return NextResponse.json({ success: true });
    }

    if (action === 'add_product') {
      const insertPayload: Record<string, any> = {
        company_id: companyId,
        name: payload.name,
        price: Math.round(Number(payload.price || 0)),
        vat_rate: Number(payload.vat ?? 18),
        unit: payload.unit || 'prestation',
        category: payload.cat || 'Prestations',
        image_url: payload.image || null,
      };
      if (payload.id && String(payload.id).length === 36) insertPayload.id = payload.id;
      const { data, error } = await admin.from('products').insert(insertPayload as any).select().single();
      if (error) throw error;
      return NextResponse.json({
        success: true,
        data: {
          id: data.id,
          name: data.name,
          price: Number(data.price),
          vat: Number(data.vat_rate),
          unit: data.unit,
          cat: data.category,
          image: data.image_url || undefined,
        },
      });
    }

    if (action === 'update_product') {
      const updates: Record<string, any> = {};
      if (payload.updates?.name !== undefined) updates.name = payload.updates.name;
      if (payload.updates?.price !== undefined) updates.price = Math.round(Number(payload.updates.price));
      if (payload.updates?.vat !== undefined) updates.vat_rate = Number(payload.updates.vat);
      if (payload.updates?.unit !== undefined) updates.unit = payload.updates.unit;
      if (payload.updates?.cat !== undefined) updates.category = payload.updates.cat;
      if (payload.updates?.image !== undefined) updates.image_url = payload.updates.image;
      if (Object.keys(updates).length > 0) {
        const { error } = await admin.from('products').update(updates as any).eq('id', payload.id).eq('company_id', companyId);
        if (error) throw error;
      }
      return NextResponse.json({ success: true });
    }

    if (action === 'delete_product') {
      const { error } = await admin.from('products').delete().eq('id', payload.id).eq('company_id', companyId);
      if (error) throw error;
      return NextResponse.json({ success: true });
    }

    if (action === 'add_invoice') {
      const inv = payload.invoice || {};
      const { data: invData, error: invErr } = await admin
        .from('invoices')
        .insert({
          id: inv.id && String(inv.id).includes('-') && String(inv.id).length === 36 ? inv.id : undefined,
          company_id: companyId,
          client_id: inv.clientId && String(inv.clientId).length === 36 ? inv.clientId : null,
          invoice_number: inv.number,
          type: inv.type || 'standard',
          status: inv.status || 'draft',
          currency: inv.currency || 'XOF',
          issue_date: inv.issueDate,
          due_date: inv.dueDate,
          subtotal: Math.round(Number(inv.subtotal || 0)),
          discount: Math.round(Number(inv.discount || 0)),
          vat_amount: Math.round(Number(inv.vatAmount || 0)),
          total: Math.round(Number(inv.total || 0)),
          amount_paid: Math.round(Number(inv.amountPaid || 0)),
          notes: inv.notes || null,
          recurrence_config: inv.recurrence || null,
        } as any)
        .select()
        .single();
      if (invErr) throw invErr;

      if (Array.isArray(inv.items) && inv.items.length > 0) {
        await admin.from('invoice_items').insert(
          inv.items.map((item: any, idx: number) => ({
            invoice_id: invData.id,
            description: item.description,
            quantity: Number(item.quantity || 1),
            unit_price: Math.round(Number(item.unitPrice || 0)),
            discount_pct: Number(item.discountPct || 0),
            vat_rate: Number(item.vatRate ?? 18),
            total: Math.round(Number(item.total || 0)),
            sort_order: idx + 1,
          }))
        );
      }

      if (Array.isArray(inv.splitSchedule) && inv.splitSchedule.length > 0) {
        await admin.from('invoice_installments').insert(
          inv.splitSchedule.map((s: any) => ({
            invoice_id: invData.id,
            label: s.label,
            percentage: Number(s.percentage || 0),
            amount: Math.round(Number(s.amount || 0)),
            due_date: s.dueDate,
            status: 'pending',
          }))
        );
      }

      return NextResponse.json({ success: true, id: invData.id });
    }

    if (action === 'update_invoice') {
      const updates = payload.updates || {};
      const updatePayload: Record<string, any> = {};
      if (updates.status !== undefined) updatePayload.status = updates.status;
      if (updates.amountPaid !== undefined) updatePayload.amount_paid = Math.round(Number(updates.amountPaid));
      if (updates.total !== undefined) updatePayload.total = Math.round(Number(updates.total));
      if (updates.subtotal !== undefined) updatePayload.subtotal = Math.round(Number(updates.subtotal));
      if (updates.discount !== undefined) updatePayload.discount = Math.round(Number(updates.discount));
      if (updates.vatAmount !== undefined) updatePayload.vat_amount = Math.round(Number(updates.vatAmount));
      if (updates.dueDate !== undefined) updatePayload.due_date = updates.dueDate;
      if (updates.issueDate !== undefined) updatePayload.issue_date = updates.issueDate;
      if (updates.notes !== undefined) updatePayload.notes = updates.notes;
      if (updates.number !== undefined) updatePayload.invoice_number = updates.number;
      if (updates.documentKind !== undefined) {
        updatePayload.type = updates.type || (updates.documentKind === 'quote' ? 'quote' : 'standard');
      }

      if (Object.keys(updatePayload).length > 0) {
        let query = admin.from('invoices').update(updatePayload as any).eq('company_id', companyId);
        if (payload.id && String(payload.id).length === 36) {
          query = query.eq('id', payload.id);
        } else if (payload.previousInvoiceNumber) {
          query = query.eq('invoice_number', payload.previousInvoiceNumber);
        } else if (updates.number) {
          query = query.eq('invoice_number', updates.number);
        }
        const { error } = await query;
        if (error) throw error;
      }

      if (Array.isArray(updates.items) && updates.items.length > 0 && payload.id && String(payload.id).length === 36) {
        await admin.from('invoice_items').delete().eq('invoice_id', payload.id);
        await admin.from('invoice_items').insert(
          updates.items.map((item: any, idx: number) => ({
            invoice_id: payload.id,
            description: item.description,
            quantity: Number(item.quantity || 1),
            unit_price: Math.round(Number(item.unitPrice || 0)),
            discount_pct: Number(item.discountPct || 0),
            vat_rate: Number(item.vatRate ?? 18),
            total: Math.round(Number(item.total || 0)),
            sort_order: idx + 1,
          }))
        );
      }

      return NextResponse.json({ success: true });
    }

    if (action === 'delete_invoice') {
      let query = admin.from('invoices').delete().eq('company_id', companyId);
      if (payload.id && String(payload.id).length === 36) {
        query = query.eq('id', payload.id);
      } else if (payload.invoiceNumber) {
        query = query.eq('invoice_number', payload.invoiceNumber);
      }
      const { error } = await query;
      if (error) throw error;
      return NextResponse.json({ success: true });
    }

    if (action === 'add_payment') {
      const p = payload.payment || {};
      const { error } = await admin.from('payments').insert({
        company_id: companyId,
        invoice_id: p.invoiceId && String(p.invoiceId).length === 36 ? p.invoiceId : null,
        amount: Math.round(Number(p.amount || 0)),
        method: p.method,
        reference: p.reference,
        payment_date: p.date,
      });
      if (error) throw error;
      return NextResponse.json({ success: true });
    }

    if (action === 'update_company_profile') {
      const u = payload.updates || {};
      const compUpdates: Record<string, any> = { updated_at: new Date().toISOString() };
      if (u.organization !== undefined) compUpdates.name = u.organization;
      if (u.country !== undefined) compUpdates.country = u.country;
      if (u.defaultVatRate !== undefined) compUpdates.default_vat = Number(u.defaultVatRate);
      if (u.ifu !== undefined) compUpdates.ifu = u.ifu;
      if (u.rccm !== undefined) compUpdates.rccm = u.rccm;
      if (u.email !== undefined) compUpdates.email = u.email;
      if (u.phone !== undefined) compUpdates.phone = u.phone;
      if (u.address !== undefined) compUpdates.address = u.address;
      if (u.momoNumber !== undefined) compUpdates.momo_number = u.momoNumber;

      const { error } = await admin.from('companies').update(compUpdates as any).eq('id', companyId);
      if (error) throw error;
      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error('[POST /api/company/mutate] Erreur :', err?.message || err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Erreur lors de la sauvegarde.' },
      { status: 500 }
    );
  }
}
