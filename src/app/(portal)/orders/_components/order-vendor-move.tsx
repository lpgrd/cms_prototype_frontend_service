"use client";

/**
 * Change request (Dec 2026): the order's Vendor menu: reassign, back to sent, or recall the whole order. Same as
 * the Orders app (store_apps apps/orders/src/components/order-vendor-move.tsx). Acts on every piece of the order that is with a vendor
 * (sent or in making); their vendor links stop working and the order's history keeps the move.
 */
import { useMutation } from "@tanstack/react-query";
import { ArrowRightLeft, ChevronDown, Store, StepBack, Undo2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog, Field, Input, SelectInput, Textarea } from "@/components/ui";
import { Button as ShadcnButton } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { api, errorMessage } from "@/lib/api";
import type { OrderDetail, VendorSummary } from "@/lib/types";
import { useOrderSaved } from "./use-order";

type Ask = "reassign" | "recall" | null;

export function OrderVendorMove({ o, vendors }: { o: OrderDetail; vendors: VendorSummary[] }) {
  const saved = useOrderSaved();
  const [ask, setAsk] = useState<Ask>(null);
  const [to, setTo] = useState("");
  const [due, setDue] = useState("");
  const [reason, setReason] = useState("");

  const pieces = o.items.filter((i) => i.vendorId && (i.stage === "SENT_TO_VENDOR" || i.stage === "IN_MAKING"));
  const current = [...new Set(pieces.map((i) => i.vendorId))];
  const names = current.map((id) => vendors.find((v) => v.id === id)?.name ?? "their vendor").join(", ");
  const choices = vendors.filter((v) => v.isActive !== false && !(current.length === 1 && current[0] === v.id));

  const done = (d: OrderDetail, msg: string) => {
    saved(d);
    toast.success(msg);
    setAsk(null);
  };
  const reassign = useMutation({
    mutationFn: () => api.post<OrderDetail>(`/orders/${o.id}/reassign`, { vendorId: to, dueDate: due || null }),
    onSuccess: (d) => done(d, `Order #${o.magnaOrderNo} moved to ${vendors.find((v) => v.id === to)?.name ?? "the vendor"}`),
  });
  const making = pieces.filter((i) => i.stage === "IN_MAKING").length;
  const back = useMutation({
    mutationFn: () => api.post<OrderDetail>(`/orders/${o.id}/back-to-sent`),
    onSuccess: (d) => done(d, `Order #${o.magnaOrderNo} is back to sent to vendor`),
    onError: (e) => toast.error(errorMessage(e)),
  });
  const recall = useMutation({
    mutationFn: () => api.post<OrderDetail>(`/orders/${o.id}/recall`, { reason: reason.trim() || null }),
    onSuccess: (d) => done(d, `Order #${o.magnaOrderNo} recalled to the shop`),
  });

  if (!pieces.length) return null;
  const open = (a: Ask) => {
    setTo("");
    setDue("");
    setReason("");
    reassign.reset();
    recall.reset();
    setAsk(a);
  };
  const count = `${pieces.length} piece${pieces.length > 1 ? "s" : ""}`;

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger render={<ShadcnButton variant="outline" aria-label="Vendor actions for this order" />}>
          <Store aria-hidden /> Vendor <ChevronDown aria-hidden />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-60">
          <DropdownMenuItem onClick={() => open("reassign")}>
            <ArrowRightLeft /> Reassign to another vendor
          </DropdownMenuItem>
          {making > 0 && (
            <DropdownMenuItem disabled={back.isPending} onClick={() => back.mutate()}>
              <StepBack /> Back to sent to vendor
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onClick={() => open("recall")}>
            <Undo2 /> Recall from vendor
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <ConfirmDialog
        open={ask === "reassign"}
        onClose={() => setAsk(null)}
        title={`Reassign order #${o.magnaOrderNo}`}
        description={`Its ${count} with ${names} go to the new vendor and start again at "Sent"; ${names}'s links stop working.`}
        confirmLabel="Reassign order"
        loading={reassign.isPending}
        disabled={!to}
        onConfirm={() => reassign.mutate()}
      >
        <div className="space-y-3">
          <Field label="New vendor" required>
            <SelectInput
              value={to}
              onValueChange={setTo}
              options={choices.map((v) => ({ value: v.id, label: v.speciality ? `${v.name} · ${v.speciality}` : v.name }))}
              placeholder="Pick a vendor"
            />
          </Field>
          <Field label="New due date" hint="Leave empty to keep each piece's due date">
            <Input type="date" min={o.bookedOn} value={due} onChange={(e) => setDue(e.target.value)} />
          </Field>
          {reassign.error && <p className="text-sm text-destructive">{errorMessage(reassign.error)}</p>}
        </div>
      </ConfirmDialog>

      <ConfirmDialog
        open={ask === "recall"}
        onClose={() => setAsk(null)}
        title={`Recall order #${o.magnaOrderNo}`}
        description={`Its ${count} with ${names} come back to the shop with no vendor, even if already in making; the vendor links stop working. Settle any metal given in the vendor book.`}
        confirmLabel="Recall order"
        loading={recall.isPending}
        onConfirm={() => recall.mutate()}
      >
        <div className="space-y-2">
          <Textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Reason (optional): customer changed the design, vendor too slow…"
            maxLength={300}
            aria-label="Reason"
          />
          {recall.error && <p className="text-sm text-destructive">{errorMessage(recall.error)}</p>}
        </div>
      </ConfirmDialog>
    </>
  );
}
