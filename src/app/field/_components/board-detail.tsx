"use client";

import { Check, Copy, Map as MapIcon, Navigation, Share2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Alert, Button, Empty, Spinner } from "@/components/ui";
import { cn } from "@/lib/utils";
import { updateServerDetails } from "../_lib/db";
import { formatDms, formatLatLng, googleDirectionsUrl, googleMapsUrl, metres, plusCodeOf } from "../_lib/geo";
import { useBoard, useField } from "../_lib/state";
import { AccuracyBadge, BoardPhoto, SyncBadge, tall } from "./shared";

export function BoardDetail({ localId, justSaved }: { localId: string; justSaved: boolean }) {
  const board = useBoard(localId);
  const { online } = useField();

  // Boards from other people arrive with just their pin; fetch the rest when there is signal.
  useEffect(() => {
    if (!board || board.origin !== "server" || !board.serverId || !online) return;
    fetch(`/api/ad-boards/${board.serverId}`, { credentials: "same-origin" })
      .then(async (res) => {
        if (!res.ok) return;
        const d = (await res.json()) as {
          notes: string | null;
          altitude: number | null;
          altitudeAccuracy: number | null;
          recordedBy?: { name: string };
          locationSource?: "GPS" | "PLUS_CODE";
        };
        await updateServerDetails(board.localId, {
          notes: d.notes,
          altitude: d.altitude,
          altitudeAccuracy: d.altitudeAccuracy,
          recordedBy: d.recordedBy?.name ?? null,
          locationSource: d.locationSource ?? "GPS",
        });
      })
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per board opened
  }, [board?.serverId, online]);

  if (board === undefined) return <Spinner />;
  if (board === null) return <Empty title="Board not found" description="It may have been recorded on another device." />;

  const share = async () => {
    const text = [
      `${board.reference ? `${board.reference} ` : ""}${board.name}`,
      formatLatLng(board.latitude, board.longitude),
      `Plus Code ${plusCodeOf(board.latitude, board.longitude)}`,
      board.accuracy !== null ? `Accuracy ${metres(board.accuracy)}` : null,
      googleMapsUrl(board.latitude, board.longitude),
    ]
      .filter(Boolean)
      .join("\n");
    if (navigator.share) await navigator.share({ text }).catch(() => undefined);
    else await navigator.clipboard.writeText(text).catch(() => undefined);
  };

  return (
    <div className="mx-auto w-full max-w-3xl space-y-5 p-4 pb-10 lg:max-w-6xl lg:p-8">
      {justSaved && <Alert tone="success">Saved on this device. It uploads automatically when there is signal.</Alert>}
      {board.syncError && <Alert tone="danger">The server refused this board: {board.syncError}</Alert>}

      <div className="space-y-5 lg:grid lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:items-start lg:gap-8 lg:space-y-0">
        <div className="space-y-5">
          <BoardPhoto board={board} className="aspect-4/3 w-full rounded-xl" />
          <div className="space-y-2">
            <h1 className="text-[1.75rem] leading-tight font-semibold tracking-[-0.02em] break-words">{board.name}</h1>
            <div className="flex flex-wrap gap-1.5">
              <AccuracyBadge accuracy={board.accuracy} />
              <SyncBadge board={board} />
            </div>
          </div>

          <div className="space-y-2">
            <a
              href={googleMapsUrl(board.latitude, board.longitude)}
              target="_blank"
              rel="noopener"
              className={cn(
                "inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-primary font-medium text-primary-foreground",
                tall,
              )}
            >
              <MapIcon className="size-4" aria-hidden />
              Open in Google Maps
            </a>
            <div className="flex gap-2">
              <a
                href={googleDirectionsUrl(board.latitude, board.longitude)}
                target="_blank"
                rel="noopener"
                className={cn(
                  "inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-border bg-background font-medium hover:bg-muted",
                  tall,
                )}
              >
                <Navigation className="size-4" aria-hidden />
                Directions
              </a>
              <Button variant="secondary" className={cn("flex-1", tall)} icon={<Share2 aria-hidden />} onClick={() => void share()}>
                Share
              </Button>
            </div>
          </div>
        </div>
        <div className="space-y-5">
          <section>
            <h2 className="border-b border-border pb-2.5 text-base font-semibold tracking-tight">Location</h2>
            <dl className="divide-y divide-border">
              <Row label="Coordinates" value={formatLatLng(board.latitude, board.longitude)} mono copy />
              <Row label="Plus Code (Google Maps)" value={plusCodeOf(board.latitude, board.longitude)} mono copy />
              <Row label="Degrees, minutes, seconds" value={formatDms(board.latitude, board.longitude)} mono />
              <Row
                label="Location from"
                value={
                  board.locationSource === "PLUS_CODE" ? "A Plus Code typed in (the centre of the code's ~14 m square)" : "The device's GPS"
                }
              />
              <Row label="Accuracy" value={metres(board.accuracy)} />
              <Row
                label="Altitude"
                value={
                  board.altitude !== null
                    ? `${board.altitude.toFixed(1)} m${board.altitudeAccuracy !== null ? ` (${metres(board.altitudeAccuracy)})` : ""}`
                    : "—"
                }
              />
              <Row label="Recorded" value={new Date(board.capturedAt).toLocaleString()} />
              {board.recordedBy && <Row label="Recorded by" value={board.recordedBy} />}
              {board.reference && <Row label="Reference" value={board.reference} />}
              <Row label="Datum" value="WGS 84 (same as GPS and Google Maps)" />
            </dl>
          </section>

          {board.notes && (
            <section>
              <h2 className="border-b border-border pb-2.5 text-base font-semibold tracking-tight">Notes</h2>
              <p className="pt-3 text-[0.95rem] whitespace-pre-wrap">{board.notes}</p>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

function Row({ label, value, mono, copy }: { label: string; value: string; mono?: boolean; copy?: boolean }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex items-center gap-2 py-2.5">
      <div className="min-w-0 flex-1">
        <dt className="text-xs text-muted-foreground">{label}</dt>
        <dd className={cn("text-[0.95rem] break-words", mono && "tabular font-mono")}>{value}</dd>
      </div>
      {copy && (
        <button
          type="button"
          aria-label={`Copy ${label.toLowerCase()}`}
          className="grid size-9 shrink-0 place-items-center rounded-md border border-border hover:bg-muted"
          onClick={() =>
            void navigator.clipboard.writeText(value).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            })
          }
        >
          {copied ? <Check className="size-4 text-primary" aria-hidden /> : <Copy className="size-4" aria-hidden />}
        </button>
      )}
    </div>
  );
}
