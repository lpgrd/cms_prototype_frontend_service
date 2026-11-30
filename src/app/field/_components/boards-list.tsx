"use client";

import { MapPinned, Search, Signpost } from "lucide-react";
import { useMemo, useState } from "react";
import { Empty, Input, Spinner } from "@/components/ui";
import { cn } from "@/lib/utils";
import { isWaiting, LocalBoard } from "../_lib/db";
import { googleMapsUrl } from "../_lib/geo";
import { useField } from "../_lib/state";
import { AccuracyBadge, BoardPhoto, SyncBadge } from "./shared";

type Filter = "all" | "mine" | "waiting";

/**
 * The boards on this device. On a phone a row opens the board; beside the map (large screens) a row selects the board
 * on the map instead (`onSelect`), and the selected one is highlighted.
 */
export function BoardsList({
  onOpen,
  onSelect,
  selectedId = null,
}: {
  onOpen: (localId: string) => void;
  onSelect?: (board: LocalBoard) => void;
  selectedId?: string | null;
}) {
  const { boards, can } = useField();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (boards ?? []).filter((b) => {
      if (filter === "mine" && b.origin !== "local") return false;
      if (filter === "waiting" && !isWaiting(b)) return false;
      return (
        !q || b.name.toLowerCase().includes(q) || (b.reference ?? "").toLowerCase().includes(q) || (b.notes ?? "").toLowerCase().includes(q)
      );
    });
  }, [boards, search, filter]);
  const waiting = (boards ?? []).filter(isWaiting).length;

  if (boards === null) return <Spinner />;

  return (
    <div className={cn("space-y-3 p-4", onSelect ? "pb-6" : "pb-28")}>
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search name, AB number or notes"
          aria-label="Search boards"
          className="h-11 pl-9 text-base"
        />
      </div>
      {/* The portal's view toggle: outlined group, the chosen option filled with the primary colour. */}
      <div className="flex rounded-md border border-border p-0.5" role="group" aria-label="Show">
        {(
          [
            ["all", "All"],
            ["mine", "This device"],
            ["waiting", `Waiting${waiting ? ` (${waiting})` : ""}`],
          ] as [Filter, string][]
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            aria-pressed={filter === key}
            onClick={() => setFilter(key)}
            className={cn(
              "h-9 flex-1 rounded text-sm font-medium transition-colors",
              filter === key ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {shown.length === 0 ? (
        <Empty
          icon={Signpost}
          title={boards.length ? "No boards match" : "No ad boards yet"}
          description={
            boards.length
              ? "Try another search or filter."
              : can("adboards.record") || can("adboards.manage")
                ? 'Stand next to a board and tap "Record board". No signal is needed.'
                : "Boards recorded by the team appear here once this device syncs."
          }
        />
      ) : (
        <ul className="divide-y divide-border">
          {shown.map((b) => (
            <BoardRow
              key={b.localId}
              board={b}
              selected={b.localId === selectedId}
              onOpen={() => (onSelect ? onSelect(b) : onOpen(b.localId))}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

function BoardRow({ board, onOpen, selected }: { board: LocalBoard; onOpen: () => void; selected: boolean }) {
  return (
    <li
      className={cn("-mx-2 flex items-center gap-3 rounded-lg px-2 py-3", selected && "bg-primary/10")}
      aria-current={selected || undefined}
    >
      <button
        type="button"
        onClick={onOpen}
        className={cn("flex min-w-0 flex-1 items-center gap-3 rounded-md text-left", !selected && "hover:bg-muted/40")}
      >
        <BoardPhoto board={board} className="size-16 shrink-0 rounded-md" />
        <span className="min-w-0 flex-1 space-y-1">
          <span className="block truncate text-[0.95rem] font-semibold text-foreground">{board.name}</span>
          <span className="block truncate text-sm text-muted-foreground">
            {board.reference ?? "Not numbered yet"} · {new Date(board.capturedAt).toLocaleDateString()}
          </span>
          <span className="flex flex-wrap gap-1.5">
            <AccuracyBadge accuracy={board.accuracy} />
            <SyncBadge board={board} />
          </span>
        </span>
      </button>
      <a
        href={googleMapsUrl(board.latitude, board.longitude)}
        target="_blank"
        rel="noopener"
        aria-label={`Open ${board.name} in Google Maps`}
        className="grid size-10 shrink-0 place-items-center rounded-md border border-border text-primary hover:bg-muted"
      >
        <MapPinned className="size-[18px]" aria-hidden />
      </a>
    </li>
  );
}
