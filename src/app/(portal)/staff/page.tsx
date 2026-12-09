"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PackageCheck, Users } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { Badge, Button, Card, DatePicker, Empty, ErrorState, HIDE_BELOW, Stat, Table, TableSkeleton, Td, Th } from "@/components/ui";
import { TabIntro } from "@/components/section-tabs";
import { api, errorMessage } from "@/lib/api";
import { day as fmtDay, storeToday } from "@/lib/orders";
import { clock, firstName, SLOT_LABEL, STATUS_LABEL, STATUS_TONE, who } from "@/lib/staff";
import type { StaffToday } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useCan } from "@/providers/auth";
import { StaffPhoto } from "./_components/photo";

/** The floor on one day: who is in, late, stepped out or off, where they stand, and jewellery still outside. */
export default function StaffTodayPage() {
  const manage = useCan()("staff.manage");
  const qc = useQueryClient();
  const [day, setDay] = useState(storeToday());
  const { data, isLoading, isFetching, error } = useQuery({
    queryKey: ["staff-today", day],
    queryFn: () => api.get<StaffToday>("/staff/today", { day }),
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
  });
  const back = useMutation({
    mutationFn: (id: string) => api.post(`/staff/outings/${id}/item-back`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["staff-today"] });
      toast.success("Marked brought back");
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const isToday = day === storeToday();
  const c = data?.counts;

  return (
    <>
      <TabIntro actions={<DatePicker value={day} onChange={(v) => setDay(v || storeToday())} className="w-44" />}>
        {data && (
          <>
            {isToday ? `Now ${clock(data.now.time)}` : fmtDay(day)} · shop hours {clock(data.hours.openTime)} to{" "}
            {clock(data.hours.closeTime)}
            {data.planned
              ? data.published
                ? " · counters published"
                : " · counters planned, not published yet"
              : " · counters not planned"}
            {!data.planned && (
              <>
                {" "}
                (
                <Link href={`/staff/rota?week=${day}`} className="text-primary underline-offset-2 hover:underline">
                  plan them
                </Link>
                )
              </>
            )}
          </>
        )}
      </TabIntro>
      {c && (
        <div className="mb-10 grid grid-cols-2 gap-6 sm:grid-cols-3 lg:grid-cols-6">
          <Stat
            label={isToday ? "In the shop" : "Came in"}
            value={isToday ? c.in : c.staff - c.absent - c.off - c.notIn}
            sub={`of ${c.staff} on the staff`}
            accent
          />
          <Stat label="Late" value={c.late} />
          <Stat label={isToday ? "Not in yet" : "Not marked"} value={c.notIn} />
          <Stat label="Absent" value={c.absent} />
          <Stat label="Off or on leave" value={c.off} />
          <Stat label="Stepped out now" value={c.outNow} />
        </div>
      )}

      {data && data.outside.length > 0 && (
        <Card title={`Jewellery outside (${data.outside.length})`} className="mb-10">
          <p className="mb-4 text-sm text-muted-foreground">
            Taken out for polishing or repair and not marked brought back yet. Anyone can mark it back on the entrance tablet.
          </p>
          <ul className="divide-y divide-border">
            {data.outside.map((o) => (
              <li key={o.id} className="flex items-center gap-3 py-3">
                {o.photoItemId ? (
                  <StaffPhoto id={o.photoItemId} alt={`${o.reason}: ${o.note ?? ""}`} />
                ) : (
                  <div className="size-14 rounded-md bg-secondary" />
                )}
                <div className="min-w-0 flex-1 text-sm">
                  <div className="font-medium">
                    {o.icon} {o.reason}
                    {o.note ? ` · ${o.note}` : ""}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    Taken by {o.by.name} on {fmtDay(o.day)} at {clock(o.outAt)}
                  </div>
                </div>
                {manage && (
                  <Button
                    variant="secondary"
                    size="sm"
                    icon={<PackageCheck className="size-4" aria-hidden />}
                    loading={back.isPending && back.variables === o.id}
                    onClick={() => back.mutate(o.id)}
                  >
                    Brought back
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card padded={false}>
        {isLoading ? (
          <TableSkeleton rows={6} columns={5} />
        ) : error || !data ? (
          <div className="p-4">
            <ErrorState error={error} />
          </div>
        ) : !data.people.length ? (
          <Empty
            icon={Users}
            title="No one on the staff yet"
            description="Add people to the staff on the Setup tab; they mark attendance with their PIN at the entrance tablet."
          />
        ) : (
          <div className={isFetching ? "opacity-60 transition-opacity" : "transition-opacity"} aria-busy={isFetching}>
            <Table>
              <thead>
                <tr>
                  <Th>Person</Th>
                  <Th>Status</Th>
                  <Th className={HIDE_BELOW.sm}>Arrived</Th>
                  <Th className={HIDE_BELOW.md}>Left</Th>
                  <Th className={HIDE_BELOW.lg}>Counter or route</Th>
                </tr>
              </thead>
              <tbody>
                {data.people.map((p) => (
                  <tr key={p.userId} className="hover:bg-accent/50">
                    <Td>
                      <Link href={`/staff/attendance?userId=${p.userId}`} className="font-medium hover:underline">
                        {p.name}
                      </Link>
                      <div className="text-xs text-muted-foreground">{who(p)}</div>
                    </Td>
                    <Td>
                      <Badge tone={STATUS_TONE[p.status]}>{STATUS_LABEL[p.status]}</Badge>
                      {p.in && p.in.lateBy > 0 && <div className="mt-1 text-xs text-muted-foreground">{p.in.lateBy} min late</div>}
                      {p.off?.leaveType && <div className="mt-1 text-xs text-muted-foreground">{p.off.leaveType}</div>}
                      {p.outNow && (
                        <div className="mt-1 text-xs font-medium">
                          {p.outNow.icon} Out for {p.outNow.reason.toLowerCase()} since {clock(p.outNow.since)}
                          {p.outNow.note && <span className="font-normal text-muted-foreground"> · {p.outNow.note}</span>}
                        </div>
                      )}
                      <div className="mt-1 text-xs text-muted-foreground sm:hidden">
                        {p.in ? `In ${clock(p.in.time)}` : ""}
                        {p.out ? ` · Left ${clock(p.out.time)}` : ""}
                      </div>
                    </Td>
                    <Td className={cn(HIDE_BELOW.sm, "tabular whitespace-nowrap")}>
                      {p.in ? clock(p.in.time) : "—"}
                      {p.in?.source === "MANUAL" && <div className="text-xs text-muted-foreground">by the office</div>}
                    </Td>
                    <Td className={cn(HIDE_BELOW.md, "tabular whitespace-nowrap")}>
                      {p.out ? clock(p.out.time) : "—"}
                      {p.out?.source === "AUTO" && <div className="text-xs text-destructive">forgot to mark</div>}
                      {p.outings.length > 0 && <div className="text-xs text-muted-foreground">stepped out {p.outings.length}×</div>}
                    </Td>
                    <Td className={cn(HIDE_BELOW.lg, "text-sm")}>
                      {p.counter ? (
                        <>
                          {p.counter.name}{" "}
                          <span className="text-xs text-muted-foreground">({SLOT_LABEL[p.counter.role].toLowerCase()})</span>
                        </>
                      ) : p.route ? (
                        <span className="text-muted-foreground">{p.route}</span>
                      ) : (
                        "—"
                      )}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </div>
        )}
      </Card>
      {data && data.people.some((p) => p.status === "LEAVE_PENDING") && (
        <p className="mt-4 text-sm text-muted-foreground">
          Leave waiting for the owner:{" "}
          {data.people
            .filter((p) => p.status === "LEAVE_PENDING")
            .map((p) => firstName(p.name))
            .join(", ")}
          .{" "}
          <Link href="/staff/leave" className="text-primary underline-offset-2 hover:underline">
            Decide on the Leave tab
          </Link>
          .
        </p>
      )}
    </>
  );
}
