import { type NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser, getSupabaseAdmin } from '@/lib/team/store';
import { getCanonicalAppUrl } from '@/lib/security/server-security';

export const dynamic = 'force-dynamic';

/**
 * Route POST /api/auth/send-verification
 * Verrouillée : plus aucun relais email ouvert ni fuite de code OTP/URL dans la réponse HTTP.
 * Déclenche exclusivement le renvoi officiel Supabase Auth (`resend`) pour l'utilisateur authentifié.
 */
export async function POST(request: NextRequest) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user || !user.email) {
      return NextResponse.json(
        { success: false, error: 'Authentification requise.' },
        { status: 401 }
      );
    }

    if (user.email_confirmed_at) {
      return NextResponse.json({
        success: true,
        alreadyVerified: true,
        message: 'Votre adresse email est déjà vérifiée.',
      });
    }

    const admin = getSupabaseAdmin();
    const redirectTo = `${getCanonicalAppUrl()}/auth/confirm`;
    const { error } = await admin.auth.resend({
      type: 'signup',
      email: user.email,
      options: { emailRedirectTo: redirectTo },
    });

    if (error) {
      console.warn('[Send Verification API] Supabase resend warning:', error.message);
      return NextResponse.json(
        { success: false, error: 'Impossible de renvoyer l’email de confirmation pour le moment.' },
        { status: 429 }
      );
    }

    return NextResponse.json({
      success: true,
      message: 'Un email officiel de confirmation vient d’être envoyé à votre adresse.',
    });
  } catch (err: any) {
    console.error('[Send Verification API] Erreur :', err?.message || err);
    return NextResponse.json(
      { success: false, error: 'Erreur interne lors de l’envoi.' },
      { status: 500 }
    );
  }
}
