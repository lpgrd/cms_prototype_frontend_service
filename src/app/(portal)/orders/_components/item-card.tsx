"use client";

import { useMutation } from "@tanstack/react-query";
import { ArrowRight, Undo2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Badge, Button, ConfirmDialog, Input, SelectInput } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { phone } from "@/lib/format";
import { addDays, day, isItemOverdue, ITEM_STAGE_LABEL, nextItemStage, prevItemStage, storeToday, VENDOR_DAYS } from "@/lib/orders";
import type { ItemStage, OrderDetail, OrderItemDetail, OrderPhoto, VendorSummary } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useCan } from "@/providers/auth";
import { PhotoStrip } from "./photos";
import { useOrderSaved } from "./use-order";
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
 * One item: specs and photos, and for custom orders its vendor, stage and vendor link. Moves need orders.edit;
 * cancelling and restoring an item need orders.manage (the backend checks both).
 */
export function ItemCard({
  o,
  it,
  photos,
  vendors,
  editable,
  onPhotosChanged,
}: {
  o: OrderDetail;
  it: OrderItemDetail;
  photos: OrderPhoto[];
  vendors: VendorSummary[];
  /** The order is with vendors and open (custom, not archived). */
  editable: boolean;
  onPhotosChanged: () => void;
}) {
  const can = useCan();
  const edit = can("orders.edit");
  const manager = can("orders.manage");
  const saved = useOrderSaved();
  const isCustom = o.type === "CUSTOM";
  const [vendorId, setVendorId] = useState(it.vendorId ?? "");
  const [due, setDue] = useState(it.vendorDueDate ?? addDays(o.bookedOn, VENDOR_DAYS));
  const [ask, setAsk] = useState<Ask>(null);
  const cancelled = it.stage === "CANCELLED";
  const next = nextItemStage(it.stage);
  const prev = prevItemStage(it.stage);
  const overdue = isItemOverdue(it, storeToday());

  const act = useMutation({
    mutationFn: (a: { path: string; body?: unknown }) => api.post<OrderDetail>(`/orders/items/${it.id}/${a.path}`, a.body),
    onSuccess: (d) => {
      saved(d);
      setAsk(null);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const stage = (s: ItemStage) => act.mutate({ path: "stage", body: { stage: s } });
  const choices = vendors.filter((v) => v.isActive !== false || v.id === it.vendorId);

  return (
    <li className={cn("space-y-4 py-5 first:pt-0", cancelled && "opacity-60")}>
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-medium">
          {it.itemNo}. {it.itemType ?? "Item"}
          {it.quantity > 1 && <span className="text-muted-foreground"> × {it.quantity}</span>}
        </h3>
        {(isCustom || cancelled) && <Badge tone={ITEM_TONE[it.stage]}>{ITEM_STAGE_LABEL[it.stage]}</Badge>}
        {isCustom && it.vendor && !cancelled && (
          <span className="text-sm text-muted-foreground">
            at <span className="font-medium text-foreground">{it.vendor.name}</span>
          </span>
        )}
      </div>

      <dl className="grid grid-cols-2 gap-x-6 gap-y-2 sm:grid-cols-3">
        <Spec label="Tag no." value={it.tagNo && <span className="font-medium">{it.tagNo}</span>} />
        <Spec label={isCustom ? "Design / style" : "Description"} value={it.description} />
        <Spec label="Category" value={it.category} />
        <Spec label={isCustom ? "Approx. weight" : "Weight at reservation"} value={it.approxWeightG ? `${it.approxWeightG} g` : null} />
        <Spec label="Size / length" value={it.size} />
        <Spec label="Stones" value={it.stones} />
        <Spec label="Received" value={it.receivedOn ? day(it.receivedOn) : null} />
      </dl>
      <dl className="space-y-2">
        <Spec label="Changes from the photo" value={it.changesFromImage} />
        <Spec label="Notes for the vendor (on the link)" value={it.vendorNotes} />
      </dl>

      <PhotoStrip orderId={o.id} itemId={it.id} photos={photos} onChanged={onPhotosChanged} canAdd={edit && !o.archivedAt} />

      {isCustom && !cancelled && !editable && it.vendor && (
        <p className="text-sm text-muted-foreground">
          {it.vendor.name}
          {it.vendorDueDate ? `, due ${day(it.vendorDueDate)}` : ""}
        </p>
      )}

      {isCustom && editable && edit && !cancelled && (
        <div className="space-y-3 rounded-lg bg-muted/60 p-3">
          <div className="grid gap-2 sm:grid-cols-[1fr_auto_auto]">
            <SelectInput
              value={vendorId}
              onValueChange={setVendorId}
              aria-label={`Vendor for item ${it.itemNo}`}
              placeholder="Choose vendor"
              options={choices.map((v) => ({ value: v.id, label: `${v.name}${v.speciality ? ` (${v.speciality})` : ""}` }))}
            />
            <label className="flex items-center gap-2">
              <span className="text-sm text-muted-foreground">Due</span>
              <Input type="date" min={o.bookedOn} value={due} onChange={(e) => setDue(e.target.value)} aria-label="Vendor due date" />
            </label>
            <Button
              loading={act.isPending && act.variables?.path === "vendor"}
              disabled={!vendorId || !due || (vendorId === it.vendorId && due === it.vendorDueDate)}
              onClick={() => act.mutate({ path: "vendor", body: { vendorId, dueDate: due } })}
            >
              {it.vendorId ? "Update" : "Send to vendor"}
            </Button>
          </div>
          {it.vendorId && (
            <p className={cn("text-sm", overdue ? "font-semibold text-destructive" : "text-muted-foreground")}>
              Due from the vendor {day(it.vendorDueDate)}
              {overdue ? " — overdue" : ""}
              {it.vendor?.phone && ` · ${phone(it.vendor.phone)}`}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            {next && next !== "SENT_TO_VENDOR" && it.stage !== "BOOKED" && (
              <Button
                icon={<ArrowRight className="size-4" aria-hidden />}
                loading={act.isPending && act.variables?.path === "stage"}
                onClick={() => stage(next)}
              >
                {ITEM_STAGE_LABEL[next]}
              </Button>
            )}
            {prev && (
              <Button
                variant="secondary"
                icon={<Undo2 className="size-4" aria-hidden />}
                disabled={act.isPending}
                onClick={() => (prev === "BOOKED" ? setAsk("take-back") : stage(prev))}
              >
                {prev === "BOOKED" ? "Take back from vendor" : `Back to ${ITEM_STAGE_LABEL[prev].toLowerCase()}`}
              </Button>
            )}
            {manager && (
              <Button variant="ghost" className="ml-auto text-muted-foreground" disabled={act.isPending} onClick={() => setAsk("cancel")}>
                Cancel item
              </Button>
            )}
          </div>
          {it.vendorId && (
            <VendorLinkPanel
              o={o}
              it={it}
              renewing={act.isPending && act.variables?.path === "renew-link"}
              onRenew={() => act.mutate({ path: "renew-link" })}
            />
          )}
        </div>
      )}
      {manager && isCustom && editable && cancelled && (
        <Button variant="secondary" loading={act.isPending} onClick={() => stage("BOOKED")}>
          Restore item
        </Button>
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
