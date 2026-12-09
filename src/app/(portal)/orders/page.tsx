"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ClipboardList, Plus, Star } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { DateRangeFilter, FilterBar, ListEmpty, ListPagination } from "@/components/list-controls";
import { Badge, Card, ErrorState, HIDE_BELOW, PageHeader, PageSkeleton, SelectInput, Table, TableSkeleton, Td, Th } from "@/components/ui";
import { useListState } from "@/hooks/use-list-state";
import { api } from "@/lib/api";
import { inr } from "@/lib/format";
import { day, STAGE_LABEL, stageTone, storeToday, TYPE_LABEL } from "@/lib/orders";
import type { OrderRow, OrderStage, Paginated, Vendor } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useCan } from "@/providers/auth";
import { buttonVariants } from "@/components/ui/button";

const BUCKETS = [
  ["overdue", "Overdue at vendor"],
  ["at_risk", "Delivery at risk"],
  ["no_vendor", "No vendor yet"],
  ["ready", "Ready: inform customer"],
  ["due_week", "Vendor due this week"],
  ["pickup", "Waiting for pickup"],
  ["hold_expired", "Hold expired"],
  ["hold_soon", "Hold ending soon"],
  ["advance_stale", "Old advances"],
  ["advances", "All advances"],
] as const;

const SORTS = [
  ["booked_desc", "Newest booked"],
  ["delivery_asc", "Delivery date"],
  ["vendor_due_asc", "Vendor due date"],
  ["orderno_desc", "Order no."],
  ["advance_desc", "Advance"],
  ["updated_desc", "Recently changed"],
] as const;

export default function OrdersPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <OrdersList />
    </Suspense>
  );
}

/**
 * Every order, booked here or in the Orders app on the shop's phones, with the same filters. Booking needs
 * orders.edit.
 */
function OrdersList() {
  const list = useListState({
    filters: ["view", "stage", "type", "bucket", "vendorId", "customerId", "sort", "from", "to"] as const,
    defaults: { view: "active", stage: "open", sort: "booked_desc" },
    limit: 50,
  });
  const f = list.filters;
  const { data: vendors } = useQuery({ queryKey: ["vendors"], queryFn: () => api.get<Vendor[]>("/vendors"), retry: false });

  const { data, isLoading, isFetching, error } = useQuery({
    queryKey: ["orders", "list", list.page, list.limit, list.query, f],
    queryFn: () =>
      api.get<Paginated<OrderRow>>("/orders", {
        page: list.page,
        limit: list.limit,
        q: list.query,
        view: f.view,
        stage: f.stage,
        type: f.type,
        bucket: f.bucket,
        vendorId: f.vendorId,
        customerId: f.customerId,
        sort: f.sort,
        from: f.from,
        to: f.to,
      }),
    placeholderData: keepPreviousData,
  });
  const today = storeToday();
  const canBook = useCan()("orders.edit");

  return (
    <>
      <PageHeader
        title="Orders"
        description="Custom orders, reserved pieces and advances, booked here or in the Orders app on the shop's phones."
        actions={
          canBook && (
            <Link href="/orders/new" className={buttonVariants()}>
              <Plus aria-hidden /> New order
            </Link>
          )
        }
      />
      <Card padded={false}>
        <FilterBar list={list} placeholder="Order no., customer, phone, tag or item">
          <SelectInput
            className="sm:w-44"
            aria-label="Needs attention"
            value={f.bucket}
            onValueChange={(v) => list.setFilter("bucket", v)}
            options={[{ value: "", label: "Any order" }, ...BUCKETS.map(([value, label]) => ({ value, label }))]}
          />
          <SelectInput
            className="sm:w-40"
            aria-label="Stage"
            value={f.stage}
            onValueChange={(v) => list.setFilter("stage", v)}
            options={[
              { value: "open", label: "Open" },
              { value: "all", label: "All stages" },
              ...(Object.keys(STAGE_LABEL) as OrderStage[]).map((s) => ({ value: s, label: STAGE_LABEL[s] })),
            ]}
          />
          <SelectInput
            className="sm:w-32"
            aria-label="Type"
            value={f.type}
            onValueChange={(v) => list.setFilter("type", v)}
            options={[{ value: "", label: "All types" }, ...Object.entries(TYPE_LABEL).map(([value, label]) => ({ value, label }))]}
          />
          {!!vendors?.length && (
            <SelectInput
              className="sm:w-40"
              aria-label="Vendor"
              value={f.vendorId}
              onValueChange={(v) => list.setFilter("vendorId", v)}
              options={[{ value: "", label: "Any vendor" }, ...vendors.map((v) => ({ value: v.id, label: v.name }))]}
            />
          )}
          <SelectInput
            className="sm:w-36"
            aria-label="Archive"
            value={f.view}
            onValueChange={(v) => list.setFilter("view", v)}
            options={[
              { value: "active", label: "Not archived" },
              { value: "archived", label: "Archived" },
              { value: "all", label: "Both" },
            ]}
          />
          <SelectInput
            className="sm:w-40"
            aria-label="Sort"
            value={f.sort}
            onValueChange={(v) => list.setFilter("sort", v)}
            options={SORTS.map(([value, label]) => ({ value, label }))}
          />
          <DateRangeFilter from={f.from} to={f.to} onChange={(from, to) => list.setFilters({ from, to })} />
        </FilterBar>
        {isLoading ? (
          <TableSkeleton />
        ) : error ? (
          <div className="p-4">
            <ErrorState error={error} />
          </div>
        ) : !data?.items.length ? (
          <ListEmpty
            list={list}
            noun="orders"
            icon={ClipboardList}
            title="No orders yet"
            description={canBook ? "Book one with “New order”, or in the Orders app." : "Orders booked in the Orders app appear here."}
          />
        ) : (
          <div className={isFetching ? "opacity-60 transition-opacity" : "transition-opacity"} aria-busy={isFetching}>
            <Table>
              <thead>
                <tr>
                  <Th>Order</Th>
                  <Th className={HIDE_BELOW.md}>Items</Th>
                  <Th className={HIDE_BELOW.sm}>Stage</Th>
                  <Th className={HIDE_BELOW.lg}>Delivery</Th>
                  <Th className={cn(HIDE_BELOW.xl, "text-right")}>Advance</Th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((o) => {
                  const due = o.type === "RESERVED" ? o.holdUntil : o.promisedDate;
                  const late = !!due && due < today && !["DELIVERED", "PICKED_UP", "CONVERTED", "RELEASED", "CANCELLED"].includes(o.stage);
                  return (
                    <tr key={o.id} className={cn("hover:bg-accent/50", o.archivedAt && "text-muted-foreground")}>
                      <Td>
                        <Link href={`/orders/${o.id}`} className="font-medium hover:underline">
                          #{o.magnaOrderNo}
                        </Link>
                        {o.priority && <Star className="ml-1 inline size-3.5 fill-current text-primary" aria-label="Priority" />}
                        <span className="ml-2 text-xs text-muted-foreground">{TYPE_LABEL[o.type]}</span>
                        <div className="text-sm">{o.customer.name ?? "—"}</div>
                        <div className="mt-1 sm:hidden">
                          <Badge tone={stageTone(o.stage)}>{STAGE_LABEL[o.stage]}</Badge>
                        </div>
                      </Td>
                      <Td className={cn(HIDE_BELOW.md, "text-sm")}>
                        {o.items.length ? (
                          o.items.slice(0, 3).map((i) => (
                            <div key={i.id} className="truncate">
                              {i.itemType ?? i.description ?? `Item ${i.itemNo}`}
                              {i.vendor && <span className="text-muted-foreground"> · {i.vendor.name}</span>}
                              {i.tagNo && <span className="font-mono text-xs text-muted-foreground"> {i.tagNo}</span>}
                            </div>
                          ))
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                        {o.items.length > 3 && <div className="text-xs text-muted-foreground">+{o.items.length - 3} more</div>}
                      </Td>
                      <Td className={HIDE_BELOW.sm}>
                        <Badge tone={stageTone(o.stage)}>{STAGE_LABEL[o.stage]}</Badge>
                        {o.archivedAt && <div className="mt-1 text-xs">Archived</div>}
                      </Td>
                      <Td className={cn(HIDE_BELOW.lg, "whitespace-nowrap", late && "font-semibold text-destructive")}>
                        {o.type === "RESERVED" ? `Hold till ${day(o.holdUntil)}` : day(o.promisedDate)}
                      </Td>
                      <Td className={cn(HIDE_BELOW.xl, "tabular text-right")}>
                        {Number(o.advanceAmount) ? inr(Number(o.advanceAmount)) : "—"}
                      </Td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
            <ListPagination list={list} total={data.total} noun="order" />
          </div>
        )}
      </Card>
    </>
  );
}
