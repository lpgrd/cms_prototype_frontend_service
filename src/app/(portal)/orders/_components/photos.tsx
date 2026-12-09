"use client";

/* eslint-disable @next/next/no-img-element -- photos come from the API with the session cookie */

import { ImagePlus, Loader2, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Button, ConfirmDialog, Modal } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import type { OrderPhoto } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useCan } from "@/providers/auth";

/** Longest side of a photo as sent: plenty for a design or a receipt, a few hundred KB as JPEG (as the Orders app). */
const MAX_SIDE = 1600;

/** Shrinks a photo to at most 1600 px and re-encodes it as JPEG (also turning HEIC/PNG into JPEG). */
async function downscale(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) return file;
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) return file;
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b ?? file), "image/jpeg", 0.85));
}

/** Posts a photo to an order as the raw request body; `itemId` for an item's photo, `kind: RECEIPT` for a receipt. */
export async function uploadOrderPhoto(orderId: string, file: File, query: { itemId?: string; kind?: "RECEIPT" } = {}) {
  const blob = await downscale(file);
  const qs = new URLSearchParams(Object.entries(query).filter((e): e is [string, string] => !!e[1])).toString();
  const res = await fetch(`/api/orders/${orderId}/photos${qs ? `?${qs}` : ""}`, {
    method: "POST",
    credentials: "same-origin",
    headers: { "content-type": blob.type || "image/jpeg" },
    body: blob,
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({})))?.error ?? {};
    throw new ApiError(res.status, err.code ?? "ERROR", `${file.name}: ${err.message ?? "upload failed"}`);
  }
  return res.json();
}

/** Choose photos from this computer (or the camera roll on a phone). Hands back the files. */
export function PhotoPicker({
  onFiles,
  label = "Add photos",
  variant = "button",
  busy,
}: {
  onFiles: (files: File[]) => void;
  label?: string;
  variant?: "button" | "tile";
  busy?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const take = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (files.length) onFiles(files);
  };
  return (
    <>
      {variant === "tile" ? (
        <button
          type="button"
          onClick={() => input.current?.click()}
          disabled={busy}
          className="flex size-24 flex-col items-center justify-center gap-1 rounded-md border border-dashed border-border text-xs text-muted-foreground hover:border-primary hover:text-primary"
        >
          {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <ImagePlus className="size-4" aria-hidden />}
          {label}
        </button>
      ) : (
        <Button
          variant="secondary"
          size="sm"
          loading={busy}
          icon={<ImagePlus className="size-4" aria-hidden />}
          onClick={() => input.current?.click()}
        >
          {label}
        </Button>
      )}
      <input ref={input} type="file" accept="image/*" multiple className="hidden" onChange={take} />
    </>
  );
}

const KIND_LABEL: Record<OrderPhoto["kind"], string> = {
  REFERENCE: "Design",
  PROGRESS: "At vendor",
  FINAL: "Finished",
  RECEIPT: "Receipt",
};

/** Thumbnails that open full size; managers can delete. With `canAdd`, a tile to add more. */
export function PhotoStrip({
  orderId,
  photos,
  itemId,
  kind,
  onChanged,
  canAdd,
}: {
  orderId: string;
  photos: OrderPhoto[];
  itemId?: string;
  kind?: "RECEIPT";
  onChanged: () => void;
  canAdd: boolean;
}) {
  const can = useCan();
  const [open, setOpen] = useState<OrderPhoto | null>(null);
  const [deleting, setDeleting] = useState<OrderPhoto | null>(null);
  const [busy, setBusy] = useState(false);

  const add = async (files: File[]) => {
    setBusy(true);
    const results = await Promise.allSettled(files.map((f) => uploadOrderPhoto(orderId, f, { itemId, kind })));
    const failed = results.filter((r) => r.status === "rejected") as PromiseRejectedResult[];
    if (failed.length) toast.error(failed[0].reason instanceof Error ? failed[0].reason.message : "A photo did not upload");
    setBusy(false);
    onChanged();
  };
  const remove = async () => {
    if (!deleting) return;
    setBusy(true);
    try {
      await api.delete(`/orders/photos/${deleting.id}`);
      setDeleting(null);
      setOpen(null);
      onChanged();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not delete the photo");
    }
    setBusy(false);
  };

  if (!photos.length && !canAdd) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {photos.map((p) => (
        <button
          key={p.id}
          type="button"
          onClick={() => setOpen(p)}
          className="relative size-24 overflow-hidden rounded-md border border-border bg-muted"
          aria-label={`Open ${KIND_LABEL[p.kind]} photo`}
        >
          <img src={`/api/orders/photos/${p.id}`} alt="" loading="lazy" className="size-full object-cover" />
          <span className="absolute bottom-0.5 left-0.5 rounded bg-background/80 px-1 text-[10px] text-foreground backdrop-blur">
            {KIND_LABEL[p.kind]}
          </span>
        </button>
      ))}
      {canAdd && <PhotoPicker variant="tile" label="Add" busy={busy} onFiles={add} />}
      <Modal
        open={!!open}
        onClose={() => setOpen(null)}
        title={open ? `${KIND_LABEL[open.kind]} photo` : "Photo"}
        wide
        footer={
          open && (
            <>
              <a
                href={`/api/orders/photos/${open.id}`}
                target="_blank"
                rel="noopener"
                className="mr-auto self-center text-sm text-primary hover:underline"
              >
                Open full size
              </a>
              {can("orders.manage") && (
                <Button variant="danger" icon={<Trash2 className="size-4" aria-hidden />} onClick={() => setDeleting(open)}>
                  Delete photo
                </Button>
              )}
            </>
          )
        }
      >
        {open && <img src={`/api/orders/photos/${open.id}`} alt="" className={cn("mx-auto max-h-[70dvh] w-auto rounded-lg")} />}
      </Modal>
      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        title="Delete this photo?"
        description="It is removed from the order (and from the vendor's link). The order's history notes the deletion."
        confirmLabel="Delete photo"
        loading={busy}
        onConfirm={remove}
      />
    </div>
  );
}
