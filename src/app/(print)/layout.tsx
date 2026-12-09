import { Suspense } from "react";

/**
 * Bare layout for print views (no portal chrome). Print pages read the address (the order or bill id), a
 * request-time value, so they stream in behind a Suspense boundary, as the portal's pages do.
 */
export default function PrintLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="bg-white text-black">
      <Suspense fallback={<p className="p-4 text-sm">Loading…</p>}>{children}</Suspense>
    </div>
  );
}
