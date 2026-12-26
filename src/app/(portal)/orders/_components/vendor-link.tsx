"use client";

import { useQuery } from "@tanstack/react-query";
import { Copy, ExternalLink, MessageCircle, RefreshCw, Users } from "lucide-react";
import { useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { Button, ConfirmDialog, Input } from "@/components/ui";
import { buttonVariants } from "@/components/ui/button";
import { day, ORDERS_APP_URL } from "@/lib/orders";
import type { OrderDetail, OrderItemDetail } from "@/lib/types";

/** The vendor's page lives in the Orders app (no sign-in, the item only), at its short link. */
export const vendorLink = (it: OrderItemDetail) => `${ORDERS_APP_URL}/v/${it.vendorCode ?? it.vendorToken}`;

/** One item for the vendor: what to make (no order number, customer, money or internal notes). */
function itemLines(it: OrderItemDetail, heading: string) {
  const line = (label: string, value: string | number | null | undefined) => (value ? `${label}: ${value}` : null);
  return [
    `*${[heading, it.category].filter(Boolean).join(" · ")}*`,
    line("Weight", it.approxWeightG ? `${Number(it.approxWeightG)} g` : null),
    line("Size", it.size),
    it.quantity > 1 ? `Quantity: ${it.quantity}` : null,
    line("Design", it.description),
    line("Stones", it.stones),
    line("Changes from the photo", it.changesFromImage),
    line("Notes", it.vendorNotes),
    it.vendorDueDate ? `Deliver by: ${day(it.vendorDueDate)}` : null,
  ].filter(Boolean) as string[];
}

/**
 * The WhatsApp message for one or more items going to the same vendor (the Orders app sends the same): each item's
 * details, and its link at the bottom (optional: the photos travel with the message). *…* is bold on WhatsApp.
 */
export function vendorMessage(items: OrderItemDetail[]) {
  if (items.length === 1) {
    const it = items[0];
    return [...itemLines(it, it.itemType ?? "Item"), "", `View online: ${vendorLink(it)}`].join("\n");
  }
  return items
    .map((it, i) => [...itemLines(it, `${i + 1}. ${it.itemType ?? "Item"}`), `View online: ${vendorLink(it)}`].join("\n"))
    .join("\n\n");
}

export const whatsappUrl = (phone: string | null | undefined, text: string) =>
  `https://wa.me/${phone ? `91${phone}` : ""}?text=${encodeURIComponent(text)}`;

/** Whether this browser can hand photos to another app (WhatsApp) through the share sheet: phones, some desktops. */
let fileShare: boolean | null = null;
function canShareFiles() {
  if (fileShare === null) {
    try {
      fileShare =
        typeof navigator.canShare === "function" && navigator.canShare({ files: [new File([""], "x.jpg", { type: "image/jpeg" })] });
    } catch {
      fileShare = false;
    }
  }
  return fileShare;
}
const noSubscribe = () => () => {};
const useCanShareFiles = () => useSyncExternalStore(noSubscribe, canShareFiles, () => false);

/**
 * Sending items to their vendor on WhatsApp. With design photos and a browser that can share files: the share sheet,
 * with the photos attached and the message as their caption (the vendor's chat is picked in WhatsApp; a web page can't
 * attach photos to a chat it opens). Otherwise: the vendor's chat with the message. The photos are fetched ahead,
 * because browsers only allow the share sheet straight after the click.
 *
 * `toGroup` is for vendors reached in a WhatsApp group: WhatsApp's "Send to…" list with the message, where any chat or
 * group can be picked (no link can open one particular group with a message).
 */
export function useVendorSend(o: OrderDetail, items: OrderItemDetail[]) {
  const ids = new Set(items.map((i) => i.id));
  const photos = o.photos.filter((p) => p.kind === "REFERENCE" && p.itemId && ids.has(p.itemId));
  const text = vendorMessage(items);
  const phone = items[0]?.vendor?.phone;
  const withPhotos = useCanShareFiles() && photos.length > 0;
  const files = useQuery({
    queryKey: ["vendor-send-photos", photos.map((p) => p.id)],
    enabled: withPhotos,
    staleTime: Infinity,
    gcTime: 5 * 60_000,
    queryFn: () =>
      Promise.all(
        photos.map(async (p, i) => {
          const res = await fetch(`/api/orders/photos/${p.id}`, { credentials: "same-origin" });
          if (!res.ok) throw new Error("Could not load the design photos");
          const blob = await res.blob();
          const type = blob.type || "image/jpeg";
          return new File([blob], `design-${i + 1}.${type.split("/")[1] ?? "jpg"}`, { type });
        }),
      ),
  });

  const textOnly = () => window.open(whatsappUrl(phone, text), "_blank", "noopener");

  const share = async () => {
    // Copied as well: if WhatsApp drops the caption, it can be pasted.
    navigator.clipboard?.writeText(text).catch(() => {});
    try {
      await navigator.share({ files: files.data, text });
      toast("The message is copied too", { description: "Paste it in the chat if WhatsApp sent only the photos." });
    } catch (e) {
      if ((e as Error).name !== "AbortError") toast.error((e as Error).message);
    }
  };
  const ready = withPhotos && !!files.data;
  const send = () => (ready ? share() : textOnly());
  const toGroup = () => {
    if (ready) return share();
    window.open(whatsappUrl(null, text), "_blank", "noopener");
  };

  return { text, send, toGroup, photoCount: withPhotos ? photos.length : 0, preparing: withPhotos && files.isLoading };
}

const photosLabel = (n: number) => (n ? ` + ${n} photo${n > 1 ? "s" : ""}` : "");

/** Opens WhatsApp's chat list to pick a group (with the photos, through the share sheet, when there are any). */
export function ToGroupButton({ v }: { v: ReturnType<typeof useVendorSend> }) {
  return (
    <Button
      size="sm"
      variant="secondary"
      icon={<Users className="size-4" aria-hidden />}
      loading={v.preparing}
      onClick={v.toGroup}
      title="Pick a WhatsApp group (or any chat) to send to"
    >
      To a group
    </Button>
  );
}

/** "Send together": several items to one vendor in one message. */
export function SendToVendor({ o, items, label }: { o: OrderDetail; items: OrderItemDetail[]; label: string }) {
  const v = useVendorSend(o, items);
  return (
    <>
      <Button size="sm" variant="secondary" icon={<MessageCircle className="size-4" aria-hidden />} loading={v.preparing} onClick={v.send}>
        {label}
        {photosLabel(v.photoCount)}
      </Button>
      <ToGroupButton v={v} />
    </>
  );
}

/** Send, copy or replace one item's vendor link. */
export function VendorLinkPanel({
  o,
  it,
  onRenew,
  renewing,
}: {
  o: OrderDetail;
  it: OrderItemDetail;
  onRenew: () => void;
  renewing: boolean;
}) {
  const [confirm, setConfirm] = useState(false);
  const link = vendorLink(it);
  const v = useVendorSend(o, [it]);
  const text = v.text;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Message copied");
    } catch {
      toast.error("Couldn't copy here. Select the link and copy it instead.");
    }
  };
  return (
    <div className="space-y-2 rounded-lg border border-border bg-background p-3">
      <div className="text-sm font-medium text-muted-foreground">Vendor link</div>
      <Input className="font-mono text-xs md:text-xs" readOnly value={link} onFocus={(e) => e.target.select()} aria-label="Vendor link" />
      <div className="flex flex-wrap gap-2">
        <Button size="sm" icon={<MessageCircle className="size-4" aria-hidden />} loading={v.preparing} onClick={v.send}>
          WhatsApp{photosLabel(v.photoCount)}
        </Button>
        <ToGroupButton v={v} />
        {v.photoCount > 0 && (
          <a
            className={buttonVariants({ variant: "outline", size: "sm" })}
            href={whatsappUrl(it.vendor?.phone, text)}
            target="_blank"
            rel="noreferrer"
            title="Opens the vendor's chat with the message, without photos"
          >
            <MessageCircle aria-hidden /> Text only
          </a>
        )}
        <Button size="sm" variant="secondary" icon={<Copy className="size-4" aria-hidden />} onClick={copy}>
          Copy message
        </Button>
        <a className={buttonVariants({ variant: "outline", size: "sm" })} href={link} target="_blank" rel="noreferrer">
          <ExternalLink aria-hidden /> Open
        </a>
        <Button
          size="sm"
          variant="secondary"
          icon={<RefreshCw className="size-4" aria-hidden />}
          loading={renewing}
          onClick={() => setConfirm(true)}
        >
          New link
        </Button>
      </div>
      <ConfirmDialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title="Make a new link?"
        description="The old link stops working for anyone who has it. Send the new one to the vendor."
        confirmLabel="Make a new link"
        onConfirm={() => {
          setConfirm(false);
          onRenew();
        }}
      />
    </div>
  );
}
