"use client";

import { Button, Field, Input } from "@/components/ui";
import { useState } from "react";
import { VENDOR_DUE_HINT, vendorDueFor } from "@/lib/orders";
import type { OrderDetail } from "@/lib/types";
import { useOrderAction } from "./order-steps";

/**
 * Change request (Dec 2026): change the delivery date and the vendor due date from the order page.
 * The vendor due date follows the delivery date (vendorDueFor) until it is typed over; it goes on every item now at
 * a vendor. The backend checks it is not before booking or after delivery.
 */
export function OrderDatesForm({ o, onDone }: { o: OrderDetail; onDone: () => void }) {
  const act = useOrderAction(o, onDone);
  const atVendor = o.type === "CUSTOM" && o.items.some((i) => i.stage === "SENT_TO_VENDOR" || i.stage === "IN_MAKING");
  const [delivery, setDelivery] = useState(o.promisedDate ?? "");
  // null = follow the delivery date; a value = typed by hand.
  const [dueTyped, setDueTyped] = useState<string | null>(null);
  const due = dueTyped ?? (delivery ? vendorDueFor(o.bookedOn, delivery) : "");
  const dueBad = atVendor && !!due && (due < o.bookedOn || (!!delivery && due > delivery));
  const unchanged =
    delivery === o.promisedDate &&
    (!atVendor || o.items.every((i) => !["SENT_TO_VENDOR", "IN_MAKING"].includes(i.stage) || i.vendorDueDate === due));

  return (
    <div className="space-y-3 rounded-lg border border-border p-3">
      <Field label="Delivery date" hint="When the customer gets the piece">
        <Input type="date" min={o.bookedOn} value={delivery} onChange={(e) => setDelivery(e.target.value)} />
      </Field>
      {atVendor && (
        <Field
          label="Vendor due date"
          hint={
            dueTyped === null
              ? `Set to ${VENDOR_DUE_HINT}. Applies to every item at a vendor.`
              : "Picked by hand. Applies to every item at a vendor."
          }
          error={dueBad ? "Must be between the booking date and the delivery date" : undefined}
        >
          <div className="flex gap-2">
            <Input type="date" min={o.bookedOn} max={delivery || undefined} value={due} onChange={(e) => setDueTyped(e.target.value)} />
            {dueTyped !== null && (
              <Button type="button" variant="ghost" size="sm" onClick={() => setDueTyped(null)}>
                Use default
              </Button>
            )}
          </div>
        </Field>
      )}
      <div className="flex gap-2">
        <Button
          loading={act.isPending}
          disabled={!delivery || delivery < o.bookedOn || dueBad || unchanged}
          onClick={() => act.mutate({ path: "dates", body: { promisedDate: delivery, ...(atVendor ? { vendorDueDate: due } : {}) } })}
        >
          Save dates
        </Button>
        <Button variant="ghost" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
