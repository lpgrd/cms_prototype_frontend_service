"use client";

import { CloudOff, Eye, EyeOff, Map as MapIcon, Scan } from "lucide-react";
import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui";
import { LocalBoard } from "../_lib/db";
import { googleMapsUrl } from "../_lib/geo";
import { useField } from "../_lib/state";
import { AccuracyBadge, BoardPhoto, SyncBadge } from "./shared";

const MapCanvas = dynamic(() => import("./map-canvas"), {
  ssr: false,
  loading: () => <div className="size-full animate-pulse bg-muted motion-reduce:animate-none" />,
});

/**
 * Every board on the map. On its own (phone) it keeps its own selection; beside the list (large screens) the
 * selection is shared with the list through `focus` / `onFocusChange`, and the map flies to it.
 */
export function BoardsMap({
  onOpen,
  focus,
  onFocusChange,
}: {
  onOpen: (localId: string) => void;
  focus?: LocalBoard | null;
  onFocusChange?: (board: LocalBoard | null) => void;
}) {
  const { boards, online } = useField();
  const [ownSelection, setOwnSelection] = useState<LocalBoard | null>(null);
  const controlled = onFocusChange !== undefined;
  const selected = controlled ? (focus ?? null) : ownSelection;
  const setSelected = controlled ? onFocusChange : setOwnSelection;
  const [showRemoved, setShowRemoved] = useState(false);
  const [fitKey, setFitKey] = useState(0);

  const visible = useMemo(() => (boards ?? []).filter((b) => showRemoved || b.status !== "REMOVED"), [boards, showRemoved]);
  const removedCount = (boards ?? []).filter((b) => b.status === "REMOVED").length;

  return (
    <div className="relative h-full">
      <MapCanvas boards={visible} fitKey={fitKey} onSelect={setSelected} focus={controlled ? selected : null} />

      <div className="absolute top-3 right-3 z-[1000] flex flex-col gap-2">
        <MapButton label="Show all boards" onClick={() => setFitKey((k) => k + 1)}>
          <Scan className="size-[18px]" aria-hidden />
        </MapButton>
        {removedCount > 0 && (
          <MapButton label={showRemoved ? "Hide removed boards" : "Show removed boards"} onClick={() => setShowRemoved((s) => !s)}>
            {showRemoved ? <Eye className="size-[18px]" aria-hidden /> : <EyeOff className="size-[18px]" aria-hidden />}
          </MapButton>
        )}
      </div>

      <div className="absolute top-3 left-3 z-[1000] space-y-1.5">
        <div className="space-y-1 rounded-lg border border-foreground/10 bg-background p-2.5 text-xs shadow-sm">
          <Legend className="border-background bg-primary" label="Active" />
          <Legend className="border-primary bg-background" label="Not uploaded yet" />
          <Legend className="border-dashed border-muted-foreground bg-background" label="Removed" />
        </div>
        {!online && (
          <div className="flex items-center gap-1.5 rounded-lg border border-foreground/10 bg-background px-2.5 py-1.5 text-xs text-muted-foreground shadow-sm">
            <CloudOff className="size-3.5" aria-hidden />
            Offline: shows areas viewed before
          </div>
        )}
      </div>

      {selected && (
        <div className="absolute inset-x-3 bottom-3 z-[1000] flex gap-3 rounded-xl border border-foreground/10 bg-card p-3 shadow-lg lg:right-auto lg:left-3 lg:w-[26rem]">
          <BoardPhoto board={selected} className="size-20 shrink-0 rounded-md" />
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex items-start justify-between gap-2">
              <div className="truncate font-semibold">{selected.name}</div>
              <button type="button" className="text-xs text-muted-foreground" onClick={() => setSelected(null)}>
                Close
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <AccuracyBadge accuracy={selected.accuracy} />
              <SyncBadge board={selected} />
            </div>
            <div className="flex gap-2">
              <a
                href={googleMapsUrl(selected.latitude, selected.longitude)}
                target="_blank"
                rel="noopener"
                className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-primary px-3 text-sm font-medium text-primary-foreground"
              >
                <MapIcon className="size-4" aria-hidden />
                Google Maps
              </a>
              <Button variant="secondary" className="h-9" onClick={() => onOpen(selected.localId)}>
                Details
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function MapButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="grid size-10 place-items-center rounded-lg border border-foreground/10 bg-background text-foreground shadow-sm hover:bg-muted"
    >
      {children}
    </button>
  );
}

function Legend({ className, label }: { className: string; label: string }) {
  return (
    <div className="flex items-center gap-1.5">
      <span className={`size-3 rounded-full border-2 ${className}`} aria-hidden />
      {label}
    </div>
  );
}
