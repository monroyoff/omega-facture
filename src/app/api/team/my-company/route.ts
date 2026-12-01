import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser, resolveUserCompanyAccess } from '@/lib/team/store';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * GET /api/team/my-company
 * Résout l'entreprise active de l'utilisateur authentifié (membre invité OU propriétaire)
 * ainsi que son rôle effectif et ses permissions.
 */
export async function GET(req: NextRequest) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!user) {
      return NextResponse.json({ success: false, error: 'Non authentifié.' }, { status: 401 });
    }

    const access = await resolveUserCompanyAccess(user);
    if (!access) {
      return NextResponse.json({ success: true, found: false });
    }

    const c = access.company;
    return NextResponse.json({
      success: true,
      found: true,
      companyId: access.companyId,
      companyName: c?.name || 'Mon Entreprise',
      role: access.role,
      roleLabel: access.roleLabel,
      isOwner: access.isOwner,
      plan: access.effectivePlan,
      maxUsers: access.maxUsers,
      subscriptionStatus: c?.subscription_status || undefined,
      subscriptionUpdatedAt: c?.subscription_updated_at || undefined,
      permissions: access.permissions,
      companyMeta: {
        name: c?.name || '',
        country: c?.country || 'Bénin',
        defaultVat: typeof c?.default_vat === 'number' ? c.default_vat : 18,
        ifu: c?.ifu || '',
        rccm: c?.rccm || '',
        email: c?.email || '',
        phone: c?.phone || '',
        address: c?.address || '',
        momoNumber: c?.momo_number || '',
      },
    });
  } catch (err: any) {
    console.warn('[/api/team/my-company] Erreur :', err?.message || err);
    return NextResponse.json(
      { success: false, error: 'Erreur lors de la résolution de l’entreprise.' },
      { status: 500 }
    );
  }
}
