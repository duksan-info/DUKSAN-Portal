import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

export function proxy(request: NextRequest) {
  const host = request.headers.get('host') || '';
  const isPort3001 = host.includes(':3001');
  const isPort3000 = host.includes(':3000');

  const path = request.nextUrl.pathname;

  // Port 3000 is for Users (blocks admin paths)
  if (isPort3000) {
    if (path.startsWith('/admin') || path.startsWith('/login')) {
      return NextResponse.redirect(new URL('/user-login', request.url));
    }
  }

  // Port 3001 is for Admins (blocks user paths)
  if (isPort3001) {
    if (path.startsWith('/user-dashboard') || path.startsWith('/user-login') || path.startsWith('/user-signup')) {
      return NextResponse.redirect(new URL('/login', request.url));
    }
  }

  // Basic session check for protected routes
  const sessionToken = request.cookies.get('duksanbi_session')?.value;
  
  if (!sessionToken) {
    if (path.startsWith('/admin') && path !== '/login') {
      return NextResponse.redirect(new URL('/login', request.url));
    }
    if (path.startsWith('/user-dashboard') && path !== '/user-login') {
      return NextResponse.redirect(new URL('/user-login', request.url));
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - api (API routes)
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     */
    '/((?!api|_next/static|_next/image|favicon.ico).*)',
  ],
};
