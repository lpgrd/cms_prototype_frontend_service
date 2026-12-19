"use client";

import { Camera, ExternalLink, FileText, Loader2, Paperclip, X } from "lucide-react";
import { useRef, useState } from "react";
import { Button, Modal } from "@/components/ui";
import type { BookPhoto } from "@/lib/types";
import { cn } from "@/lib/utils";
import { docUrl, isPdf } from "@/lib/vendor-book";

/** Add receipts: the camera (on a phone or tablet) or a file (photos or PDFs). Hands back the files. */
export function DocPicker({ onFiles, busy }: { onFiles: (files: File[]) => void; busy?: boolean }) {
  const camera = useRef<HTMLInputElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const take = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (files.length) onFiles(files);
  };
  return (
    <span className="inline-flex flex-wrap gap-2">
      <Button
        type="button"
        size="sm"
        variant="secondary"
        icon={busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Paperclip className="size-4" aria-hidden />}
        disabled={busy}
        onClick={() => file.current?.click()}
      >
        Photo or PDF
      </Button>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        icon={<Camera className="size-4" aria-hidden />}
        disabled={busy}
        onClick={() => camera.current?.click()}
      >
        Camera
      </Button>
      <input ref={camera} type="file" accept="image/*" capture="environment" className="hidden" onChange={take} />
      <input ref={file} type="file" accept="image/jpeg,image/png,image/webp,application/pdf" multiple className="hidden" onChange={take} />
    </span>
  );
}

/** Opens a receipt: a photo large here, a PDF in a new tab. */
function useViewer() {
  const [open, setOpen] = useState<BookPhoto | null>(null);
  const show = (d: BookPhoto) => (isPdf(d) ? window.open(docUrl(d.id), "_blank", "noopener") : setOpen(d));
  const viewer = (
    <Modal
      open={!!open}
      onClose={() => setOpen(null)}
      title={open?.fileName ?? "Receipt"}
      wide
      footer={
        open && (
          <a href={docUrl(open.id)} target="_blank" rel="noreferrer">
            <Button variant="secondary" icon={<ExternalLink className="size-4" aria-hidden />}>
              Open full size
            </Button>
          </a>
        )
      }
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {open && <img src={docUrl(open.id)} className="mx-auto max-h-[70dvh] w-auto rounded-lg" alt={open.fileName ?? ""} />}
    </Modal>
  );
  return { show, viewer };
}

function Tile({ d, onOpen, onRemove, size = "md" }: { d: BookPhoto; onOpen: () => void; onRemove?: () => void; size?: "sm" | "md" }) {
  return (
    <div className={cn("relative overflow-hidden rounded-lg border border-border bg-muted", size === "sm" ? "size-20" : "aspect-square")}>
      <button
        type="button"
        onClick={onOpen}
        className="flex size-full items-center justify-center"
        aria-label={`Open ${d.fileName ?? "receipt"}`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {isPdf(d) ? (
          <FileText className="size-8 text-muted-foreground" aria-hidden />
        ) : (
          <img src={docUrl(d.id)} alt="" className="size-full object-cover" />
        )}
      </button>
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          className="absolute top-1 right-1 rounded-full bg-foreground/70 p-0.5 text-background"
          aria-label="Remove this photo"
        >
          <X className="size-3.5" aria-hidden />
        </button>
      )}
    </div>
  );
}

/** An entry's receipts as thumbnails. */
export function ReceiptGrid({ photos }: { photos: BookPhoto[] }) {
  const { show, viewer } = useViewer();
  if (!photos.length) return null;
  return (
    <div className="grid grid-cols-4 gap-2 sm:grid-cols-6 lg:grid-cols-8">
      {photos.map((d) => (
        <Tile key={d.id} d={d} onOpen={() => show(d)} />
      ))}
      {viewer}
    </div>
  );
}

/** The form's receipts: thumbnails that can be removed, uploads in progress, and the pickers. */
export function ReceiptField({
  photos,
  uploading,
  onRemove,
  onFiles,
}: {
  photos: BookPhoto[];
  uploading: number;
  onRemove: (id: string) => void;
  onFiles: (files: File[]) => void;
}) {
  const { show, viewer } = useViewer();
  return (
    <div className="space-y-2">
      {(photos.length > 0 || uploading > 0) && (
        <div className="flex flex-wrap gap-2">
          {photos.map((d) => (
            <Tile key={d.id} d={d} size="sm" onOpen={() => show(d)} onRemove={() => onRemove(d.id)} />
          ))}
          {Array.from({ length: uploading }, (_, i) => (
            <div key={i} className="flex size-20 items-center justify-center rounded-lg border border-dashed border-border">
              <Loader2 className="size-5 animate-spin text-muted-foreground" aria-label="Uploading" />
            </div>
          ))}
        </div>
      )}
      <DocPicker onFiles={onFiles} busy={uploading > 0} />
      {viewer}
    </div>
  );
}
