"use client";

import { useState } from "react";
import { Modal } from "@/components/ui";
import { photoUrl } from "@/lib/staff";
import { cn } from "@/lib/utils";

/** A tablet photo as a thumbnail; tap to see it large. */
export function StaffPhoto({ id, alt, className }: { id: string; alt: string; className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn("shrink-0 overflow-hidden rounded-md border border-border", className ?? "size-14")}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- private photo behind the API, not optimisable */}
        <img src={photoUrl(id)} alt={alt} loading="lazy" className="size-full object-cover" />
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title={alt}>
        {/* eslint-disable-next-line @next/next/no-img-element -- as above */}
        <img src={photoUrl(id)} alt={alt} className="mx-auto max-h-[70dvh] rounded-lg" />
      </Modal>
    </>
  );
}
