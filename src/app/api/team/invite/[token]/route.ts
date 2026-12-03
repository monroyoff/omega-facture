import { NextRequest, NextResponse } from 'next/server';
import { createClient as createSupabaseJsClient } from '@supabase/supabase-js';
import {
  deleteInvitationToken,
  getCompanyPlanMaxUsers,
  getCompanyTeam,
  getInvitationByToken,
  getSupabaseAdmin,
  isPlanActive,
  saveCompanyTeam,
} from '@/lib/team/store';
import { TEAM_ROLE_DESCRIPTIONS, TEAM_ROLE_LABELS } from '@/lib/team/types';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * GET /api/team/invite/[token]
 * Retourne les informations publiques de l'invitation pour la page /invite/[token].
 */
export async function GET(
  _req: NextRequest,
  context: { params: { token: string } }
) {
  try {
    const token = (context?.params?.token || '').trim();
    const invitation = await getInvitationByToken(token);

    if (!invitation) {
      return NextResponse.json(
        {
          success: false,
          valid: false,
          error: 'Cette invitation est invalide, déjà utilisée ou a expiré.',
        },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      valid: true,
      companyId: invitation.companyId,
      companyName: invitation.companyName,
      email: invitation.email,
      role: invitation.role,
      roleLabel: TEAM_ROLE_LABELS[invitation.role],
      roleDescription: TEAM_ROLE_DESCRIPTIONS[invitation.role],
      invitedByName: invitation.invitedByName,
      expiresAt: invitation.expiresAt,
    });
  } catch (err: any) {
    console.error('[GET /api/team/invite/[token]] Erreur :', err?.message || err);
    return NextResponse.json(
      { success: false, valid: false, error: 'Impossible de vérifier cette invitation.' },
      { status: 500 }
    );
  }
}

/**
 * POST /api/team/invite/[token]
 * Accepte l'invitation :
 * - Si l'email n'a pas encore de compte : crée le compte Supabase Auth (email confirmé) et le rattache à l'entreprise.
 * - Si l'email existe déjà : vérifie le mot de passe, puis rattache le compte à l'entreprise.
 */
export async function POST(
  req: NextRequest,
  context: { params: { token: string } }
) {
  try {
    const token = (context?.params?.token || '').trim();
    const invitation = await getInvitationByToken(token);

    if (!invitation) {
      return NextResponse.json(
        { success: false, error: 'Cette invitation est invalide, déjà utilisée ou a expiré.' },
        { status: 404 }
      );
    }

    const body = await req.json();
    const firstName = String(body?.firstName || '').trim();
    const lastName = String(body?.lastName || '').trim();
    const password = String(body?.password || '').trim();

    if (!password || password.length < 8) {
      return NextResponse.json(
        { success: false, error: 'Veuillez choisir un mot de passe d’au moins 8 caractères.' },
        { status: 400 }
      );
    }

    const admin = getSupabaseAdmin();
    const { data: comp } = await admin
      .from('companies')
      .select('*')
      .eq('id', invitation.companyId)
      .maybeSingle();

    if (!comp) {
      return NextResponse.json(
        { success: false, error: 'L’entreprise associée à cette invitation n’existe plus.' },
        { status: 404 }
      );
    }

    const effectivePlan = isPlanActive(comp.subscription_plan, comp.subscription_status);
    const maxUsers = getCompanyPlanMaxUsers(effectivePlan);
    const team = await getCompanyTeam(comp.id, comp);

    // Vérifier que l'entreprise ne dépasse pas son quota (membres actifs hors cette invitation)
    if (team.members.length >= maxUsers) {
      return NextResponse.json(
        {
          success: false,
          error: `Le quota d’utilisateurs de l’entreprise (${maxUsers} max) est atteint. Demandez au gérant de libérer une place ou de passer à une formule supérieure.`,
        },
        { status: 403 }
      );
    }

    const invitedEmail = invitation.email.toLowerCase().trim();
    const computedName = `${firstName} ${lastName}`.trim() || invitedEmail.split('@')[0];

    let userId: string | null = null;
    let finalFirstName = firstName;
    let finalLastName = lastName;

    // 1. Tentative de création d'un nouveau compte collaborateur (email automatiquement vérifié)
    const { data: created, error: createErr } = await admin.auth.admin.createUser({
      email: invitedEmail,
      password,
      email_confirm: true,
      user_metadata: {
        firstName: firstName || computedName,
        lastName,
        organization: comp.name,
        country: comp.country || 'Bénin',
        defaultVatRate: typeof comp.default_vat === 'number' ? comp.default_vat : 18,
        email_verified: true,
        team_company_id: comp.id,
        team_role: invitation.role,
      },
      app_metadata: {
        team_company_id: comp.id,
        team_role: invitation.role,
      },
    });

    if (!createErr && created?.user) {
      userId = created.user.id;
    } else {
      // 2. Compte déjà existant : on vérifie obligatoirement son mot de passe avant de le rattacher !
      const anonClient = createSupabaseJsClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        { auth: { persistSession: false, autoRefreshToken: false } }
      );

      const { data: signInData, error: signInErr } = await anonClient.auth.signInWithPassword({
        email: invitedEmail,
        password,
      });

      if (signInErr || !signInData?.user) {
        return NextResponse.json(
          {
            success: false,
            error:
              'Un compte existe déjà avec cette adresse email. Veuillez saisir le mot de passe de votre compte existant pour rejoindre l’entreprise.',
          },
          { status: 401 }
        );
      }

      userId = signInData.user.id;
      const existingMeta = (signInData.user.user_metadata || {}) as Record<string, any>;
      const existingAppMeta = (signInData.user.app_metadata || {}) as Record<string, any>;
      finalFirstName = firstName || existingMeta.firstName || computedName;
      finalLastName = lastName || existingMeta.lastName || '';

      // Empêcher l'écrasement silencieux d'un compte déjà propriétaire d'une autre entreprise
      const { data: existingOwned } = await admin
        .from('companies')
        .select('id, name')
        .eq('user_id', userId)
        .neq('id', comp.id)
        .limit(1)
        .maybeSingle();

      if (existingOwned && body?.confirmCompanySwitch !== true) {
        return NextResponse.json(
          {
            success: false,
            code: 'EXISTING_COMPANY_OWNER',
            existingCompanyName: existingOwned.name,
            error: `Cet email est déjà propriétaire de l’entreprise « ${existingOwned.name} ». Utilisez une autre adresse email professionnelle pour rejoindre « ${comp.name} ».`,
          },
          { status: 409 }
        );
      }

      await admin.auth.admin.updateUserById(userId, {
        user_metadata: {
          ...existingMeta,
          firstName: finalFirstName,
          lastName: finalLastName,
          organization: comp.name,
          team_company_id: comp.id,
          team_role: invitation.role,
        },
        app_metadata: {
          ...existingAppMeta,
          team_company_id: comp.id,
          team_role: invitation.role,
        },
      });
    }

    // Ajouter dans team.members et retirer l'invitation consommée
    const fullName = `${finalFirstName} ${finalLastName}`.trim() || computedName;
    if (!team.members.some((m) => m.id === userId)) {
      team.members.push({
        id: userId,
        companyId: comp.id,
        email: invitedEmail,
        name: fullName,
        role: invitation.role,
        status: 'active',
        joinedAt: new Date().toISOString(),
        invitedBy: invitation.invitedByUserId,
      });
    }
    team.invitations = team.invitations.filter((inv) => inv.token !== token);
    await saveCompanyTeam(team);
    await deleteInvitationToken(token);

    return NextResponse.json({
      success: true,
      userId,
      email: invitedEmail,
      firstName: finalFirstName,
      lastName: finalLastName,
      name: fullName,
      companyId: comp.id,
      companyName: comp.name,
      country: comp.country || 'Bénin',
      defaultVatRate: typeof comp.default_vat === 'number' ? comp.default_vat : 18,
      plan: effectivePlan,
      role: invitation.role,
      roleLabel: TEAM_ROLE_LABELS[invitation.role],
    });
  } catch (err: any) {
    console.error('[POST /api/team/invite/[token]] Erreur :', err?.message || err);
    return NextResponse.json(
      { success: false, error: 'Impossible de finaliser votre adhésion à l’équipe.' },
      { status: 500 }
    );
  }
}
