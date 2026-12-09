import type { ReactNode } from "react";
import { PageHeader } from "@/components/ui";
import { VendorTabs } from "../_components/vendor-tabs";

/** The vendor lists: everyone, the bills still to pay, and every ledger entry. A vendor's own page has no tabs. */
export default function VendorListsLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <PageHeader
        title="Vendors"
        description="Who makes the custom orders, what the shop owes them in money and metal, and how reliably they deliver."
      />
      <VendorTabs />
      {children}
    </>
  );
}
