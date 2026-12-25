import { NextRequest, NextResponse } from "next/server";

// Optimistic check only: the API authorises every request. This just avoids flashing
// portal pages to visitors who obviously have no session.
export function proxy(request: NextRequest) {
  if (!request.cookies.has("jp_session")) {
    // The partner area has its own sign-in page.
    const partnerArea = request.nextUrl.pathname === "/partner" || request.nextUrl.pathname.startsWith("/partner/");
    const login = new URL(partnerArea ? "/partner/login" : "/login", request.url);
    // With the query, so the OAuth consent page (/oauth/authorize?request=…) comes back intact after signing in.
    login.searchParams.set("next", request.nextUrl.pathname + request.nextUrl.search);
    return NextResponse.redirect(login);
  }
  return NextResponse.next();
}

export const config = {
  // OAuth discovery for MCP apps (/.well-known/oauth-*) is proxied to the API without a session.
  // The field app's service worker and manifest load without a session (a signed-out phone still checks for updates).
  matcher: [
    "/((?!api|\\.well-known|login|partner/login|forgot-password|reset-password|r/|_next|favicon.ico|field-sw.js|field.webmanifest|.*\\.(?:png|svg|jpg|ico)$).*)",
  ],
};
