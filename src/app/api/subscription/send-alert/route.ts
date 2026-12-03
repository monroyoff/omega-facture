import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser, resolveUserCompanyAccess } from '@/lib/team/store';
import { sendSubscriptionAlertEmail } from '@/lib/email/subscription-alerts';
import { getDaysRemainingUntilExpiry } from '@/lib/subscription/durations';
import { timingSafeEqualStr } from '@/lib/security/server-security';

export const dynamic = 'force-dynamic';

/**
 * Route POST /api/subscription/send-alert
 * Sécurisée : requiert soit un Bearer CRON_SECRET serveur, soit une session Supabase authentifiée
 * dont l'alerte est envoyée exclusivement vers l'email vérifié de son propre compte/entreprise.
 */
export async function POST(req: NextRequest) {
  try {
    const authHeader = (req.headers.get('authorization') || '').trim();
    const cronSecret = (process.env.CRON_SECRET || '').trim();
    const isCron =
      Boolean(cronSecret) &&
      authHeader.toLowerCase().startsWith('bearer ') &&
      timingSafeEqualStr(authHeader.slice(7), cronSecret);

    const body = await req.json().catch(() => ({}));

    if (isCron) {
      const { email, name, planName, daysRemaining, expiresAtFormatted } = body;
      if (!email || typeof email !== 'string' || !email.includes('@')) {
        return NextResponse.json(
          { success: false, error: 'Email manquant ou invalide.' },
          { status: 400 }
        );
      }

      const result = await sendSubscriptionAlertEmail({
        to: email,
        recipientName: String(name || 'Abonné OMEGA FACTURE'),
        planName: String(planName || 'Plan Business'),
        daysRemaining: typeof daysRemaining === 'number' ? daysRemaining : 1,
        expiresAtFormatted: String(expiresAtFormatted || 'prochainement'),
      });
      return NextResponse.json(result);
    }

    // Mode utilisateur authentifié : uniquement pour sa propre entreprise (aucun relais email ouvert)
    const user = await getAuthenticatedUser(req);
    if (!user) {
      return NextResponse.json(
        { success: false, error: 'Authentification requise.' },
        { status: 401 }
      );
    }

    const access = await resolveUserCompanyAccess(user);
    if (!access) {
      return NextResponse.json(
        { success: false, error: 'Aucune entreprise rattachée.' },
        { status: 404 }
      );
    }

    const targetEmail = (user.email || access.company?.email || '').trim();
    if (!targetEmail || !targetEmail.includes('@') || targetEmail.endsWith('@phone.omegafacture.site')) {
      return NextResponse.json(
        { success: false, error: 'Aucune adresse email réelle configurée sur ce compte.' },
        { status: 400 }
      );
    }

    const status = String(access.company?.subscription_status || '');
    const expiryIso = status.includes('expires:') ? status.split('expires:')[1] : null;
    if (!expiryIso) {
      return NextResponse.json(
        { success: false, error: 'Aucune échéance d’abonnement active à notifier.' },
        { status: 400 }
      );
    }

    const daysRemaining = Math.max(0, Math.min(2, getDaysRemainingUntilExpiry(expiryIso)));
    const expiresAtFormatted = new Date(expiryIso).toLocaleDateString('fr-FR', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    });
    const planName = access.effectivePlan === 'business' ? 'Plan Business' : 'Plan Pro';

    const result = await sendSubscriptionAlertEmail({
      to: targetEmail,
      recipientName: access.company?.name || 'Abonné OMEGA FACTURE',
      planName,
      daysRemaining,
      expiresAtFormatted,
    });

    return NextResponse.json(result);
  } catch (err: any) {
    console.error('[API Send Subscription Alert] Erreur :', err?.message || err);
    return NextResponse.json(
      { success: false, error: 'Erreur serveur lors de l’envoi de l’alerte.' },
      { status: 500 }
    );
  }
}
