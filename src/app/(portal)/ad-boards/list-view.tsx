"use client";

import { ExternalLink, ImageOff, MapPinned } from "lucide-react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { DateRangeFilter, dateRangeParams, FilterBar, ListEmpty, ListPagination, SortableTh } from "@/components/list-controls";
import { Card, ErrorState, HIDE_BELOW, SelectInput, StatusBadge, Table, TableSkeleton, Td, Th } from "@/components/ui";
import { useListState } from "@/hooks/use-list-state";
import { api } from "@/lib/api";
import { metres, storeDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { AdBoard, Paginated } from "@/lib/types";
import { NO_BOARDS_COPY } from "./map-view";

export function BoardThumb({ board, className }: { board: Pick<AdBoard, "id" | "name" | "hasPhoto">; className?: string }) {
  if (!board.hasPhoto) {
    return (
      <div className={cn("flex items-center justify-center rounded-md bg-muted text-muted-foreground", className)} title="No photo yet">
        <ImageOff className="size-4" aria-label="No photo yet" />
      </div>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- authenticated API image, nothing to optimise
    <img
      src={`/api/ad-boards/${board.id}/photo`}
      alt={`Photo of ${board.name}`}
      loading="lazy"
      className={cn("rounded-md object-cover", className)}
    />
  );
}

export function GoogleMapsLink({ url, className }: { url: string; className?: string }) {
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener"
      onClick={(e) => e.stopPropagation()}
      className={cn("inline-flex items-center gap-1 text-sm font-medium text-primary underline-offset-2 hover:underline", className)}
    >
      Google Maps
      <ExternalLink className="size-3.5" aria-hidden />
    </a>
  );
}

/** Searchable table of every board. */
export function ListView({ onOpen }: { onOpen: (id: string) => void }) {
  const list = useListState({
    filters: ["status", "from", "to"] as const,
    defaults: { status: "ACTIVE" },
    sort: { by: "capturedAt", dir: "DESC" },
  });
  const f = list.filters;

  const { data, isLoading, isFetching, error } = useQuery({
    queryKey: ["ad-boards", "list", list.apiParams, f],
    queryFn: () => api.get<Paginated<AdBoard>>("/ad-boards", { ...list.apiParams, status: f.status, ...dateRangeParams(f.from, f.to) }),
    placeholderData: keepPreviousData,
  });

  return (
    <Card padded={false}>
      <FilterBar list={list} placeholder="Name, notes or reference (AB-12)">
        <SelectInput
          className="sm:w-40"
          aria-label="Status"
          value={f.status}
          onValueChange={(v) => list.setFilter("status", v)}
          options={[
            { value: "ACTIVE", label: "Active" },
            { value: "REMOVED", label: "Removed" },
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
        <ListEmpty list={list} noun="ad boards" icon={MapPinned} {...NO_BOARDS_COPY} />
      ) : (
        <div className={isFetching ? "opacity-60 transition-opacity" : "transition-opacity"} aria-busy={isFetching}>
          <Table>
            <thead>
              <tr>
                <Th className={HIDE_BELOW.sm}>
                  <span className="sr-only">Photo</span>
                </Th>
                <SortableTh column="name" sort={list.sort} onSort={list.toggleSort} firstDir="ASC">
                  Board
                </SortableTh>
                <SortableTh column="capturedAt" sort={list.sort} onSort={list.toggleSort} firstDir="DESC" className={HIDE_BELOW.md}>
                  Recorded
                </SortableTh>
                <Th className={HIDE_BELOW.lg}>Accuracy</Th>
                <Th className={HIDE_BELOW.xl}>Recorded by</Th>
                <Th className={HIDE_BELOW.sm}>Status</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {data.items.map((b) => (
                <tr key={b.id} className="cursor-pointer hover:bg-accent/50" onClick={() => onOpen(b.id)}>
                  <Td className={HIDE_BELOW.sm}>
                    <BoardThumb board={b} className="size-12" />
                  </Td>
                  <Td>
                    <button type="button" className="text-left font-medium hover:underline" onClick={() => onOpen(b.id)}>
                      {b.name}
                    </button>
                    <div className="mt-0.5 text-xs text-muted-foreground">
                      {b.reference}
                      <span className="md:hidden"> · {storeDateTime(b.capturedAt)}</span>
                    </div>
                    <div className="mt-1 sm:hidden">
                      <StatusBadge status={b.status} />
                    </div>
                  </Td>
                  <Td className={cn(HIDE_BELOW.md, "whitespace-nowrap text-muted-foreground")}>{storeDateTime(b.capturedAt)}</Td>
                  <Td className={cn(HIDE_BELOW.lg, "tabular")}>{metres(b.accuracy)}</Td>
                  <Td className={cn(HIDE_BELOW.xl, "text-muted-foreground")}>{b.recordedBy?.name ?? "—"}</Td>
                  <Td className={HIDE_BELOW.sm}>
                    <StatusBadge status={b.status} />
                  </Td>
                  <Td className="text-right">
                    <GoogleMapsLink url={b.googleMapsUrl} />
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
          <ListPagination list={list} total={data.total} noun="ad board" />
        </div>
      )}
    </Card>
  );
}
