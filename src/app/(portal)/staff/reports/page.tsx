"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Download, FileBarChart } from "lucide-react";
import { useState } from "react";
import { Card, Empty, ErrorState, HIDE_BELOW, SelectInput, Table, TableSkeleton, Td, Th } from "@/components/ui";
import { TabIntro } from "@/components/section-tabs";
import { api } from "@/lib/api";
import { storeToday } from "@/lib/orders";
import { mins, who } from "@/lib/staff";
import type { MonthRow, ShopHours } from "@/lib/types";
import { cn } from "@/lib/utils";

/** The last twelve months, newest first, as YYYY-MM. */
function lastMonths() {
  const [y, m] = storeToday().split("-").map(Number);
  return Array.from({ length: 12 }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 1 - i, 1));
    return {
      value: d.toISOString().slice(0, 7),
      label: d.toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" }),
    };
  });
}

/** Each person's month: days present, late, absent, off, hours, time out of the shop and day offs saved. */
export default function StaffReportsPage() {
  const months = lastMonths();
  const [month, setMonth] = useState(months[0].value);
  const { data, isLoading, isFetching, error } = useQuery({
    queryKey: ["staff-month", month],
    queryFn: () => api.get<{ month: string; hours: ShopHours; rows: MonthRow[] }>("/staff/reports/month", { month }),
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <TabIntro>
        Counts the days of the month up to today. Late is after opening time; left early is before closing time; forgot leaving is a day
        closed at closing time because leaving wasn&apos;t marked.
      </TabIntro>
      <Card padded={false}>
        <div className="flex flex-col gap-3 border-b border-border p-3 sm:flex-row sm:items-center">
          <SelectInput className="sm:w-52" aria-label="Month" value={month} onValueChange={setMonth} options={months} />
          <a
            href={`/api/staff/reports/month.csv?month=${month}`}
            className="inline-flex h-9 items-center gap-1.5 rounded-md px-3 text-sm font-medium text-primary hover:underline sm:ml-auto"
            download
          >
            <Download className="size-4" aria-hidden />
            Excel
          </a>
        </div>
        {isLoading ? (
          <TableSkeleton rows={6} columns={8} />
        ) : error || !data ? (
          <div className="p-4">
            <ErrorState error={error} />
          </div>
        ) : !data.rows.length ? (
          <Empty icon={FileBarChart} title="No one to report on" description="Add people to the staff on the Setup tab." />
        ) : (
          <div className={cn("overflow-x-auto", isFetching && "opacity-60 transition-opacity")} aria-busy={isFetching}>
            <Table>
              <thead>
                <tr>
                  <Th>Person</Th>
                  <Th className="text-right">Present</Th>
                  <Th className="text-right">Late</Th>
                  <Th className={cn(HIDE_BELOW.sm, "text-right")}>Absent</Th>
                  <Th className={cn(HIDE_BELOW.md, "text-right")}>Day offs</Th>
                  <Th className={cn(HIDE_BELOW.md, "text-right")}>Leave</Th>
                  <Th className={cn(HIDE_BELOW.lg, "text-right")}>Left early</Th>
                  <Th className={cn(HIDE_BELOW.lg, "text-right")}>Forgot leaving</Th>
                  <Th className={cn(HIDE_BELOW.sm, "text-right")}>Hours</Th>
                  <Th className={cn(HIDE_BELOW.xl, "text-right")}>Out (work · personal)</Th>
                  <Th className={cn(HIDE_BELOW.lg, "text-right")}>Saved day offs</Th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((r) => (
                  <tr key={r.userId} className="tabular hover:bg-accent/50">
                    <Td>
                      <div className="font-medium">{r.name}</div>
                      <div className="text-xs text-muted-foreground">{who(r)}</div>
                    </Td>
                    <Td className="text-right">{r.present}</Td>
                    <Td className="text-right">
                      {r.late || "—"}
                      {r.lateMinutes > 0 && <div className="text-xs text-muted-foreground">{mins(r.lateMinutes)}</div>}
                    </Td>
                    <Td className={cn(HIDE_BELOW.sm, "text-right", r.absent > 0 && "font-semibold text-destructive")}>{r.absent || "—"}</Td>
                    <Td className={cn(HIDE_BELOW.md, "text-right")}>{r.dayOffs || "—"}</Td>
                    <Td className={cn(HIDE_BELOW.md, "text-right")}>{r.leave || "—"}</Td>
                    <Td className={cn(HIDE_BELOW.lg, "text-right")}>{r.leftEarly || "—"}</Td>
                    <Td className={cn(HIDE_BELOW.lg, "text-right")}>{r.forgotLeaving || "—"}</Td>
                    <Td className={cn(HIDE_BELOW.sm, "text-right")}>{r.hoursWorked || "—"}</Td>
                    <Td className={cn(HIDE_BELOW.xl, "text-right whitespace-nowrap")}>
                      {r.timesOut ? `${r.outWorkHours}h · ${r.outPersonalHours}h` : "—"}
                      {r.notMarkedBack > 0 && <div className="text-xs text-destructive">{r.notMarkedBack} not marked back</div>}
                    </Td>
                    <Td className={cn(HIDE_BELOW.lg, "text-right")}>{r.savedDayOffs}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </div>
        )}
      </Card>
    </>
  );
}
