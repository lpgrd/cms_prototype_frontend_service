"use client";

import { AlertTriangle, Check, Copy, Trash2 } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Alert, Badge, Button, ConfirmDialog, ErrorState, Field, Input, Modal, Spinner, StatusBadge, Textarea } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { metres, storeDateTime } from "@/lib/format";
import type { AdBoard } from "@/lib/types";
import { BoardThumb, GoogleMapsLink } from "./list-view";

const coord = (v: number) => v.toFixed(7);

function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      aria-label={label}
      className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        } catch {
          toast.error("Could not copy. Select the text and copy it instead.");
        }
      }}
    >
      {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
    </button>
  );
}

/** Everything about one board: photo, GPS fix, and (with manage) editing and marking removed. */
export function BoardDetails({ id, manage, onClose }: { id: string; manage: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const {
    data: board,
    isLoading,
    error,
  } = useQuery({
    queryKey: ["ad-boards", "detail", id],
    queryFn: () => api.get<AdBoard>(`/ad-boards/${id}`),
  });
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState("");
  const [notes, setNotes] = useState("");

  const save = useMutation({
    mutationFn: (patch: Partial<Pick<AdBoard, "name" | "notes" | "status">>) => api.patch<AdBoard>(`/ad-boards/${id}`, patch),
    onSuccess: (updated, patch) => {
      qc.setQueryData(["ad-boards", "detail", id], updated);
      qc.invalidateQueries({ queryKey: ["ad-boards"] });
      setEditing(false);
      toast.success(patch.status ? (patch.status === "REMOVED" ? "Marked removed" : "Marked active again") : "Board updated");
    },
  });

  // Deleting is for boards recorded by mistake; a board taken down in the real world is marked removed instead.
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [reason, setReason] = useState("");
  const remove = useMutation({
    mutationFn: () => api.delete(`/ad-boards/${id}`, { reason: reason.trim() }),
    onSuccess: () => {
      qc.removeQueries({ queryKey: ["ad-boards", "detail", id] });
      qc.invalidateQueries({ queryKey: ["ad-boards"] });
      toast.success("Board deleted");
      onClose();
    },
  });

  const startEdit = (b: AdBoard) => {
    setName(b.name);
    setNotes(b.notes ?? "");
    setEditing(true);
  };

  const title = board ? `${board.name} · ${board.reference}` : "Ad board";

  return (
    <>
      <Modal
        open
        wide
        onClose={onClose}
        title={title}
        footer={
          board &&
          (editing ? (
            <>
              <Button variant="secondary" onClick={() => setEditing(false)}>
                Cancel
              </Button>
              <Button
                loading={save.isPending}
                disabled={!name.trim()}
                onClick={() => save.mutate({ name: name.trim(), notes: notes.trim() || null })}
              >
                Save
              </Button>
            </>
          ) : (
            <div className="flex w-full flex-wrap items-center justify-between gap-2">
              <GoogleMapsLink url={board.googleMapsUrl} />
              {manage && (
                <div className="flex flex-wrap gap-2">
                  <Button variant="secondary" onClick={() => startEdit(board)}>
                    Edit
                  </Button>
                  {board.status === "ACTIVE" ? (
                    <Button variant="danger" loading={save.isPending} onClick={() => save.mutate({ status: "REMOVED" })}>
                      Mark removed
                    </Button>
                  ) : (
                    <Button variant="secondary" loading={save.isPending} onClick={() => save.mutate({ status: "ACTIVE" })}>
                      Mark active
                    </Button>
                  )}
                  <Button variant="danger" icon={<Trash2 aria-hidden />} onClick={() => setConfirmDelete(true)}>
                    Delete
                  </Button>
                </div>
              )}
            </div>
          ))
        }
      >
        {isLoading ? (
          <Spinner />
        ) : error ? (
          <ErrorState error={error} />
        ) : board ? (
          <div className="space-y-4">
            {save.isError && <Alert tone="danger">{errorMessage(save.error)}</Alert>}
            {board.isMocked && (
              <Alert tone="warning">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <AlertTriangle className="size-4" aria-hidden />
                  The phone reported this location as coming from a mock-location app.
                </span>{" "}
                Check the spot before relying on it.
              </Alert>
            )}
            {board.hasPhoto ? (
              <a href={`/api/ad-boards/${board.id}/photo`} target="_blank" rel="noopener" className="block">
                <BoardThumb board={board} className="max-h-96 w-full bg-muted object-contain" />
              </a>
            ) : (
              <p className="rounded-md bg-muted px-3 py-2 text-sm text-muted-foreground">
                No photo yet. The field app sends it after the record, once it has a signal.
              </p>
            )}

            {editing ? (
              <div className="space-y-4">
                <Field label="Name" required>
                  <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} />
                </Field>
                <Field label="Notes">
                  <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} rows={3} />
                </Field>
              </div>
            ) : (
              <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-3 text-sm">
                <dt className="text-muted-foreground">Status</dt>
                <dd className="flex flex-wrap items-center gap-2">
                  <StatusBadge status={board.status} />
                  {board.isMocked && <Badge tone="danger">Mock location</Badge>}
                </dd>
                <dt className="text-muted-foreground">Latitude</dt>
                <dd className="tabular flex items-center gap-1">
                  {coord(board.latitude)}
                  <CopyButton text={coord(board.latitude)} label="Copy latitude" />
                </dd>
                <dt className="text-muted-foreground">Longitude</dt>
                <dd className="tabular flex items-center gap-1">
                  {coord(board.longitude)}
                  <CopyButton text={coord(board.longitude)} label="Copy longitude" />
                </dd>
                <dt className="text-muted-foreground">Coordinates</dt>
                <dd className="tabular flex items-center gap-1">
                  {coord(board.latitude)}, {coord(board.longitude)}
                  <CopyButton text={`${coord(board.latitude)}, ${coord(board.longitude)}`} label="Copy coordinates" />
                </dd>
                {board.plusCode && (
                  <>
                    <dt className="text-muted-foreground">Plus Code</dt>
                    <dd className="tabular flex items-center gap-1 font-mono">
                      {board.plusCode}
                      <CopyButton text={board.plusCode} label="Copy Plus Code" />
                    </dd>
                  </>
                )}
                <dt className="text-muted-foreground">Location from</dt>
                <dd>
                  {board.locationSource === "PLUS_CODE"
                    ? "A Plus Code typed in on site (the centre of its ~14 m square)"
                    : "The phone's GPS"}
                </dd>
                <dt className="text-muted-foreground">Accuracy</dt>
                <dd className="tabular">{metres(board.accuracy)}</dd>
                <dt className="text-muted-foreground">Altitude</dt>
                <dd className="tabular">
                  {board.altitude === null
                    ? "—"
                    : `${Math.round(board.altitude)} m${board.altitudeAccuracy !== null ? ` ±${Math.round(board.altitudeAccuracy)} m` : ""}`}
                </dd>
                <dt className="text-muted-foreground">Recorded</dt>
                <dd>
                  {storeDateTime(board.capturedAt)}
                  {board.recordedBy && <span className="text-muted-foreground"> by {board.recordedBy.name}</span>}
                </dd>
                <dt className="text-muted-foreground">Device</dt>
                <dd>{board.device ?? "—"}</dd>
                <dt className="text-muted-foreground">Synced</dt>
                <dd>{storeDateTime(board.createdAt)}</dd>
                {board.notes && (
                  <>
                    <dt className="text-muted-foreground">Notes</dt>
                    <dd className="whitespace-pre-line">{board.notes}</dd>
                  </>
                )}
              </dl>
            )}
          </div>
        ) : null}
      </Modal>
      {board && (
        <ConfirmDialog
          open={confirmDelete}
          onClose={() => {
            setConfirmDelete(false);
            remove.reset();
          }}
          title={`Delete ${board.reference}?`}
          description={
            <>
              Use this for a board recorded by mistake. It disappears from the portal, the map and every phone; the record is kept for the
              audit log with your name and reason. If the board was only taken down, use <strong>Mark removed</strong> instead.
            </>
          }
          confirmLabel="Delete board"
          icon={<Trash2 aria-hidden />}
          loading={remove.isPending}
          disabled={reason.trim().length < 3}
          onConfirm={() => remove.mutate()}
        >
          <Field label="Reason" required error={remove.isError ? errorMessage(remove.error) : undefined}>
            <Textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={500}
              rows={2}
              placeholder="e.g. Recorded twice by mistake"
            />
          </Field>
        </ConfirmDialog>
      )}
    </>
  );
}
