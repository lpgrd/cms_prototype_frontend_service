"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Activity, Download } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { DateRangeFilter, FilterBar, ListEmpty, ListPagination } from "@/components/list-controls";
import { Badge, Card, ErrorState, HIDE_BELOW, PageSkeleton, SelectInput, Table, TableSkeleton, Td, Th } from "@/components/ui";
import { useListState } from "@/hooks/use-list-state";
import { api } from "@/lib/api";
import { inr } from "@/lib/format";
import { grams, KIND_LABEL, KINDS } from "@/lib/ledger";
import { day } from "@/lib/orders";
import type { Paginated, Vendor, VendorEntry, VendorEntryKind } from "@/lib/types";
import { cn } from "@/lib/utils";

type Activity = Paginated<VendorEntry & { vendor: { id: string; name: string } }> & {
  byKind: Partial<Record<VendorEntryKind, { amount: number; grams: number; count: number }>>;
};

export default function ActivityPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ActivityList />
    </Suspense>
  );
}

/** Every ledger entry across vendors, with totals for what is shown and a download for Excel. */
function ActivityList() {
  const list = useListState({ filters: ["kind", "vendorId", "from", "to"] as const, limit: 50 });
  const f = list.filters;
  const params = { kind: f.kind, vendorId: f.vendorId, from: f.from, to: f.to, q: list.query };
  const { data: vendors } = useQuery({ queryKey: ["vendors"], queryFn: () => api.get<Vendor[]>("/vendors") });
  const { data, isLoading, isFetching, error } = useQuery({
    queryKey: ["vendor-activity", list.page, list.limit, params],
    queryFn: () => api.get<Activity>("/vendors/activity", { ...params, page: list.page, limit: list.limit }),
    placeholderData: keepPreviousData,
  });
  const csvHref = `/api/vendors/activity.csv?${new URLSearchParams(Object.entries(params).filter(([, v]) => v) as [string, string][])}`;

  return (
    <>
      {data && Object.keys(data.byKind).length > 0 && (
        <div className="mb-8 flex flex-wrap gap-x-8 gap-y-2 text-sm">
          {KINDS.filter((k) => data.byKind[k]).map((k) => {
            const t = data.byKind[k]!;
            return (
              <div key={k}>
                <span className="text-muted-foreground">
                  {KIND_LABEL[k]} ({t.count}):{" "}
                </span>
                <span className="tabular font-medium">
                  {[
                    k !== "METAL_GIVEN" && t.amount ? inr(t.amount) : null,
                    k !== "BILL" && k !== "PAYMENT" && t.grams ? grams(t.grams) : null,
                  ]
                    .filter(Boolean)
                    .join(" · ") || "—"}
                </span>
              </div>
            );
          })}
        </div>
      )}
      <Card padded={false}>
        <FilterBar list={list} placeholder="Bill no., ref no., note or vendor">
          <SelectInput
            className="sm:w-40"
            aria-label="Type"
            value={f.kind}
            onValueChange={(v) => list.setFilter("kind", v)}
            options={[{ value: "", label: "All types" }, ...KINDS.map((k) => ({ value: k, label: KIND_LABEL[k] }))]}
          />
          <SelectInput
            className="sm:w-44"
            aria-label="Vendor"
            value={f.vendorId}
            onValueChange={(v) => list.setFilter("vendorId", v)}
            options={[{ value: "", label: "All vendors" }, ...(vendors ?? []).map((v) => ({ value: v.id, label: v.name }))]}
          />
          <DateRangeFilter from={f.from} to={f.to} onChange={(from, to) => list.setFilters({ from, to })} />
          <a
            href={csvHref}
            className="inline-flex h-9 items-center gap-1.5 rounded-md px-3 text-sm font-medium text-primary hover:underline"
            download
          >
            <Download className="size-4" aria-hidden />
            Excel
          </a>
        </FilterBar>
        {isLoading ? (
          <TableSkeleton />
        ) : error || !data ? (
          <div className="p-4">
            <ErrorState error={error} />
          </div>
        ) : !data.items.length ? (
          <ListEmpty
            list={list}
            noun="entries"
            icon={Activity}
            title="No ledger entries yet"
            description="Entries are added on each vendor's page."
          />
        ) : (
          <div className={isFetching ? "opacity-60 transition-opacity" : "transition-opacity"} aria-busy={isFetching}>
            <Table>
              <thead>
                <tr>
                  <Th>Entry</Th>
                  <Th className={HIDE_BELOW.sm}>Date</Th>
                  <Th className={HIDE_BELOW.md}>Details</Th>
                  <Th className={cn(HIDE_BELOW.lg, "text-right")}>Grams</Th>
                  <Th className="text-right">Amount</Th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((e) => (
                  <tr key={e.id} className="hover:bg-accent/50">
                    <Td>
                      <Link href={`/vendors/${e.vendor.id}?entry=${e.id}`} className="font-medium hover:underline">
                        {e.vendor.name}
                      </Link>
                      <div className="mt-0.5">
                        <Badge>{KIND_LABEL[e.kind]}</Badge>
                      </div>
                      <div className="text-xs text-muted-foreground sm:hidden">{day(e.entryDate)}</div>
                    </Td>
                    <Td className={cn(HIDE_BELOW.sm, "whitespace-nowrap text-muted-foreground")}>{day(e.entryDate)}</Td>
                    <Td className={cn(HIDE_BELOW.md, "max-w-80 text-sm")}>
                      {e.summary}
                      {e.createdBy && <div className="text-xs text-muted-foreground">by {e.createdBy.name}</div>}
                    </Td>
                    <Td className={cn(HIDE_BELOW.lg, "tabular text-right whitespace-nowrap")}>
                      {e.weightG ? grams(e.weightG, e.kind === "ADJUSTMENT") : "—"}
                    </Td>
                    <Td className={cn("tabular text-right whitespace-nowrap", e.kind === "PAYMENT" && "text-primary")}>
                      {e.amount !== null ? `${e.kind === "PAYMENT" ? "−" : ""}${inr(Math.abs(Number(e.amount)))}` : "—"}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <ListPagination list={list} total={data.total} noun="entry" />
          </div>
        )}
      </Card>
    </>
  );
}
