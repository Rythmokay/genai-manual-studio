import { NextResponse, type NextRequest } from "next/server";

const SESSION_COOKIE_NAME = "genai_session";

/**
 * Lightweight route guard redirecting clearly unauthenticated requests away
 * from protected routes before Server Component rendering.
 * Full cryptographic HMAC verification occurs in Server Components and API handlers.
 */
export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const hasCookie = Boolean(request.cookies.get(SESSION_COOKIE_NAME)?.value);

  if (pathname.startsWith("/workspace") && !hasCookie) {
    const loginUrl = new URL("/", request.url);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/workspace/:path*"],
};
