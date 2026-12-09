"use client";

import { useQuery } from "@tanstack/react-query";
import { Hammer, Plus } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Badge, Button, Card, Checkbox, Empty, ErrorState, HIDE_BELOW, Input, Table, TableSkeleton, Td, Th } from "@/components/ui";
import { api } from "@/lib/api";
import { inr, phone } from "@/lib/format";
import { grams } from "@/lib/ledger";
import type { Vendor } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useCan } from "@/providers/auth";
import { TabIntro } from "@/components/section-tabs";
import { VendorDialog } from "../_components/vendor-dialog";

/** Everyone the shop buys from or sends work to: what is owed to each, and how reliably they deliver. */
export default function VendorsPage() {
  const manage = useCan()("vendors.manage");
  const [adding, setAdding] = useState(false);
  const [search, setSearch] = useState("");
  const [showInactive, setShowInactive] = useState(false);
  const { data, isLoading, error } = useQuery({ queryKey: ["vendors"], queryFn: () => api.get<Vendor[]>("/vendors") });

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data ?? []).filter(
      (v) =>
        (showInactive || v.isActive) &&
        (!q || v.name.toLowerCase().includes(q) || v.speciality?.toLowerCase().includes(q) || v.phone?.includes(q)),
    );
  }, [data, search, showInactive]);
  const owed = (data ?? []).reduce((s, v) => s + Math.max(0, v.balance?.outstanding ?? 0), 0);

  return (
    <>
      <TabIntro
        actions={
          manage && (
            <Button icon={<Plus className="size-4" aria-hidden />} onClick={() => setAdding(true)}>
              Add vendor
            </Button>
          )
        }
      >
        {data?.length ? <>The shop owes vendors {inr(owed)} in all. Open a vendor for their ledger, bills and documents.</> : null}
      </TabIntro>
      <Card padded={false}>
        <div className="flex flex-col gap-3 border-b border-border p-3 sm:flex-row sm:items-center">
          <Input
            type="search"
            placeholder="Name, speciality or phone"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="sm:max-w-xs"
            aria-label="Search vendors"
          />
          <Checkbox label="Show inactive" checked={showInactive} onCheckedChange={setShowInactive} />
        </div>
        {isLoading ? (
          <TableSkeleton rows={4} columns={5} />
        ) : error ? (
          <div className="p-4">
            <ErrorState error={error} />
          </div>
        ) : !shown.length ? (
          <Empty
            icon={Hammer}
            title={data?.length ? "No vendors match" : "No vendors yet"}
            description={data?.length ? undefined : "Add the karigars and suppliers you work with; staff then pick them on custom orders."}
          />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Vendor</Th>
                <Th className="text-right">To pay</Th>
                <Th className={cn(HIDE_BELOW.sm, "text-right")}>Grams not fixed</Th>
                <Th className={cn(HIDE_BELOW.md, "text-right")}>Bills open</Th>
                <Th className={cn(HIDE_BELOW.lg, "text-right")}>Work with them</Th>
                <Th className={cn(HIDE_BELOW.xl, "text-right")}>On time</Th>
              </tr>
            </thead>
            <tbody>
              {shown.map((v) => {
                const s = v.stats;
                const b = v.balance;
                return (
                  <tr key={v.id} className={cn("hover:bg-accent/50", !v.isActive && "text-muted-foreground")}>
                    <Td>
                      <Link href={`/vendors/${v.id}`} className="flex items-center gap-2 font-medium hover:underline">
                        {v.name}
                        {!v.isActive && <Badge>Inactive</Badge>}
                      </Link>
                      <div className="text-xs text-muted-foreground">
                        {[v.speciality, v.phone && phone(v.phone)].filter(Boolean).join(" · ") || "—"}
                      </div>
                    </Td>
                    <Td className={cn("tabular text-right whitespace-nowrap", (b?.outstanding ?? 0) > 0 && "font-semibold")}>
                      {b && b.outstanding ? inr(b.outstanding) : "—"}
                      {b && b.outstanding < 0 && <div className="text-xs font-normal text-muted-foreground">paid ahead</div>}
                    </Td>
                    <Td className={cn(HIDE_BELOW.sm, "tabular text-right whitespace-nowrap")}>
                      {b?.gramsUnfixed ? grams(b.gramsUnfixed) : "—"}
                    </Td>
                    <Td className={cn(HIDE_BELOW.md, "tabular text-right")}>
                      {b?.openBills ? (
                        <>
                          {b.openBills}
                          {b.overdueBills > 0 && <div className="text-xs font-semibold text-destructive">{b.overdueBills} overdue</div>}
                        </>
                      ) : (
                        "—"
                      )}
                    </Td>
                    <Td className={cn(HIDE_BELOW.lg, "tabular text-right")}>
                      {s.atVendor ? (
                        <Link href={`/orders?vendorId=${v.id}`} className="font-medium text-primary underline-offset-2 hover:underline">
                          {s.atVendor} item{s.atVendor > 1 ? "s" : ""}
                        </Link>
                      ) : (
                        "—"
                      )}
                      {s.overdue > 0 && <div className="text-xs font-semibold text-destructive">{s.overdue} late</div>}
                    </Td>
                    <Td className={cn(HIDE_BELOW.xl, "tabular text-right")}>
                      {s.receivedTotal ? `${Math.round((s.receivedOnTime / s.receivedTotal) * 100)}% of ${s.receivedTotal}` : "—"}
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </Card>
      {adding && <VendorDialog vendor={null} onClose={() => setAdding(false)} />}
    </>
  );
}
