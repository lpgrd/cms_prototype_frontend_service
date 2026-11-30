"use client";

import { Ban, CircleAlert, CircleCheck, CloudUpload, ImageOff, LocateFixed } from "lucide-react";
import { useEffect, useState } from "react";
import { Badge } from "@/components/ui";
import { cn } from "@/lib/utils";
import { getPhoto, isWaiting, LocalBoard } from "../_lib/db";
import { fixQuality, metres, QUALITY_LABEL } from "../_lib/geo";

/** Thumb-sized: the portal's button shapes at a 44 px touch height. */
export const tall = "h-11 px-4 text-sm";

export function AccuracyBadge({ accuracy }: { accuracy: number | null | undefined }) {
  const q = fixQuality(accuracy);
  const tone = q === "excellent" || q === "good" ? "success" : q === "fair" ? "warning" : q === "poor" ? "danger" : "neutral";
  return (
    <Badge tone={tone}>
      <LocateFixed className="mr-1 size-3" aria-hidden />
      {metres(accuracy)} · {QUALITY_LABEL[q]}
    </Badge>
  );
}

/** Where a board is in its upload. */
export function SyncBadge({ board }: { board: LocalBoard }) {
  if (!isWaiting(board)) {
    return board.status === "REMOVED" ? (
      <Badge tone="neutral">
        <Ban className="mr-1 size-3" aria-hidden />
        Removed
      </Badge>
    ) : (
      <Badge tone="success">
        <CircleCheck className="mr-1 size-3" aria-hidden />
        Active
      </Badge>
    );
  }
  if (board.syncError) {
    return (
      <Badge tone="danger">
        <CircleAlert className="mr-1 size-3" aria-hidden />
        Upload refused
      </Badge>
    );
  }
  return (
    <Badge tone="warning">
      <CloudUpload className="mr-1 size-3" aria-hidden />
      {board.recordSynced ? "Photo waiting" : "Waiting to upload"}
    </Badge>
  );
}

/** The board's photo: kept on this device when recorded here, else from the server (cached for offline by the app). */
export function BoardPhoto({ board, className }: { board: LocalBoard; className?: string }) {
  const [localUrl, setLocalUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!board.hasLocalPhoto) return;
    let url: string | null = null;
    let alive = true;
    void getPhoto(board.localId).then((blob) => {
      if (!blob || !alive) return;
      url = URL.createObjectURL(blob);
      setLocalUrl(url);
    });
    return () => {
      alive = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [board.localId, board.hasLocalPhoto]);

  const src = board.hasLocalPhoto ? localUrl : board.hasServerPhoto && board.serverId ? `/api/ad-boards/${board.serverId}/photo` : null;
  if (!src) {
    return (
      <div className={cn("grid place-items-center bg-muted text-muted-foreground", className)}>
        <ImageOff className="size-5" aria-hidden />
      </div>
    );
  }
  // eslint-disable-next-line @next/next/no-img-element -- a device Blob or an authenticated API image, nothing to optimise
  return <img src={src} alt={`Photo of ${board.name}`} className={cn("bg-muted object-cover", className)} />;
}
