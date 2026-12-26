import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthShell } from "../../auth-shell";
import { ConsentForm } from "./consent-form";

export const metadata: Metadata = { title: "Connect an app" };

/**
 * OAuth consent for MCP apps (e.g. Claude). The API's /api/oauth/authorize checks the app, then sends the browser
 * here with a signed request; signing in (with 2FA) happens on /login first if needed. Superadmins only.
 */
export default function OAuthAuthorizePage() {
  return (
    <AuthShell>
      <Suspense>
        <ConsentForm />
      </Suspense>
    </AuthShell>
  );
}
