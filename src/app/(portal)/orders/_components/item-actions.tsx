"use client";

import { useMutation } from "@tanstack/react-query";
import { Send } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button, Input, SelectInput } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { addDays, VENDOR_DAYS } from "@/lib/orders";
import type { OrderDetail, OrderItemDetail, VendorSummary } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useOrderSaved } from "./use-order";

/** A change to one item (vendor, stage, link, take back); the order comes back and is shown. */
export function useItemAction(it: OrderItemDetail, after?: () => void) {
  const saved = useOrderSaved();
  return useMutation({
    mutationFn: (a: { path: string; body?: unknown }) => api.post<OrderDetail>(`/orders/items/${it.id}/${a.path}`, a.body),
    onSuccess: (d) => {
      saved(d);
      after?.();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
}

/** Choose (or change) an item's vendor and due date. Sending makes the item's vendor link. */
export function VendorPicker({
  o,
  it,
  vendors,
  vendorsLoading,
  onReloadVendors,
  onDone,
  compact,
}: {
  o: OrderDetail;
  it: OrderItemDetail;
  vendors: VendorSummary[];
  vendorsLoading?: boolean;
  onReloadVendors?: () => void;
  onDone?: () => void;
  /** In a row of the next-step list: one line on wide screens. */
  compact?: boolean;
}) {
  const [vendorId, setVendorId] = useState(it.vendorId ?? "");
  const [due, setDue] = useState(it.vendorDueDate ?? addDays(o.bookedOn, VENDOR_DAYS));
  const act = useItemAction(it, onDone);
  const choices = vendors.filter((v) => v.isActive !== false || v.id === it.vendorId);
  const unchanged = vendorId === it.vendorId && due === it.vendorDueDate;
  return (
    <div className="space-y-2">
      <div className={cn("grid gap-2", compact ? "sm:grid-cols-[minmax(12rem,1fr)_auto_auto]" : "sm:grid-cols-[1fr_auto_auto]")}>
        <SelectInput
          value={vendorId}
          onValueChange={setVendorId}
          aria-label={`Vendor for item ${it.itemNo}`}
          placeholder={choices.length ? "Choose vendor" : vendorsLoading ? "Loading vendors…" : "No vendors yet"}
          disabled={!choices.length}
          options={choices.map((v) => ({ value: v.id, label: `${v.name}${v.speciality ? ` (${v.speciality})` : ""}` }))}
        />
        <label className="flex items-center gap-2">
          <span className="text-sm text-muted-foreground">Due</span>
          <Input type="date" min={o.bookedOn} value={due} onChange={(e) => setDue(e.target.value)} aria-label="Vendor due date" />
        </label>
        <Button
          icon={<Send className="size-4" aria-hidden />}
          loading={act.isPending}
          disabled={!vendorId || !due || unchanged}
          onClick={() => act.mutate({ path: "vendor", body: { vendorId, dueDate: due } })}
        >
          {it.vendorId ? "Save" : "Send to vendor"}
        </Button>
      </div>
      {!choices.length && !vendorsLoading && (
        <p className="text-sm text-muted-foreground">
          No active vendors to send to. Add one in the Vendors page, then{" "}
          <button type="button" className="font-medium text-foreground underline underline-offset-2" onClick={onReloadVendors}>
            refresh the list
          </button>
          .
        </p>
      )}
    </div>
  );
}
