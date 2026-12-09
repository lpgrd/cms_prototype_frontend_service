"use client";

import { Activity, Hammer, ReceiptText } from "lucide-react";
import { SectionTabs } from "@/components/section-tabs";

export function VendorTabs() {
  return (
    <SectionTabs
      label="Vendors"
      tabs={[
        { href: "/vendors", label: "Vendors", icon: Hammer },
        { href: "/vendors/bills", label: "Bills due", icon: ReceiptText },
        { href: "/vendors/activity", label: "Activity", icon: Activity },
      ]}
    />
  );
}
