import { NextRequest, NextResponse } from 'next/server';
import {
  getAuthenticatedUser,
  getSupabaseAdmin,
  verifyCompanyMembership,
} from '@/lib/team/store';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuid(val: unknown): val is string {
  return typeof val === 'string' && UUID_REGEX.test(val.trim());
}

/**
 * POST /api/company/mutate
 * Point d'écriture centralisé et sécurisé pour tous les membres d'une entreprise :
 * - Vérifie le JWT Supabase + appartenance active + permissions RBAC
 * - Empêche tout IDOR inter-entreprises (client_id, invoice_id, invoice_items)
 * - Empêche les updates/deletes sans cible explicite
 * - Applique côté serveur le quota Plan Gratuit (5 factures / mois civil)
 * - Applique l'inaltérabilité OHADA sur les factures déjà soldées (`paid`)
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

    if (!isUuid(companyId) || !action) {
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

    // === CLIENTS ===
    if (action === 'add_client') {
      const insertPayload: Record<string, any> = {
        company_id: companyId,
        name: String(payload.name || '').trim(),
        company: payload.company || null,
        email: payload.email || null,
        phone: payload.phone || null,
        city: payload.city || null,
        country: payload.country || 'Bénin',
        tax_id: payload.taxId || null,
        avatar_url: payload.avatar || null,
      };
      if (!insertPayload.name) {
        return NextResponse.json({ success: false, error: 'Nom du client requis.' }, { status: 400 });
      }
      if (isUuid(payload.id)) insertPayload.id = payload.id;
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
      if (!isUuid(payload.id)) {
        return NextResponse.json({ success: false, error: 'Identifiant client invalide.' }, { status: 400 });
      }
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
      if (!isUuid(payload.id)) {
        return NextResponse.json({ success: false, error: 'Identifiant client invalide.' }, { status: 400 });
      }
      const { count: linkedInvoicesCount } = await admin
        .from('invoices')
        .select('id', { count: 'exact', head: true })
        .eq('company_id', companyId)
        .eq('client_id', payload.id);

      if ((linkedInvoicesCount || 0) > 0) {
        return NextResponse.json(
          {
            success: false,
            code: 'CLIENT_HAS_INVOICES',
            error: 'Impossible de supprimer ce client : des factures ou devis y sont rattachés (obligation de conservation comptable).',
          },
          { status: 409 }
        );
      }

      const { error } = await admin.from('clients').delete().eq('id', payload.id).eq('company_id', companyId);
      if (error) throw error;
      return NextResponse.json({ success: true });
    }

    // === PRODUITS ===
    if (action === 'add_product') {
      const insertPayload: Record<string, any> = {
        company_id: companyId,
        name: String(payload.name || '').trim(),
        price: Math.round(Number(payload.price || 0)),
        vat_rate: Number(payload.vat ?? 18),
        unit: payload.unit || 'prestation',
        category: payload.cat || 'Prestations',
        image_url: payload.image || null,
      };
      if (!insertPayload.name) {
        return NextResponse.json({ success: false, error: 'Nom du produit/service requis.' }, { status: 400 });
      }
      if (isUuid(payload.id)) insertPayload.id = payload.id;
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
      if (!isUuid(payload.id)) {
        return NextResponse.json({ success: false, error: 'Identifiant produit invalide.' }, { status: 400 });
      }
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
      if (!isUuid(payload.id)) {
        return NextResponse.json({ success: false, error: 'Identifiant produit invalide.' }, { status: 400 });
      }
      const { error } = await admin.from('products').delete().eq('id', payload.id).eq('company_id', companyId);
      if (error) throw error;
      return NextResponse.json({ success: true });
    }

    // === FACTURES & DEVIS ===
    if (action === 'add_invoice') {
      const inv = payload.invoice || {};
      const isQuote = inv.documentKind === 'quote' || inv.type === 'quote';

      // 1. Contrôle serveur STRICT du quota Plan Gratuit (5 factures par mois civil hors devis)
      if (access.effectivePlan === 'free' && !isQuote) {
        const now = new Date();
        const monthStart = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
        const nextMonthDate = new Date(now.getFullYear(), now.getMonth() + 1, 1);
        const nextMonthStart = `${nextMonthDate.getFullYear()}-${String(nextMonthDate.getMonth() + 1).padStart(2, '0')}-01`;

        const { count: monthInvoicesCount } = await admin
          .from('invoices')
          .select('id', { count: 'exact', head: true })
          .eq('company_id', companyId)
          .neq('type', 'quote')
          .gte('issue_date', monthStart)
          .lt('issue_date', nextMonthStart);

        if ((monthInvoicesCount || 0) >= 5) {
          return NextResponse.json(
            {
              success: false,
              code: 'FREE_QUOTA_REACHED',
              error: 'Quota mensuel atteint : le Plan Gratuit est limité à 5 factures par mois. Passez au Plan Pro pour facturer en illimité.',
            },
            { status: 403 }
          );
        }
      }

      // 2. Vérifier que client_id appartient bien à companyId (anti-IDOR)
      let verifiedClientId: string | null = null;
      if (isUuid(inv.clientId)) {
        const { data: cli } = await admin
          .from('clients')
          .select('id')
          .eq('id', inv.clientId)
          .eq('company_id', companyId)
          .maybeSingle();
        if (!cli) {
          return NextResponse.json(
            { success: false, error: 'Client introuvable dans cette entreprise.' },
            { status: 400 }
          );
        }
        verifiedClientId = cli.id;
      }

      const { data: invData, error: invErr } = await admin
        .from('invoices')
        .insert({
          id: isUuid(inv.id) ? inv.id : undefined,
          company_id: companyId,
          client_id: verifiedClientId,
          invoice_number: inv.number,
          type: isQuote ? 'quote' : inv.type || 'standard',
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
        const { error: itemsErr } = await admin.from('invoice_items').insert(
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
        if (itemsErr) throw itemsErr;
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
      const targetId = isUuid(payload.id) ? payload.id.trim() : '';
      const targetNumber = String(payload.previousInvoiceNumber || updates.number || '').trim();

      if (!targetId && !targetNumber) {
        return NextResponse.json(
          { success: false, error: 'Identifiant ou numéro de facture obligatoire.' },
          { status: 400 }
        );
      }

      // Vérifier STRICTEMENT l'existence et l'appartenance à companyId AVANT toute mutation (anti-IDOR + anti-mass-update)
      let findQuery = admin
        .from('invoices')
        .select('id, status, type, amount_paid')
        .eq('company_id', companyId);
      findQuery = targetId ? findQuery.eq('id', targetId) : findQuery.eq('invoice_number', targetNumber);
      const { data: existingInv } = await findQuery.maybeSingle();

      if (!existingInv) {
        return NextResponse.json(
          { success: false, error: 'Facture introuvable dans votre entreprise.' },
          { status: 404 }
        );
      }

      // Inaltérabilité OHADA : une facture déjà soldée (`paid`) ne peut plus être modifiée dans son contenu ni repassée en brouillon
      const isStructuralEdit =
        updates.items !== undefined ||
        updates.total !== undefined ||
        updates.subtotal !== undefined ||
        updates.number !== undefined ||
        updates.status === 'draft';

      if (existingInv.status === 'paid' && existingInv.type !== 'quote' && isStructuralEdit) {
        return NextResponse.json(
          {
            success: false,
            code: 'OHADA_IMMUTABLE_INVOICE',
            error: 'Conformité OHADA : une facture soldée est inaltérable et ne peut plus être modifiée.',
          },
          { status: 409 }
        );
      }

      // Vérifier quota Plan Gratuit lors d'une conversion Devis -> Facture
      if (
        access.effectivePlan === 'free' &&
        existingInv.type === 'quote' &&
        (updates.documentKind === 'invoice' || (updates.type && updates.type !== 'quote'))
      ) {
        const now = new Date();
        const monthStart = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
        const nextMonthDate = new Date(now.getFullYear(), now.getMonth() + 1, 1);
        const nextMonthStart = `${nextMonthDate.getFullYear()}-${String(nextMonthDate.getMonth() + 1).padStart(2, '0')}-01`;
        const { count: monthInvoicesCount } = await admin
          .from('invoices')
          .select('id', { count: 'exact', head: true })
          .eq('company_id', companyId)
          .neq('type', 'quote')
          .gte('issue_date', monthStart)
          .lt('issue_date', nextMonthStart);

        if ((monthInvoicesCount || 0) >= 5) {
          return NextResponse.json(
            {
              success: false,
              code: 'FREE_QUOTA_REACHED',
              error: 'Quota mensuel atteint (5 factures/mois sur le Plan Gratuit).',
            },
            { status: 403 }
          );
        }
      }

      const updatePayload: Record<string, any> = { updated_at: new Date().toISOString() };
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
      if (updates.currency !== undefined) updatePayload.currency = updates.currency;
      if (updates.documentKind !== undefined) {
        updatePayload.type = updates.type || (updates.documentKind === 'quote' ? 'quote' : 'standard');
      }

      // Persister aussi le changement de client (vérifié dans companyId)
      if (isUuid(updates.clientId)) {
        const { data: cli } = await admin
          .from('clients')
          .select('id')
          .eq('id', updates.clientId)
          .eq('company_id', companyId)
          .maybeSingle();
        if (cli) {
          updatePayload.client_id = cli.id;
        }
      }

      const { error: updErr } = await admin
        .from('invoices')
        .update(updatePayload as any)
        .eq('id', existingInv.id)
        .eq('company_id', companyId);
      if (updErr) throw updErr;

      // Mise à jour des lignes UNIQUEMENT sur existingInv.id déjà vérifié comme appartenant à companyId
      if (Array.isArray(updates.items) && updates.items.length > 0) {
        const newItems = updates.items.map((item: any, idx: number) => ({
          invoice_id: existingInv.id,
          description: item.description,
          quantity: Number(item.quantity || 1),
          unit_price: Math.round(Number(item.unitPrice || 0)),
          discount_pct: Number(item.discountPct || 0),
          vat_rate: Number(item.vatRate ?? 18),
          total: Math.round(Number(item.total || 0)),
          sort_order: idx + 1,
        }));

        const { data: oldItems } = await admin
          .from('invoice_items')
          .select('*')
          .eq('invoice_id', existingInv.id);

        const { error: delErr } = await admin
          .from('invoice_items')
          .delete()
          .eq('invoice_id', existingInv.id);
        if (delErr) throw delErr;

        const { error: insErr } = await admin.from('invoice_items').insert(newItems);
        if (insErr) {
          // Rollback best-effort des anciennes lignes si l'insertion échoue
          if (oldItems && oldItems.length > 0) {
            await admin.from('invoice_items').insert(
              oldItems.map(({ id: _id, ...rest }) => rest) as any
            );
          }
          throw insErr;
        }
      }

      return NextResponse.json({ success: true });
    }

    if (action === 'delete_invoice') {
      const targetId = isUuid(payload.id) ? payload.id.trim() : '';
      const targetNumber = String(payload.invoiceNumber || '').trim();

      if (!targetId && !targetNumber) {
        return NextResponse.json(
          { success: false, error: 'Identifiant ou numéro de facture requis pour la suppression.' },
          { status: 400 }
        );
      }

      let findQuery = admin
        .from('invoices')
        .select('id, status, type, amount_paid')
        .eq('company_id', companyId);
      findQuery = targetId ? findQuery.eq('id', targetId) : findQuery.eq('invoice_number', targetNumber);
      const { data: existingInv } = await findQuery.maybeSingle();

      if (!existingInv) {
        return NextResponse.json({ success: false, error: 'Facture introuvable.' }, { status: 404 });
      }

      // Inaltérabilité OHADA : interdiction de supprimer une facture soldée ou ayant reçu un encaissement
      if (existingInv.type !== 'quote' && (existingInv.status === 'paid' || Number(existingInv.amount_paid || 0) > 0)) {
        return NextResponse.json(
          {
            success: false,
            code: 'OHADA_IMMUTABLE_INVOICE',
            error: 'Conformité OHADA : impossible de supprimer une facture réglée ou partiellement encaissée.',
          },
          { status: 409 }
        );
      }

      const { error } = await admin
        .from('invoices')
        .delete()
        .eq('id', existingInv.id)
        .eq('company_id', companyId);
      if (error) throw error;
      return NextResponse.json({ success: true });
    }

    // === PAIEMENTS ===
    if (action === 'add_payment') {
      const p = payload.payment || {};
      const amount = Math.round(Number(p.amount || 0));
      if (!amount || amount <= 0) {
        return NextResponse.json({ success: false, error: 'Montant de paiement invalide.' }, { status: 400 });
      }

      let verifiedInvoiceId: string | null = null;
      if (isUuid(p.invoiceId)) {
        const { data: inv } = await admin
          .from('invoices')
          .select('id')
          .eq('id', p.invoiceId)
          .eq('company_id', companyId)
          .maybeSingle();
        if (!inv) {
          return NextResponse.json(
            { success: false, error: 'Facture introuvable dans cette entreprise.' },
            { status: 400 }
          );
        }
        verifiedInvoiceId = inv.id;
      }

      const { error } = await admin.from('payments').insert({
        company_id: companyId,
        invoice_id: verifiedInvoiceId,
        amount,
        method: p.method || 'mobile_money',
        reference: p.reference || '',
        payment_date: p.date || new Date().toISOString().split('T')[0],
      });
      if (error) throw error;
      return NextResponse.json({ success: true });
    }

    // === PROFIL ENTREPRISE (colonnes subscription_* STRICTEMENT interdites ici) ===
    if (action === 'update_company_profile') {
      const u = payload.updates || {};
      const compUpdates: Record<string, any> = { updated_at: new Date().toISOString() };
      if (u.organization !== undefined) compUpdates.name = u.organization;
      if (u.country !== undefined) compUpdates.country = u.country;
      if (u.defaultVatRate !== undefined) compUpdates.default_vat = Number(u.defaultVatRate);
      if (u.ifu !== undefined) compUpdates.ifu = u.ifu;
      if (u.rccm !== undefined) compUpdates.rccm = u.rccm;
      if (u.companyEmail !== undefined) compUpdates.email = u.companyEmail;
      else if (u.email !== undefined) compUpdates.email = u.email;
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
      { success: false, error: 'Erreur serveur lors de la sauvegarde.' },
      { status: 500 }
    );
  }
}
