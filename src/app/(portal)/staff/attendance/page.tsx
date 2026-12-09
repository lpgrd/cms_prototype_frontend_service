"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { CalendarDays } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { Card, DatePicker, Empty, ErrorState, PageSkeleton, SelectInput, TableSkeleton } from "@/components/ui";
import { TabIntro } from "@/components/section-tabs";
import { api } from "@/lib/api";
import { storeToday } from "@/lib/orders";
import { addDays, clock, mins, onStaff, shortDay, STATUS_CELL, STATUS_LABEL, STATUS_SHORT, useStaffPeople, weekday } from "@/lib/staff";
import type { Attendance, DayStatus } from "@/lib/types";
import { cn } from "@/lib/utils";
import { DayDialog } from "./day-dialog";

export default function AttendancePage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <AttendanceGrid />
    </Suspense>
  );
}

const LEGEND: DayStatus[] = ["PRESENT", "LATE", "ABSENT", "DAY_OFF", "LEAVE", "LEAVE_PENDING", "NOT_IN"];

/** Everyone's days in a range, one cell per day; open a cell to see the photos and correct the times. */
function AttendanceGrid() {
  const params = useSearchParams();
  const router = useRouter();
  const today = storeToday();
  const [from, setFrom] = useState(params.get("from") ?? addDays(today, -13));
  const [to, setTo] = useState(params.get("to") ?? today);
  const userId = params.get("userId") ?? "";
  const [open, setOpen] = useState<{ userId: string; day: string } | null>(null);
  const { data: people } = useStaffPeople();

  const tooLong = (Date.parse(to) - Date.parse(from)) / 864e5 > 92;
  const { data, isLoading, isFetching, error } = useQuery({
    queryKey: ["staff-attendance", from, to, userId],
    queryFn: () => api.get<Attendance>("/staff/attendance", { from, to, userId }),
    placeholderData: keepPreviousData,
    enabled: !tooLong && from <= to,
  });
  const setPerson = (v: string) => {
    const q = new URLSearchParams(params.toString());
    if (v) q.set("userId", v);
    else q.delete("userId");
    router.replace(`/staff/attendance?${q}`);
  };

  return (
    <>
      <TabIntro>
        Marked with a PIN and a photo at the entrance tablet. Open a day to see the photos, enter a missing arrival or leaving, or correct a
        time.
      </TabIntro>
      <Card padded={false}>
        <div className="flex flex-col gap-3 border-b border-border p-3 sm:flex-row sm:flex-wrap sm:items-center">
          <SelectInput
            className="sm:w-52"
            aria-label="Person"
            value={userId}
            onValueChange={setPerson}
            options={[{ value: "", label: "Everyone" }, ...onStaff(people).map((p) => ({ value: p.id, label: p.name }))]}
          />
          <div className="flex items-center gap-2">
            <DatePicker value={from} onChange={(v) => v && setFrom(v)} className="w-40" />
            <span className="text-sm text-muted-foreground">to</span>
            <DatePicker value={to} onChange={(v) => v && setTo(v)} className="w-40" />
          </div>
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground sm:ml-auto">
            {LEGEND.map((s) => (
              <span key={s} className="inline-flex items-center gap-1">
                <span className={cn("grid h-5 min-w-5 place-items-center rounded px-1 text-[10px] font-semibold", STATUS_CELL[s])}>
                  {STATUS_SHORT[s]}
                </span>
                {STATUS_LABEL[s]}
              </span>
            ))}
          </div>
        </div>
        {tooLong || from > to ? (
          <div className="p-4">
            <ErrorState error={new Error(from > to ? "The end date is before the start date." : "Pick at most three months at a time.")} />
          </div>
        ) : isLoading ? (
          <TableSkeleton rows={6} columns={8} />
        ) : error || !data ? (
          <div className="p-4">
            <ErrorState error={error} />
          </div>
        ) : !data.people.length ? (
          <Empty icon={CalendarDays} title="No one to show" description="Add people to the staff on the Setup tab." />
        ) : (
          <div className={cn("overflow-x-auto", isFetching && "opacity-60 transition-opacity")} aria-busy={isFetching}>
            <table className="w-full border-separate border-spacing-0 text-sm">
              <thead>
                <tr>
                  <th className="sticky left-0 z-10 min-w-40 border-b border-border bg-background px-3 py-2 text-left font-medium text-muted-foreground">
                    Person
                  </th>
                  {data.days.map((d) => (
                    <th
                      key={d}
                      className={cn(
                        "border-b border-border px-0.5 py-2 text-center text-xs font-medium text-muted-foreground",
                        d === today && "text-foreground",
                      )}
                    >
                      <div>{weekday(d)}</div>
                      <div className="tabular">{Number(d.slice(8))}</div>
                    </th>
                  ))}
                  <th className="border-b border-border px-3 py-2 text-right text-xs font-medium text-muted-foreground">Present · late</th>
                </tr>
              </thead>
              <tbody>
                {data.people.map((p) => {
                  const present = p.days.filter((d) => d.status === "PRESENT" || d.status === "LATE").length;
                  const late = p.days.filter((d) => d.status === "LATE").length;
                  return (
                    <tr key={p.userId}>
                      <td className="sticky left-0 z-10 border-b border-border bg-background px-3 py-1.5">
                        <div className={cn("font-medium", !p.active && "text-muted-foreground")}>{p.name}</div>
                        {!p.active && <div className="text-xs text-muted-foreground">left the staff</div>}
                      </td>
                      {p.days.map((d) => (
                        <td key={d.day} className="border-b border-border px-0.5 py-1.5 text-center">
                          <button
                            type="button"
                            onClick={() => setOpen({ userId: p.userId, day: d.day })}
                            title={`${p.name}, ${shortDay(d.day)}: ${STATUS_LABEL[d.status]}${d.in ? `, in ${clock(d.in.time)}` : ""}${d.out ? `, left ${clock(d.out.time)}` : ""}${d.outMinutes ? `, out ${mins(d.outMinutes)}` : ""}`}
                            aria-label={`${p.name}, ${shortDay(d.day)}: ${STATUS_LABEL[d.status]}`}
                            className={cn(
                              "relative grid h-8 w-full min-w-8 place-items-center rounded text-[11px] font-semibold hover:ring-2 hover:ring-primary/40",
                              STATUS_CELL[d.status],
                            )}
                          >
                            {STATUS_SHORT[d.status]}
                            {(d.in?.source === "MANUAL" || d.out?.source === "MANUAL" || d.out?.source === "AUTO") && (
                              <span aria-hidden className="absolute top-0.5 right-0.5 size-1.5 rounded-full bg-current opacity-60" />
                            )}
                          </button>
                        </td>
                      ))}
                      <td className="tabular border-b border-border px-3 py-1.5 text-right whitespace-nowrap">
                        {present} · {late}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="p-3 text-xs text-muted-foreground">A dot in a cell: a time entered by the office, or leaving not marked.</p>
          </div>
        )}
      </Card>
      {open && data && <DayDialog data={data} userId={open.userId} day={open.day} onClose={() => setOpen(null)} />}
    </>
  );
}
