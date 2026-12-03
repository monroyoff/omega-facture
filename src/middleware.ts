import { NextRequest, NextResponse } from 'next/server';

const CANONICAL_HOST = 'omegafacture.site';

export function middleware(request: NextRequest) {
  const hostHeader = (request.headers.get('host') || '').toLowerCase().split(':')[0];

  // Redirection canonique permanente 308 (www -> apex) sans risque d'Open Redirect
  if (hostHeader === `www.${CANONICAL_HOST}`) {
    const pathname = request.nextUrl.pathname.startsWith('/') ? request.nextUrl.pathname : '/';
    const safePath = pathname.startsWith('//') ? '/' : pathname;
    const search = request.nextUrl.search || '';
    return NextResponse.redirect(`https://${CANONICAL_HOST}${safePath}${search}`, 308);
  }

  // Bloquer l'accès direct au wrapper Capacitor legacy /index.html
  if (request.nextUrl.pathname === '/index.html') {
    return NextResponse.redirect(new URL('/', request.url), 308);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|icons|images).*)'],
};
