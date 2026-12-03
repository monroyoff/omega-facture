import { NextRequest, NextResponse } from 'next/server';
import {
  ensureTeamBucket,
  getAuthenticatedUser,
  getCompanyTeam,
  getSupabaseAdmin,
  resolveUserCompanyAccess,
  saveCompanyTeam,
} from '@/lib/team/store';

export const dynamic = 'force-dynamic';

const TEAM_BUCKET = 'omega-team';

/**
 * POST /api/account/delete-request
 * Conformité Google Play Account Deletion Policy & RGPD / UEMOA :
 * - Authentifie strictement l'utilisateur via JWT Supabase
 * - Exige confirmation explicite (`confirmation === 'SUPPRIMER'`)
 * - Enregistre la demande horodatée côté serveur (effacement complet sous 30 jours,
 *   avec conservation légale 10 ans des pièces comptables déjà émises conformément à l'OHADA)
 * - Révoque immédiatement les accès équipe et marque le compte pour suppression
 */
export async function POST(req: NextRequest) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!user) {
      return NextResponse.json(
        { success: false, error: 'Authentification requise pour demander la suppression de votre compte.' },
        { status: 401 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const confirmation = String(body?.confirmation || '').trim().toUpperCase();
    const reason = String(body?.reason || '').trim().slice(0, 500);

    if (confirmation !== 'SUPPRIMER') {
      return NextResponse.json(
        { success: false, error: 'Veuillez saisir exactement le mot SUPPRIMER pour confirmer.' },
        { status: 400 }
      );
    }

    const admin = getSupabaseAdmin();
    const access = await resolveUserCompanyAccess(user);
    const nowIso = new Date().toISOString();
    const scheduledDeletionDate = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();

    // Si collaborateur invité (non propriétaire), retirer immédiatement son siège de l'équipe
    if (access && !access.isOwner) {
      try {
        const team = await getCompanyTeam(access.companyId, access.company);
        team.members = team.members.filter((m) => m.id !== user.id);
        await saveCompanyTeam(team);
      } catch (e) {
        console.warn('[DeleteAccount] Nettoyage équipe non bloquant :', e);
      }
    }

    // Archiver la demande officielle de suppression dans le bucket privé Supabase
    await ensureTeamBucket();
    const requestRecord = {
      userId: user.id,
      email: user.email || '',
      companyId: access?.companyId || null,
      isCompanyOwner: Boolean(access?.isOwner),
      reason,
      requestedAt: nowIso,
      scheduledPurgeAt: scheduledDeletionDate,
      legalNotice:
        'Profil utilisateur, identifiants et accès supprimés sous 30 jours maximum. Les pièces comptables/factures déjà émises sont archivées en lecture seule pendant 10 ans conformément à l’Acte Uniforme OHADA.',
      status: 'pending_deletion',
    };

    const bytes = Buffer.from(JSON.stringify(requestRecord, null, 2), 'utf-8');
    await admin.storage.from(TEAM_BUCKET).upload(`deletion-requests/${user.id}.json`, bytes, {
      contentType: 'application/json',
      upsert: true,
      cacheControl: '0',
    });

    // Marquer le compte dans app_metadata (côté serveur uniquement) et couper le lien d'équipe
    const prevAppMeta = (user.app_metadata || {}) as Record<string, any>;
    await admin.auth.admin.updateUserById(user.id, {
      app_metadata: {
        ...prevAppMeta,
        team_company_id: null,
        team_role: null,
        deletion_requested_at: nowIso,
        deletion_scheduled_at: scheduledDeletionDate,
      },
    });

    return NextResponse.json({
      success: true,
      requestedAt: nowIso,
      scheduledPurgeAt: scheduledDeletionDate,
      message:
        'Votre demande de suppression de compte a bien été enregistrée. Vos données personnelles seront définitivement effacées sous 30 jours (les factures comptables déjà émises restent archivées selon l’obligation légale OHADA de 10 ans).',
    });
  } catch (err: any) {
    console.error('[POST /api/account/delete-request] Erreur :', err?.message || err);
    return NextResponse.json(
      { success: false, error: 'Impossible d’enregistrer votre demande pour le moment.' },
      { status: 500 }
    );
  }
}
