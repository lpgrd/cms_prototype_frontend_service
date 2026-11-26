"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Ban, HandCoins, Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import {
  DateRangeFilter,
  dateRangeParams,
  EntityFilter,
  FilterBar,
  ListEmpty,
  ListPagination,
  SortableTh,
} from "@/components/list-controls";
import {
  Alert,
  Button,
  Card,
  ConfirmDialog,
  ErrorState,
  Field,
  HIDE_BELOW,
  PageHeader,
  SelectInput,
  StatusBadge,
  Table,
  TableSkeleton,
  Td,
  Textarea,
  Th,
} from "@/components/ui";
import { Skeleton } from "@/components/ui/skeleton";
import { useListState } from "@/hooks/use-list-state";
import { api, errorMessage } from "@/lib/api";
import { date, inr, inrShort, mobile, plural, points, time } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Paginated, PartnerSale, SaleTotals } from "@/lib/types";
import { useCan } from "@/providers/auth";

const FILTERS = ["status", "campaignId", "influencerId", "from", "to"] as const;

export default function SalesPage() {
  const can = useCan();
  const list = useListState({ filters: FILTERS, sort: { by: "createdAt", dir: "DESC" } });
  const f = list.filters;
  const { data, isLoading, isFetching, error } = useQuery({
    queryKey: ["partner-sales", list.apiParams, f],
    queryFn: () =>
      api.get<Paginated<PartnerSale> & { totals: SaleTotals }>("/partner-sales", {
        ...list.apiParams,
        status: f.status,
        campaignId: f.campaignId,
        influencerId: f.influencerId,
        ...dateRangeParams(f.from, f.to),
      }),
    placeholderData: keepPreviousData,
  });
  const [cancelling, setCancelling] = useState<PartnerSale | null>(null);
  const totals = data?.totals;

  return (
    <>
      <PageHeader
        title="Sales"

        actions={
          can("billing.create") && (
            <Link href="/sales/new">
              <Button icon={<Plus className="size-4" />}>Partner sale</Button>
            </Link>
          )
        }
      />

      {/* The totals follow the filters, so a date range or a partner gives that period's or partner's figures. */}
      <p className="-mt-4 mb-8 max-w-[70ch] text-[0.95rem] leading-relaxed text-muted-foreground sm:-mt-6" aria-live="polite">
        {totals ? <SalesSummary totals={totals} /> : <Skeleton className="h-5 w-full max-w-lg motion-reduce:animate-none" />}
      </p>

      <Card padded={false}>
        <FilterBar list={list} placeholder="Sale #, bill number, code, partner or customer">
          <DateRangeFilter from={f.from} to={f.to} onChange={(from, to) => list.setFilters({ from, to })} />
          <SelectInput
            className="sm:w-36"
            aria-label="Status"
            value={f.status}
            onValueChange={(v) => list.setFilter("status", v)}
            options={[
              { value: "", label: "All statuses" },
              { value: "COMPLETED", label: "Completed" },
              { value: "CANCELLED", label: "Cancelled" },
            ]}
          />
          <EntityFilter
            path="/campaigns"
            placeholder="Any campaign"
            value={f.campaignId}
            onChange={(v) => list.setFilter("campaignId", v)}
          />
          <EntityFilter
            path="/influencers"
            placeholder="Any partner"
            value={f.influencerId}
            onChange={(v) => list.setFilter("influencerId", v)}
          />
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
            noun="sales"
            icon={HandCoins}
            title="No partner sales yet"
            description="Sales you record with a partner code will appear here."
          />
        ) : (
          <div className={isFetching ? "opacity-60 transition-opacity" : "transition-opacity"} aria-busy={isFetching}>
            <Table>
              <thead>
                <tr>
                  <SortableTh column="number" sort={list.sort} onSort={list.toggleSort} firstDir="DESC">
                    Sale
                  </SortableTh>
                  <SortableTh column="createdAt" sort={list.sort} onSort={list.toggleSort} firstDir="DESC" className={HIDE_BELOW.md}>
                    When
                  </SortableTh>
                  <Th className={HIDE_BELOW.lg}>Customer</Th>
                  <Th className={HIDE_BELOW.sm}>Partner</Th>
                  <SortableTh
                    column="billAmount"
                    sort={list.sort}
                    onSort={list.toggleSort}
                    firstDir="DESC"
                    className={cn(HIDE_BELOW.xl, "text-right")}
                  >
                    Bill
                  </SortableTh>
                  <Th className={cn(HIDE_BELOW.xl, "text-right")}>Discount</Th>
                  <SortableTh column="finalAmount" sort={list.sort} onSort={list.toggleSort} firstDir="DESC" className="text-right">
                    Paid
                  </SortableTh>
                  {can("bills.cancel") && (
                    <Th className={cn(HIDE_BELOW.md, "w-10")}>
                      <span className="sr-only">Actions</span>
                    </Th>
                  )}
                </tr>
              </thead>
              <tbody>
                {data.items.map((s) => {
                  const cancelled = s.status === "CANCELLED";
                  return (
                    <tr key={s.id} className={cn(cancelled && "text-muted-foreground")}>
                      <Td>
                        <div className="tabular font-medium whitespace-nowrap">#{s.number}</div>
                        {s.billReference && (
                          <div className="font-mono text-xs whitespace-nowrap text-muted-foreground">{s.billReference}</div>
                        )}
                        <div className="mt-0.5 text-sm sm:hidden">{s.influencer?.name}</div>
                        <div className="mt-0.5 text-xs whitespace-nowrap text-muted-foreground md:hidden">{date(s.createdAt)}</div>
                      </Td>
                      <Td className={cn(HIDE_BELOW.md, "whitespace-nowrap")}>
                        <div title={s.recordedBy ? `Recorded by ${s.recordedBy.name}` : undefined}>{date(s.createdAt)}</div>
                        <div className="text-xs text-muted-foreground">{time(s.createdAt)}</div>
                      </Td>
                      <Td className={HIDE_BELOW.lg}>
                        {s.customer ? (
                          <>
                            {can("customers.view") ? (
                              <Link href={`/customers/${s.customer.id}`} className="whitespace-nowrap hover:text-primary hover:underline">
                                {s.customer.name}
                              </Link>
                            ) : (
                              <div className="whitespace-nowrap">{s.customer.name}</div>
                            )}
                            <div className="text-xs whitespace-nowrap text-muted-foreground">{mobile(s.customer.mobile)}</div>
                          </>
                        ) : (
                          <span className="text-muted-foreground">Walk-in</span>
                        )}
                      </Td>
                      <Td className={HIDE_BELOW.sm}>
                        <div className="whitespace-nowrap">{s.influencer?.name}</div>
                        <div className="max-w-52 truncate text-xs text-muted-foreground" title={`${s.campaign?.name}, code ${s.code}`}>
                          {s.campaign?.name}
                        </div>
                      </Td>
                      <Td className={cn(HIDE_BELOW.xl, "tabular text-right whitespace-nowrap", cancelled && "line-through")}>
                        {inr(s.billAmount)}
                      </Td>
                      <Td
                        className={cn(
                          HIDE_BELOW.xl,
                          "tabular text-right whitespace-nowrap text-muted-foreground",
                          cancelled && "line-through",
                        )}
                      >
                        −{inr(s.discountAmount)}
                      </Td>
                      <Td className="tabular text-right whitespace-nowrap">
                        <span className={cn("font-semibold", cancelled && "font-normal line-through")}>{inr(s.finalAmount)}</span>
                        {cancelled && (
                          <div className="mt-1" title={s.cancelReason ?? undefined}>
                            <StatusBadge status={s.status} />
                          </div>
                        )}
                      </Td>
                      {can("bills.cancel") && (
                        <Td className={HIDE_BELOW.md}>
                          {!cancelled && (
                            <Button
                              size="sm"
                              variant="ghost"
                              aria-label={`Cancel sale #${s.number}`}
                              className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                              onClick={() => setCancelling(s)}
                            >
                              <Ban className="size-4" />
                            </Button>
                          )}
                        </Td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </Table>
            <ListPagination list={list} total={data.total} noun="sale" />
          </div>
        )}
      </Card>

      {cancelling && <CancelSaleDialog key={cancelling.id} sale={cancelling} onClose={() => setCancelling(null)} />}
    </>
  );
}

/** The filtered totals as one sentence: easier to read than four boxes of figures. */
function SalesSummary({ totals }: { totals: SaleTotals }) {
  if (!totals.sales) return <>No sales in this view.</>;
  return (
    <>
      <span className="font-semibold text-foreground">{plural(totals.sales, "sale")}</span>, {inrShort(totals.billAmount)} billed. Customers
      paid <span className="font-semibold text-foreground">{inrShort(totals.finalAmount)}</span> after {inrShort(totals.discountAmount)} in
      partner discounts; partners earned {points(Math.round(totals.pointsAwarded))}.
    </>
  );
}

function CancelSaleDialog({ sale, onClose }: { sale: PartnerSale; onClose: () => void }) {
  const qc = useQueryClient();
  const [reason, setReason] = useState("");
  const cancel = useMutation({
    mutationFn: () => api.post<PartnerSale>(`/partner-sales/${sale.id}/cancel`, { reason }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["partner-sales"] });
      toast.success(`Sale #${sale.number} cancelled; the partner's points were taken back`);
      onClose();
    },
  });

  return (
    <ConfirmDialog
      open
      onClose={onClose}
      title={`Cancel sale #${sale.number}?`}
      description={
        <>
          {sale.influencer?.name} loses the {points(sale.pointsAwarded)} earned on it, and it no longer counts in the customer&apos;s
          purchases or the campaign&apos;s figures.
        </>
      }
      confirmLabel="Cancel sale"
      icon={<Ban className="size-4" />}
      loading={cancel.isPending}
      disabled={reason.trim().length < 3}
      onConfirm={() => cancel.mutate()}
    >
      {cancel.isError && <Alert tone="danger">{errorMessage(cancel.error)}</Alert>}
      <Field label="Reason" required>
        <Textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Customer returned the piece" />
      </Field>
    </ConfirmDialog>
  );
}
