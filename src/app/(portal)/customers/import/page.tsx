import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/ui";
import { ImportView } from "./import-view";

export const metadata: Metadata = { title: "Import customers" };

export default function ImportCustomersPage() {
  return (
    <Suspense fallback={<PageSkeleton kind="detail" />}>
      <ImportView />
    </Suspense>
  );
}
