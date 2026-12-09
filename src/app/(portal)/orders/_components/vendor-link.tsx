"use client";

import { Copy, ExternalLink, MessageCircle, RefreshCw } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button, ConfirmDialog, Input } from "@/components/ui";
import { buttonVariants } from "@/components/ui/button";
import { day, itemRef, ORDERS_APP_URL } from "@/lib/orders";
import type { OrderDetail, OrderItemDetail } from "@/lib/types";

/** The vendor's page lives in the Orders app (no sign-in, the item only). */
export const vendorLink = (it: OrderItemDetail) => `${ORDERS_APP_URL}/v/${it.vendorToken}`;

/** The vendor's message: specs and the link only. Never the customer, money or internal notes. */
export function vendorMessage(o: OrderDetail, it: OrderItemDetail) {
  return (
    `Gayatri Jewellers: order ${itemRef(o.magnaOrderNo, o.items.length, it.itemNo)}\n` +
    `${it.itemType ?? ""}${it.approxWeightG ? `, ${it.approxWeightG} g` : ""}${it.size ? `, ${it.size}` : ""}\n` +
    (it.vendorDueDate ? `Deliver by ${day(it.vendorDueDate)}\n` : "") +
    `Photos and full details: ${vendorLink(it)}`
  );
}

/** One message for several items going to the same vendor. */
export function vendorMessageMany(o: OrderDetail, items: OrderItemDetail[]) {
  if (items.length === 1) return vendorMessage(o, items[0]);
  return (
    `Gayatri Jewellers: order #${o.magnaOrderNo}, ${items.length} items\n\n` +
    items
      .map(
        (it) =>
          `Item ${it.itemNo}: ${it.itemType ?? ""}${it.approxWeightG ? `, ${it.approxWeightG} g` : ""}${it.size ? `, ${it.size}` : ""}` +
          `${it.vendorDueDate ? `, by ${day(it.vendorDueDate)}` : ""}\n${vendorLink(it)}`,
      )
      .join("\n\n")
  );
}

export const whatsappUrl = (phone: string | null | undefined, text: string) =>
  `https://wa.me/${phone ? `91${phone}` : ""}?text=${encodeURIComponent(text)}`;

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
  const text = vendorMessage(o, it);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Message with link copied");
    } catch {
      toast.error("Couldn't copy here. Select the link and copy it instead.");
    }
  };
  return (
    <div className="space-y-2 rounded-lg border border-border bg-background p-3">
      <div className="text-sm font-medium text-muted-foreground">Vendor link</div>
      <Input className="font-mono text-xs md:text-xs" readOnly value={link} onFocus={(e) => e.target.select()} aria-label="Vendor link" />
      <div className="flex flex-wrap gap-2">
        <a className={buttonVariants({ size: "sm" })} href={whatsappUrl(it.vendor?.phone, text)} target="_blank" rel="noreferrer">
          <MessageCircle aria-hidden /> WhatsApp
        </a>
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
