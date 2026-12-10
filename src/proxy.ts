import { NextResponse, type NextRequest } from "next/server";

/** Pages anyone may open. Everything else needs a session (deny by default). */
const PUBLIC_PATHS = ["/login", "/login/two-factor", "/welcome"];
const PUBLIC_PREFIXES = ["/api/auth/", "/r/"];
const SESSION_COOKIES = ["tims.session_token", "__Secure-tims.session_token"];

function expectedOrigin(request: NextRequest) {
  if (process.env.TIMS_BASE_URL) return new URL(process.env.TIMS_BASE_URL).origin;
  if (process.env.TIMS_DOMAIN) return `https://${process.env.TIMS_DOMAIN}`;
  return request.nextUrl.origin;
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isPublic = PUBLIC_PATHS.includes(pathname) || PUBLIC_PREFIXES.some((p) => pathname.startsWith(p));

  // CSRF / login-CSRF: state-changing requests must come from TIMS's own pages.
  if (request.method !== "GET" && request.method !== "HEAD") {
    const origin = request.headers.get("origin");
    const site = request.headers.get("sec-fetch-site");
    if (site === "cross-site" || (origin && origin !== expectedOrigin(request))) {
      return new NextResponse("Cross-site request blocked", { status: 403, headers: { "Cache-Control": "no-store" } });
    }
  }

  // Optimistic check only: real session validation happens on the server in lib/session.ts.
  const hasSession = SESSION_COOKIES.some((name) => request.cookies.has(name));
  if (!isPublic && !hasSession) {
    if (pathname.startsWith("/api/") || pathname.startsWith("/photos/")) {
      return new NextResponse("Not signed in", { status: 401, headers: { "Cache-Control": "no-store" } });
    }
    return NextResponse.redirect(new URL("/login", request.url));
  }

  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const isDev = process.env.NODE_ENV === "development";
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`,
    // Development tooling injects un-nonced <style> tags; production keeps styles nonce-only.
    isDev ? "style-src 'self' 'unsafe-inline'" : `style-src 'self' 'nonce-${nonce}'`,
    "style-src-attr 'unsafe-inline'", // inline style attributes (bar widths, positions); no style tags
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "connect-src 'self'",
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(isDev ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);
  if (!isPublic) response.headers.set("Cache-Control", "private, no-store");
  // Repair status pages: the link is the key, so never cache it or send it on as a referrer.
  if (pathname.startsWith("/r/")) {
    response.headers.set("Cache-Control", "no-store");
    response.headers.set("Referrer-Policy", "no-referrer");
  }
  return response;
}

export const config = {
  matcher: [
    {
      source: "/((?!_next/static|_next/image|favicon.ico).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
