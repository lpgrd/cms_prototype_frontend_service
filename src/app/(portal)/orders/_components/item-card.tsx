"use client";

import { Ban, Link2, MoreHorizontal, Pencil, Store, Undo2 } from "lucide-react";
import { useState } from "react";
import { Badge, Button, ConfirmDialog } from "@/components/ui";
import { Button as ShadcnButton } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { phone } from "@/lib/format";
import { day, isItemOverdue, ITEM_STAGE_LABEL, prevItemStage, storeToday } from "@/lib/orders";
import type { ItemStage, OrderDetail, OrderItemDetail, OrderPhoto, VendorSummary } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useCan } from "@/providers/auth";
import { useItemAction, VendorPicker } from "./item-actions";
import { dueIn } from "./order-steps";
import { PhotoStrip } from "./photos";
import { VendorLinkPanel } from "./vendor-link";

const ITEM_TONE: Record<ItemStage, "warning" | "info" | "success" | "danger"> = {
  BOOKED: "warning",
  SENT_TO_VENDOR: "info",
  IN_MAKING: "info",
  RECEIVED_QC: "success",
  CANCELLED: "danger",
};

function Spec({ label, value }: { label: string; value: React.ReactNode }) {
  if (!value) return null;
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm whitespace-pre-wrap">{value}</dd>
    </div>
  );
}

type Ask = "take-back" | "cancel" | null;

/**
 * One item: what it is, its photos, and (custom orders) who is making it, with its vendor link. Moving it along
 * happens in the order's next-step panel; the menu here has the rarer changes: another vendor, a step back, take back,
 * cancel (managers). The backend checks every one.
 */
export function ItemCard({
  o,
  it,
  photos,
  vendors,
  onReloadVendors,
  vendorsLoading,
  editable,
  onPhotosChanged,
}: {
  o: OrderDetail;
  it: OrderItemDetail;
  photos: OrderPhoto[];
  vendors: VendorSummary[];
  /** Fetches the vendor list again (one may have just been added). */
  onReloadVendors?: () => void;
  vendorsLoading?: boolean;
  /** The order is with vendors and open (custom, not archived). */
  editable: boolean;
  onPhotosChanged: () => void;
}) {
  const can = useCan();
  const edit = can("orders.edit");
  const manager = can("orders.manage");
  const isCustom = o.type === "CUSTOM";
  const [ask, setAsk] = useState<Ask>(null);
  const [changing, setChanging] = useState(false);
  const [showLink, setShowLink] = useState(false);
  const cancelled = it.stage === "CANCELLED";
  const prev = prevItemStage(it.stage);
  const overdue = isItemOverdue(it, storeToday());
  const act = useItemAction(it, () => setAsk(null));
  const stage = (s: ItemStage) => act.mutate({ path: "stage", body: { stage: s } });
  const canChange = isCustom && editable && edit;
  const menu = canChange && (it.vendorId || prev || manager);

  return (
    <li className={cn("space-y-4 py-6 first:pt-0", cancelled && "opacity-60")}>
      <div className="flex items-start gap-2">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          <h3 className="font-medium">
            {it.itemNo}. {it.itemType ?? "Item"}
            {it.quantity > 1 && <span className="text-muted-foreground"> × {it.quantity}</span>}
          </h3>
          {(isCustom || cancelled) && <Badge tone={ITEM_TONE[it.stage]}>{ITEM_STAGE_LABEL[it.stage]}</Badge>}
        </div>
        {menu && !cancelled && (
          <DropdownMenu>
            <DropdownMenuTrigger render={<ShadcnButton variant="ghost" size="icon-sm" aria-label={`More for item ${it.itemNo}`} />}>
              <MoreHorizontal />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              {it.vendorId && (
                <DropdownMenuItem onClick={() => setChanging(true)}>
                  <Pencil /> Change vendor or due date
                </DropdownMenuItem>
              )}
              {prev && (
                <DropdownMenuItem onClick={() => (prev === "BOOKED" ? setAsk("take-back") : stage(prev))}>
                  <Undo2 /> {prev === "BOOKED" ? "Take back from vendor" : `Back to ${ITEM_STAGE_LABEL[prev].toLowerCase()}`}
                </DropdownMenuItem>
              )}
              {manager && (
                <>
                  {(it.vendorId || prev) && <DropdownMenuSeparator />}
                  <DropdownMenuItem variant="destructive" onClick={() => setAsk("cancel")}>
                    <Ban /> Cancel item
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        {manager && canChange && cancelled && (
          <Button size="sm" variant="secondary" loading={act.isPending} onClick={() => stage("BOOKED")}>
            Restore item
          </Button>
        )}
      </div>

      <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3">
        <Spec label="Tag no." value={it.tagNo && <span className="font-medium">{it.tagNo}</span>} />
        <Spec label={isCustom ? "Design / style" : "Description"} value={it.description} />
        <Spec label="Category" value={it.category} />
        <Spec label={isCustom ? "Approx. weight" : "Weight at reservation"} value={it.approxWeightG ? `${it.approxWeightG} g` : null} />
        <Spec label="Size / length" value={it.size} />
        <Spec label="Stones" value={it.stones} />
      </dl>
      {(it.changesFromImage || it.vendorNotes) && (
        <dl className="space-y-3">
          <Spec label="Changes from the photo" value={it.changesFromImage} />
          <Spec label="Notes for the vendor (on the link)" value={it.vendorNotes} />
        </dl>
      )}

      <PhotoStrip orderId={o.id} itemId={it.id} photos={photos} onChanged={onPhotosChanged} canAdd={edit && !o.archivedAt} />

      {isCustom && !cancelled && it.vendor && (
        <div className="rounded-lg border border-border">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5 text-sm">
            <Store className="size-4 text-muted-foreground" aria-hidden />
            <span className="font-medium">{it.vendor.name}</span>
            {it.vendorDueDate && (
              <span className={cn("text-muted-foreground", overdue && "font-semibold text-destructive")}>
                {it.stage === "RECEIVED_QC"
                  ? `received ${day(it.receivedOn)}`
                  : `due ${day(it.vendorDueDate)} · ${dueIn(it.vendorDueDate)}`}
              </span>
            )}
            {it.vendor.phone && (
              <a className="text-muted-foreground hover:text-foreground hover:underline" href={`tel:${it.vendor.phone}`}>
                {phone(it.vendor.phone)}
              </a>
            )}
            {canChange && it.vendorId && (
              <Button
                size="sm"
                variant="ghost"
                className="ml-auto"
                icon={<Link2 className="size-4" aria-hidden />}
                aria-expanded={showLink}
                onClick={() => setShowLink((v) => !v)}
              >
                {showLink ? "Hide link" : "Vendor link"}
              </Button>
            )}
          </div>
          {(showLink || changing) && (
            <div className="space-y-3 border-t border-border p-3">
              {changing && (
                <div className="space-y-2">
                  <VendorPicker
                    o={o}
                    it={it}
                    vendors={vendors}
                    vendorsLoading={vendorsLoading}
                    onReloadVendors={onReloadVendors}
                    onDone={() => setChanging(false)}
                  />
                  <Button size="sm" variant="ghost" onClick={() => setChanging(false)}>
                    Keep as it is
                  </Button>
                </div>
              )}
              {showLink && (
                <VendorLinkPanel
                  o={o}
                  it={it}
                  renewing={act.isPending && act.variables?.path === "renew-link"}
                  onRenew={() => act.mutate({ path: "renew-link" })}
                />
              )}
            </div>
          )}
        </div>
      )}

      <ConfirmDialog
        open={ask === "take-back"}
        onClose={() => setAsk(null)}
        title="Take this item back?"
        description="The item goes back to “no vendor yet” and its vendor link stops working."
        confirmLabel="Take back"
        loading={act.isPending}
        onConfirm={() => act.mutate({ path: "take-back" })}
      />
      <ConfirmDialog
        open={ask === "cancel"}
        onClose={() => setAsk(null)}
        title={`Cancel item ${it.itemNo}?`}
        description="The rest of the order carries on. The vendor's link shows the item as cancelled. A manager can restore it."
        confirmLabel="Cancel item"
        loading={act.isPending}
        onConfirm={() => stage("CANCELLED")}
      />
    </li>
  );
}
