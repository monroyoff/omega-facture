import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import {
  deleteInvitationToken,
  getAuthenticatedUser,
  getCompanyTeam,
  getSupabaseAdmin,
  resolveUserCompanyAccess,
  saveCompanyTeam,
  saveInvitationToken,
} from '@/lib/team/store';
import {
  InvitableTeamRole,
  TEAM_ROLE_LABELS,
  TeamInvitation,
} from '@/lib/team/types';
import { sendTeamInvitationEmail } from '@/lib/team/email';
import { getCanonicalAppUrl } from '@/lib/security/server-security';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const VALID_INVITABLE_ROLES: InvitableTeamRole[] = ['admin', 'accountant', 'sales', 'viewer'];
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function getPublicBaseUrl(): string {
  return getCanonicalAppUrl();
}

/**
 * GET /api/team
 * Retourne la liste complète des membres actifs, invitations en attente et quota du forfait.
 */
export async function GET(req: NextRequest) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!user) {
      return NextResponse.json({ success: false, error: 'Authentification requise.' }, { status: 401 });
    }

    const access = await resolveUserCompanyAccess(user);
    if (!access) {
      return NextResponse.json(
        { success: false, error: 'Aucune entreprise rattachée à ce compte.' },
        { status: 404 }
      );
    }

    const team = await getCompanyTeam(access.companyId, access.company);
    const activeMembersCount = team.members.filter((m) => m.status === 'active').length;
    const pendingInvitationsCount = team.invitations.length;
    const seatsUsed = activeMembersCount + pendingInvitationsCount;
    const baseUrl = getPublicBaseUrl();

    return NextResponse.json({
      success: true,
      companyId: access.companyId,
      companyName: access.company?.name || 'Mon Entreprise',
      plan: access.effectivePlan,
      maxUsers: access.maxUsers,
      activeMembersCount,
      pendingInvitationsCount,
      seatsUsed,
      remainingSeats: Math.max(0, access.maxUsers - seatsUsed),
      currentUserId: user.id,
      currentUserRole: access.role,
      currentUserRoleLabel: access.roleLabel,
      isOwner: access.isOwner,
      canManageTeam: access.permissions.canManageTeam,
      members: team.members.map((m) => ({
        ...m,
        roleLabel: TEAM_ROLE_LABELS[m.role] || m.role,
      })),
      // Ne jamais exposer les tokens ni les liens d'invitation aux membres non-admins
      invitations: access.permissions.canManageTeam
        ? team.invitations.map((inv) => ({
            ...inv,
            roleLabel: TEAM_ROLE_LABELS[inv.role] || inv.role,
            inviteUrl: `${baseUrl}/invite/${inv.token}`,
          }))
        : [],
    });
  } catch (err: any) {
    console.error('[GET /api/team] Erreur :', err?.message || err);
    return NextResponse.json(
      { success: false, error: 'Impossible de charger les membres de l’équipe.' },
      { status: 500 }
    );
  }
}

/**
 * POST /api/team
 * Invite un collaborateur par email dans l'entreprise centralisée.
 * Applique strictement le plafond de la formule (Gratuit: 1, Pro: 2, Business: 10).
 */
export async function POST(req: NextRequest) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!user) {
      return NextResponse.json({ success: false, error: 'Authentification requise.' }, { status: 401 });
    }

    const access = await resolveUserCompanyAccess(user);
    if (!access) {
      return NextResponse.json(
        { success: false, error: 'Aucune entreprise active détectée.' },
        { status: 404 }
      );
    }

    if (!access.permissions.canManageTeam) {
      return NextResponse.json(
        {
          success: false,
          error: 'Seul le Propriétaire ou un Administrateur peut inviter des collaborateurs.',
        },
        { status: 403 }
      );
    }

    const body = await req.json();
    const rawEmail = String(body?.email || '').trim().toLowerCase();
    const requestedRole = String(body?.role || 'sales').trim().toLowerCase() as InvitableTeamRole;

    if (!rawEmail || !EMAIL_REGEX.test(rawEmail)) {
      return NextResponse.json(
        { success: false, error: 'Veuillez renseigner une adresse email valide.' },
        { status: 400 }
      );
    }

    if (!VALID_INVITABLE_ROLES.includes(requestedRole)) {
      return NextResponse.json(
        { success: false, error: 'Rôle invalide sélectionné.' },
        { status: 400 }
      );
    }

    const team = await getCompanyTeam(access.companyId, access.company);

    // Vérifier les doublons
    if (team.members.some((m) => m.email.toLowerCase() === rawEmail)) {
      return NextResponse.json(
        { success: false, error: 'Cet utilisateur fait déjà partie de votre entreprise.' },
        { status: 409 }
      );
    }
    if (team.invitations.some((inv) => inv.email.toLowerCase() === rawEmail)) {
      return NextResponse.json(
        {
          success: false,
          error: 'Une invitation est déjà en attente pour cette adresse email. Vous pouvez copier son lien ci-dessous.',
        },
        { status: 409 }
      );
    }

    // Contrôle STRICT du quota selon le forfait actif
    const seatsUsed = team.members.length + team.invitations.length;
    if (seatsUsed >= access.maxUsers) {
      const msg =
        access.effectivePlan === 'free'
          ? 'Le Plan Gratuit est limité à 1 utilisateur. Passez au Plan Pro (2 utilisateurs) ou Business (jusqu’à 10 membres) pour inviter votre équipe.'
          : access.effectivePlan === 'pro'
          ? 'Limite atteinte : votre Plan Pro inclut 2 utilisateurs maximum (vous + 1 collaborateur). Passez au Plan Business pour ajouter jusqu’à 10 membres.'
          : 'Limite atteinte : votre Plan Business inclut jusqu’à 10 membres maximum.';
      return NextResponse.json(
        { success: false, code: 'SEAT_LIMIT_REACHED', plan: access.effectivePlan, maxUsers: access.maxUsers, error: msg },
        { status: 403 }
      );
    }

    const userMeta = (user.user_metadata || {}) as Record<string, any>;
    const inviterName =
      `${userMeta.firstName || ''} ${userMeta.lastName || ''}`.trim() ||
      access.company?.name ||
      user.email ||
      'Le Gérant';

    const token = crypto.randomBytes(24).toString('hex');
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000).toISOString();

    const invitation: TeamInvitation = {
      id: crypto.randomUUID(),
      token,
      companyId: access.companyId,
      companyName: access.company?.name || 'Mon Entreprise',
      email: rawEmail,
      role: requestedRole,
      invitedByUserId: user.id,
      invitedByName: inviterName,
      createdAt: now.toISOString(),
      expiresAt,
    };

    team.invitations.push(invitation);
    await saveCompanyTeam(team);
    await saveInvitationToken(invitation);

    const baseUrl = getPublicBaseUrl();
    const inviteUrl = `${baseUrl}/invite/${token}`;

    // Envoi de l'email d'invitation professionnel (non bloquant si SMTP indisponible)
    const emailResult = await sendTeamInvitationEmail({
      toEmail: rawEmail,
      companyName: invitation.companyName,
      invitedByName: inviterName,
      role: requestedRole,
      inviteUrl,
    });

    return NextResponse.json({
      success: true,
      invitation: {
        ...invitation,
        roleLabel: TEAM_ROLE_LABELS[requestedRole],
        inviteUrl,
      },
      emailSent: emailResult.sent,
      emailProvider: emailResult.provider || null,
    });
  } catch (err: any) {
    console.error('[POST /api/team] Erreur :', err?.message || err);
    return NextResponse.json(
      { success: false, error: 'Impossible de créer l’invitation.' },
      { status: 500 }
    );
  }
}

/**
 * PATCH /api/team
 * Modifie le rôle d'un membre existant (interdit de modifier le propriétaire).
 */
export async function PATCH(req: NextRequest) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!user) {
      return NextResponse.json({ success: false, error: 'Authentification requise.' }, { status: 401 });
    }

    const access = await resolveUserCompanyAccess(user);
    if (!access || !access.permissions.canManageTeam) {
      return NextResponse.json(
        { success: false, error: 'Droits insuffisants pour modifier les rôles.' },
        { status: 403 }
      );
    }

    const body = await req.json();
    const memberId = String(body?.memberId || '').trim();
    const newRole = String(body?.role || '').trim().toLowerCase() as InvitableTeamRole;

    if (!memberId || !VALID_INVITABLE_ROLES.includes(newRole)) {
      return NextResponse.json({ success: false, error: 'Paramètres invalides.' }, { status: 400 });
    }

    const team = await getCompanyTeam(access.companyId, access.company);
    const target = team.members.find((m) => m.id === memberId);

    if (!target) {
      return NextResponse.json({ success: false, error: 'Membre introuvable.' }, { status: 404 });
    }
    if (target.role === 'owner' || target.id === access.company?.user_id) {
      return NextResponse.json(
        { success: false, error: 'Le rôle du Propriétaire principal ne peut pas être modifié.' },
        { status: 403 }
      );
    }
    if (target.role === 'admin' && !access.isOwner) {
      return NextResponse.json(
        { success: false, error: 'Seul le Propriétaire peut modifier le rôle d’un autre Administrateur.' },
        { status: 403 }
      );
    }

    target.role = newRole;
    await saveCompanyTeam(team);

    // Synchroniser app_metadata sur Supabase Auth
    try {
      const admin = getSupabaseAdmin();
      const { data: existingAuth } = await admin.auth.admin.getUserById(target.id);
      const prevAppMeta = (existingAuth?.user?.app_metadata || {}) as Record<string, any>;
      await admin.auth.admin.updateUserById(target.id, {
        app_metadata: {
          ...prevAppMeta,
          team_company_id: access.companyId,
          team_role: newRole,
        },
      });
    } catch (e) {
      console.warn('[PATCH /api/team] app_metadata sync warning:', e);
    }

    return NextResponse.json({
      success: true,
      member: {
        ...target,
        roleLabel: TEAM_ROLE_LABELS[newRole],
      },
    });
  } catch (err: any) {
    console.error('[PATCH /api/team] Erreur :', err?.message || err);
    return NextResponse.json({ success: false, error: 'Impossible de mettre à jour le rôle.' }, { status: 500 });
  }
}

/**
 * DELETE /api/team?memberId=... ou ?invitationId=...
 * Révoque un membre (libère immédiatement sa place et coupe son accès) ou annule une invitation.
 */
export async function DELETE(req: NextRequest) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!user) {
      return NextResponse.json({ success: false, error: 'Authentification requise.' }, { status: 401 });
    }

    const access = await resolveUserCompanyAccess(user);
    if (!access || !access.permissions.canManageTeam) {
      return NextResponse.json(
        { success: false, error: 'Droits insuffisants pour gérer l’équipe.' },
        { status: 403 }
      );
    }

    const memberId = (req.nextUrl.searchParams.get('memberId') || '').trim();
    const invitationId = (req.nextUrl.searchParams.get('invitationId') || '').trim();

    const team = await getCompanyTeam(access.companyId, access.company);

    if (invitationId) {
      const inv = team.invitations.find((i) => i.id === invitationId);
      if (!inv) {
        return NextResponse.json({ success: false, error: 'Invitation introuvable.' }, { status: 404 });
      }
      team.invitations = team.invitations.filter((i) => i.id !== invitationId);
      await saveCompanyTeam(team);
      await deleteInvitationToken(inv.token);
      return NextResponse.json({ success: true, removed: 'invitation' });
    }

    if (memberId) {
      const target = team.members.find((m) => m.id === memberId);
      if (!target) {
        return NextResponse.json({ success: false, error: 'Membre introuvable.' }, { status: 404 });
      }
      if (target.role === 'owner' || target.id === access.company?.user_id) {
        return NextResponse.json(
          { success: false, error: 'Impossible de retirer le Propriétaire principal de l’entreprise.' },
          { status: 403 }
        );
      }
      if (target.role === 'admin' && !access.isOwner) {
        return NextResponse.json(
          { success: false, error: 'Seul le Propriétaire peut révoquer un Administrateur.' },
          { status: 403 }
        );
      }

      team.members = team.members.filter((m) => m.id !== memberId);
      await saveCompanyTeam(team);

      // Couper immédiatement le rattachement dans Supabase Auth app_metadata
      try {
        const admin = getSupabaseAdmin();
        const { data: existingAuth } = await admin.auth.admin.getUserById(target.id);
        const prevAppMeta = (existingAuth?.user?.app_metadata || {}) as Record<string, any>;
        await admin.auth.admin.updateUserById(target.id, {
          app_metadata: {
            ...prevAppMeta,
            team_company_id: null,
            team_role: null,
          },
        });
      } catch (e) {
        console.warn('[DELETE /api/team] app_metadata revoke warning:', e);
      }

      return NextResponse.json({ success: true, removed: 'member' });
    }

    return NextResponse.json(
      { success: false, error: 'Veuillez préciser memberId ou invitationId.' },
      { status: 400 }
    );
  } catch (err: any) {
    console.error('[DELETE /api/team] Erreur :', err?.message || err);
    return NextResponse.json({ success: false, error: 'Erreur lors de la suppression.' }, { status: 500 });
  }
}
