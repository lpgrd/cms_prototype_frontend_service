"use client";

import { useQuery } from "@tanstack/react-query";
import { ReceiptText } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Badge, Card, Checkbox, Empty, ErrorState, HIDE_BELOW, Stat, Table, TableSkeleton, Td, Th } from "@/components/ui";
import { api } from "@/lib/api";
import { inr } from "@/lib/format";
import { BILL_STATE_LABEL } from "@/lib/ledger";
import { day } from "@/lib/orders";
import type { DueBill } from "@/lib/types";
import { cn } from "@/lib/utils";

interface Bills {
  items: DueBill[];
  dueCount: number;
  dueTotal: number;
  overdueCount: number;
  overdueTotal: number;
}

/** Vendors' bills not fully paid, earliest pay-by date first. */
export default function BillsDuePage() {
  const [all, setAll] = useState(false);
  const { data, isLoading, error } = useQuery({
    queryKey: ["vendor-bills", all],
    queryFn: () => api.get<Bills>("/vendors/bills", { show: all ? "all" : "open" }),
  });

  return (
    <>
      {data && (
        <div className="mb-10 grid grid-cols-2 gap-6 sm:grid-cols-4">
          <Stat label="Bills to pay" value={data.dueCount} />
          <Stat label="Still due" value={inr(data.dueTotal)} accent />
          <Stat label="Past pay-by date" value={data.overdueCount} />
          <Stat label="Overdue amount" value={inr(data.overdueTotal)} />
        </div>
      )}
      <Card padded={false}>
        <div className="border-b border-border p-3">
          <Checkbox label="Show paid bills too" checked={all} onCheckedChange={setAll} />
        </div>
        {isLoading ? (
          <TableSkeleton rows={4} columns={5} />
        ) : error || !data ? (
          <div className="p-4">
            <ErrorState error={error} />
          </div>
        ) : !data.items.length ? (
          <Empty icon={ReceiptText} title={all ? "No bills yet" : "Nothing to pay"} description="Bills are added on each vendor's page." />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Bill</Th>
                <Th className={HIDE_BELOW.sm}>Pay by</Th>
                <Th className={cn(HIDE_BELOW.md, "text-right")}>Amount</Th>
                <Th className={cn(HIDE_BELOW.lg, "text-right")}>Paid</Th>
                <Th className="text-right">Due</Th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((b) => (
                <tr key={b.id} className="hover:bg-accent/50">
                  <Td>
                    <Link href={`/vendors/${b.vendor.id}?entry=${b.id}`} className="font-medium hover:underline">
                      {b.vendor.name}
                    </Link>
                    <div className="text-xs text-muted-foreground">
                      {b.refNo ? `Bill no. ${b.refNo} · ` : ""}
                      {day(b.entryDate)}
                    </div>
                    <div className={cn("text-xs sm:hidden", b.overdue && "font-semibold text-destructive")}>Pay by {day(b.dueDate)}</div>
                  </Td>
                  <Td className={cn(HIDE_BELOW.sm, "whitespace-nowrap", b.overdue && "font-semibold text-destructive")}>
                    {day(b.dueDate)}
                  </Td>
                  <Td className={cn(HIDE_BELOW.md, "tabular text-right")}>{inr(Number(b.amount))}</Td>
                  <Td className={cn(HIDE_BELOW.lg, "tabular text-right text-muted-foreground")}>{b.paid ? inr(b.paid) : "—"}</Td>
                  <Td className="tabular text-right whitespace-nowrap">
                    <span className="font-semibold">{b.balance > 0 ? inr(b.balance) : "—"}</span>
                    <div className="mt-1">
                      <Badge tone={b.state === "PAID" ? "success" : b.state === "PART" ? "warning" : "danger"}>
                        {BILL_STATE_LABEL[b.state]}
                      </Badge>
                    </div>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </>
  );
}
