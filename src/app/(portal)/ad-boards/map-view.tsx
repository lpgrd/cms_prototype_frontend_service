"use client";

import { MapPinned } from "lucide-react";
import dynamic from "next/dynamic";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Alert, Card, Checkbox, Empty, ErrorState } from "@/components/ui";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api";
import { plural } from "@/lib/format";
import type { AdBoardPin } from "@/lib/types";

const MapSkeleton = () => <Skeleton className="h-[65dvh] min-h-80 w-full rounded-lg" />;

// Leaflet needs a browser; load the map on the client only.
const BoardMap = dynamic(() => import("./board-map"), { ssr: false, loading: MapSkeleton });

export const NO_BOARDS_COPY = {
  title: "No ad boards yet",
  description: "Boards are recorded on site with the field app: it saves the exact GPS position and a photo, even without signal.",
};

/** All boards on a map. Removed boards are hidden unless asked for. */
export function MapView({ onOpen }: { onOpen: (id: string) => void }) {
  const [showRemoved, setShowRemoved] = useState(false);
  const { data, isLoading, error } = useQuery({
    queryKey: ["ad-boards", "map"],
    queryFn: () => api.get<{ items: AdBoardPin[]; truncated: boolean }>("/ad-boards/map"),
  });

  if (isLoading) return <MapSkeleton />;
  if (error) return <ErrorState error={error} />;
  const all = data?.items ?? [];
  if (!all.length) {
    return (
      <Card>
        <Empty icon={MapPinned} {...NO_BOARDS_COPY} />
      </Card>
    );
  }
  const removed = all.filter((b) => b.status === "REMOVED").length;
  const boards = showRemoved ? all : all.filter((b) => b.status !== "REMOVED");

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <div className="flex flex-wrap items-center gap-4 text-muted-foreground">
          <span>{plural(all.length - removed, "active board")}</span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-3 rounded-full border-2 border-background bg-primary ring-1 ring-border" aria-hidden />
            Active
          </span>
          {showRemoved && (
            <span className="inline-flex items-center gap-1.5">
              <span className="size-3 rounded-full border-2 border-dashed border-muted-foreground bg-background" aria-hidden />
              Removed
            </span>
          )}
        </div>
        {removed > 0 && <Checkbox label={`Show removed (${removed})`} checked={showRemoved} onCheckedChange={setShowRemoved} />}
      </div>
      {data?.truncated && <Alert tone="warning">Only the first {plural(all.length, "board")} are shown on the map.</Alert>}
      {boards.length ? (
        <BoardMap boards={boards} onOpen={onOpen} />
      ) : (
        <Card>
          <Empty
            icon={MapPinned}
            title="No active boards"
            description="Every recorded board is marked removed. Tick “Show removed” to see them."
          />
        </Card>
      )}
    </div>
  );
}
