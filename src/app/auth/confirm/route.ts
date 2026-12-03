import { type NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');
  const token_hash = searchParams.get('token_hash');
  const type = searchParams.get('type');
  const email = searchParams.get('email');

  const errorRedirect = new URL('/login', origin);
  errorRedirect.searchParams.set('verified', 'false');
  errorRedirect.searchParams.set('error', 'invalid_link');

  const buildSuccessRedirect = (isRecovery: boolean) => {
    const target = new URL(isRecovery ? '/reset-password' : '/confirm-email', origin);
    if (!isRecovery) {
      target.searchParams.set('verified', 'true');
      if (email) target.searchParams.set('email', email);
    }
    return target.toString();
  };

  if (code) {
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (!error) {
        return NextResponse.redirect(buildSuccessRedirect(type === 'recovery'));
      }
      console.warn('[Auth Confirm] exchangeCodeForSession failed:', error.message);
      return NextResponse.redirect(errorRedirect.toString());
    } catch (e) {
      console.error('[Auth Confirm] Code exchange error:', e);
      return NextResponse.redirect(errorRedirect.toString());
    }
  }

  if (token_hash && type) {
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.verifyOtp({
        type: type as any,
        token_hash,
      });
      if (!error) {
        return NextResponse.redirect(buildSuccessRedirect(type === 'recovery'));
      }
      console.warn('[Auth Confirm] verifyOtp failed:', error.message);
      return NextResponse.redirect(errorRedirect.toString());
    } catch (e) {
      console.error('[Auth Confirm] verifyOtp error:', e);
      return NextResponse.redirect(errorRedirect.toString());
    }
  }

  // Paramètres manquants ou lien invalide : ne JAMAIS rediriger vers verified=true
  return NextResponse.redirect(errorRedirect.toString());
}
