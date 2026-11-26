"use client";

import { Video } from "lucide-react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { DateRangeFilter, dateRangeParams, FilterBar, ListEmpty, ListPagination, SortableTh } from "@/components/list-controls";
import { Card, ErrorState, HIDE_BELOW, SelectInput, StatusBadge, Table, TableSkeleton, Td, Th } from "@/components/ui";
import { useListState } from "@/hooks/use-list-state";
import { api } from "@/lib/api";
import { dateTime, mobile } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Paginated, VideoCallBooking } from "@/lib/types";
import { BookingActions, dayLabel, WhatsAppButton, type ActionKind } from "./shared";

/** Searchable list of every booking, including past and cancelled ones. */
export function ListView({ manage, onAction }: { manage: boolean; onAction: (b: VideoCallBooking, kind: ActionKind) => void }) {
  // Opens on the bookings still to be handled, soonest first.
  const list = useListState({
    filters: ["status", "from", "to"] as const,
    defaults: { status: "OPEN" },
    sort: { by: "scheduledAt", dir: "ASC" },
  });
  const f = list.filters;

  const { data, isLoading, isFetching, error } = useQuery({
    queryKey: ["video-calls", "list", list.apiParams, f],
    queryFn: () =>
      api.get<Paginated<VideoCallBooking>>("/video-calls", { ...list.apiParams, status: f.status, ...dateRangeParams(f.from, f.to) }),
    placeholderData: keepPreviousData,
  });

  return (
    <Card padded={false}>
      <FilterBar list={list} placeholder="Customer name or mobile">
        <SelectInput
          className="sm:w-44"
          aria-label="Status"
          value={f.status}
          onValueChange={(v) => list.setFilter("status", v)}
          options={[
            { value: "OPEN", label: "To handle" },
            { value: "REQUESTED", label: "Requested" },
            { value: "CONFIRMED", label: "Confirmed" },
            { value: "COMPLETED", label: "Completed" },
            { value: "CANCELLED", label: "Cancelled" },
            { value: "", label: "All statuses" },
          ]}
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
          noun="video calls"
          icon={Video}
          {...(f.status === "OPEN"
            ? { title: "No video calls to handle", description: "New bookings from the website appear here." }
            : { title: "No video calls yet", description: "Customers book video calls from the website; bookings appear here." })}
        />
      ) : (
        <div className={isFetching ? "opacity-60 transition-opacity" : "transition-opacity"} aria-busy={isFetching}>
          <Table>
            <thead>
              <tr>
                <Th>Customer</Th>
                <SortableTh column="scheduledAt" sort={list.sort} onSort={list.toggleSort} firstDir="ASC">
                  Call time
                </SortableTh>
                <Th className={HIDE_BELOW.lg}>Looking for</Th>
                <SortableTh column="createdAt" sort={list.sort} onSort={list.toggleSort} firstDir="DESC" className={HIDE_BELOW.xl}>
                  Booked
                </SortableTh>
                <Th className={HIDE_BELOW.sm}>Status</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {data.items.map((b) => {
                const note = b.status === "CANCELLED" ? b.cancelReason : b.staffNotes;
                return (
                  <tr key={b.id}>
                    <Td>
                      <div className="font-medium">{b.name}</div>
                      <div className="mt-0.5 text-xs text-muted-foreground">
                        {mobile(b.mobile)} · {b.reference}
                      </div>
                      <div className="mt-0.5 text-xs text-muted-foreground lg:hidden">
                        {b.interest} · {b.language}
                      </div>
                      <div className="mt-1 sm:hidden">
                        <StatusBadge status={b.status} />
                      </div>
                    </Td>
                    <Td className="whitespace-nowrap">
                      <div className="font-medium">{dayLabel(b.scheduledDate)}</div>
                      <div className="text-xs text-muted-foreground">{b.slot}</div>
                    </Td>
                    <Td className={HIDE_BELOW.lg}>
                      {b.interest}
                      <div className="text-xs text-muted-foreground">{b.language}</div>
                    </Td>
                    <Td className={cn(HIDE_BELOW.xl, "text-muted-foreground")}>{dateTime(b.createdAt)}</Td>
                    <Td className={HIDE_BELOW.sm}>
                      <StatusBadge status={b.status} />
                      {note && <div className="mt-0.5 max-w-56 text-xs text-muted-foreground">{note}</div>}
                    </Td>
                    <Td className="text-right">
                      <div className="flex flex-col items-end gap-1 sm:flex-row sm:justify-end">
                        <WhatsAppButton booking={b} />
                        {manage && <BookingActions booking={b} onAction={(kind) => onAction(b, kind)} />}
                      </div>
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
          <ListPagination list={list} total={data.total} noun="video call" />
        </div>
      )}
    </Card>
  );
}
