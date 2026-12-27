import type { NextConfig } from "next";

// Where /api/* is proxied to, read at build time. On Vercel this is the Render URL of the API.
const API_URL = (process.env.API_URL ?? "http://localhost:4000").replace(/\/$/, "");
if (process.env.VERCEL && !process.env.API_URL) {
  throw new Error(
    "Set API_URL (the backend's public URL, e.g. https://jeweller-api.onrender.com) in the Vercel project's environment variables.",
  );
}

// Content-Security-Policy: only this site's own scripts, styles, fonts (next/font self-hosts them) and API.
// 'unsafe-inline' scripts are needed for Next's inline bootstrap without per-request nonces (which would turn off
// static rendering). Production only: the dev server needs eval for fast refresh.
const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  // QR codes and 2FA images are data: URLs; the QR scanner draws camera frames to blob: URLs.
  // The ad boards map loads OpenStreetMap tiles.
  "img-src 'self' data: blob: https://tile.openstreetmap.org",
  "font-src 'self' data:",
  // The field app's service worker (public/field-sw.js) caches the map tiles it fetches.
  "connect-src 'self' https://tile.openstreetmap.org",
  "media-src 'self' blob:",
  "worker-src 'self' blob:",
  "frame-src 'none'",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

const securityHeaders = [
  ...(process.env.NODE_ENV === "production" ? [{ key: "Content-Security-Policy", value: csp }] : []),
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // The portal is never embedded in another site.
  { key: "X-Frame-Options", value: "DENY" },
  // Camera and location stay available to this site only: the partner-code QR scanner and the field app (/field)
  // use the camera; the field app reads GPS to record where ad boards stand.
  { key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=(self), payment=()" },
];

const nextConfig: NextConfig = {
  // Dev only: lets phones on the shop Wi-Fi open the dev server by the Mac's LAN IP. DEV_ORIGINS overrides it
  // (comma-separated) when the IP changes. Ignored in production.
  allowedDevOrigins: (process.env.DEV_ORIGINS ?? "192.168.29.157")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
  poweredByHeader: false,
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // The field app's service worker: always checked for a newer version, so updates reach phones.
      { source: "/field-sw.js", headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }] },
    ];
  },
  // Self-contained server bundle (.next/standalone) for the Docker image. Vercel (which sets VERCEL=1)
  // builds and serves Next.js its own way, so the standalone bundle is only produced elsewhere.
  output: process.env.VERCEL ? undefined : "standalone",
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    // The portal renders on the client behind a login, so implicit instant-navigation validation
    // of every page only produces noise; segments that need it can opt in with `export const instant`.
    instantInsights: { validationLevel: "manual-warning" },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  // The browser only ever talks to this origin; /api is proxied to the Express backend,
  // which keeps the httpOnly session cookie first-party.
  // Partners used to be called influencers; keep old links and bookmarks working.
  async redirects() {
    return [
      { source: "/influencers", destination: "/partners", permanent: true },
      // People, roles and store devices moved under Team.
      { source: "/roles", destination: "/team/roles", permanent: true },
      { source: "/devices", destination: "/team/devices", permanent: true },
      { source: "/influencers/:path*", destination: "/partners/:path*", permanent: true },
    ];
  },
  async rewrites() {
    return [
      { source: "/api/:path*", destination: `${API_URL}/api/:path*` },
      // OAuth discovery for MCP apps (e.g. Claude): they look for these at the root of the portal's domain.
      { source: "/.well-known/oauth-protected-resource", destination: `${API_URL}/.well-known/oauth-protected-resource` },
      { source: "/.well-known/oauth-protected-resource/:path*", destination: `${API_URL}/.well-known/oauth-protected-resource/:path*` },
      { source: "/.well-known/oauth-authorization-server", destination: `${API_URL}/.well-known/oauth-authorization-server` },
    ];
  },
};

export default nextConfig;
