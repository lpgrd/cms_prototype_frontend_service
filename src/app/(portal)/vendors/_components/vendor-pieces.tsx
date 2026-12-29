"use client";

/**
 * Change request (Dec 2026): the orders with this vendor now, and moving whole orders: reassign to another vendor or
 * recall to the shop, one or several orders at once (every piece of the order that is with this vendor). Either way the vendor's link stops working; the order's history keeps the move.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRightLeft, Undo2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { Badge, Button, Card, ConfirmDialog, DatePicker, Field, SelectInput, Textarea } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { day as fmtDate } from "@/lib/orders";
import { cn } from "@/lib/utils";

export interface VendorPiece {
  id: string;
  orderId: string;
  orderNo: string;
  customerName: string | null;
  priority: boolean;
  itemNo: number;
  itemType: string | null;
  description: string | null;
  approxWeightG: number | null;
  stage: "SENT_TO_VENDOR" | "IN_MAKING";
  dueDate: string | null;
  overdue: boolean;
}

interface VendorOption {
  id: string;
  name: string;
  isActive: boolean;
  speciality?: string | null;
}

type Ask = "reassign" | "recall" | null;

export function VendorPieces({ vendorId, vendorName, canMove }: { vendorId: string; vendorName: string; canMove: boolean }) {
  const qc = useQueryClient();
  const pieces = useQuery({ queryKey: ["vendor-pieces", vendorId], queryFn: () => api.get<VendorPiece[]>(`/vendors/${vendorId}/items`) });
  const vendors = useQuery({ queryKey: ["vendors"], queryFn: () => api.get<VendorOption[]>("/vendors"), enabled: canMove });
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [ask, setAsk] = useState<Ask>(null);
  const [to, setTo] = useState("");
  const [due, setDue] = useState("");
  const [reason, setReason] = useState("");

  const list = pieces.data ?? [];
  // One row per order: its pieces with this vendor, listed soonest due first.
  const byOrder = new Map<string, VendorPiece[]>();
  for (const p of list) byOrder.set(p.orderId, [...(byOrder.get(p.orderId) ?? []), p]);
  const orders = [...byOrder.values()];
  const chosen = list.filter((p) => picked.has(p.orderId));
  const chosenOrders = orders.filter((g) => picked.has(g[0].orderId));
  const toggle = (id: string) =>
    setPicked((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const open = (a: Ask, only?: string) => {
    if (only) setPicked(new Set([only]));
    setTo("");
    setDue("");
    setReason("");
    setAsk(a);
  };
  const done = (msg: string) => {
    toast.success(msg);
    setAsk(null);
    setPicked(new Set());
    qc.invalidateQueries({ queryKey: ["vendor-pieces"] });
    qc.invalidateQueries({ queryKey: ["vendors"] });
    qc.invalidateQueries({ queryKey: ["vendor-book"] });
    qc.invalidateQueries({ queryKey: ["orders"] });
  };

  const reassign = useMutation({
    mutationFn: () => api.post("/vendors/items/reassign", { itemIds: chosen.map((p) => p.id), vendorId: to, dueDate: due || null }),
    onSuccess: () => done(`${chosenOrders.length} order(s) moved to ${vendors.data?.find((v) => v.id === to)?.name ?? "the vendor"}`),
  });
  const recall = useMutation({
    mutationFn: () => api.post("/vendors/items/recall", { itemIds: chosen.map((p) => p.id), reason: reason.trim() || null }),
    onSuccess: () => done(`${chosenOrders.length} order(s) recalled to the shop`),
  });

  const others = (vendors.data ?? [])
    .filter((v) => v.isActive && v.id !== vendorId)
    .map((v) => ({ value: v.id, label: v.speciality ? `${v.name} · ${v.speciality}` : v.name }));
  const names = chosenOrders.map((g) => `#${g[0].orderNo} (${g.length} piece${g.length > 1 ? "s" : ""})`).join(", ");

  return (
    <Card
      title={`Orders with ${vendorName} now${orders.length ? ` (${orders.length})` : ""}`}
      actions={
        canMove && chosen.length > 0 ? (
          <div className="flex gap-2">
            <Button size="sm" variant="secondary" onClick={() => open("reassign")}>
              <ArrowRightLeft className="size-4" /> Reassign {chosenOrders.length}
            </Button>
            <Button size="sm" variant="secondary" onClick={() => open("recall")}>
              <Undo2 className="size-4" /> Recall {chosenOrders.length}
            </Button>
          </div>
        ) : undefined
      }
    >
      {pieces.isLoading ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : pieces.error ? (
        <p className="text-sm text-destructive">{errorMessage(pieces.error)}</p>
      ) : !list.length ? (
        <p className="text-sm text-muted-foreground">No orders with this vendor right now.</p>
      ) : (
        <ul className="divide-y divide-border">
          {orders.map((g) => {
            const p = g[0];
            const late = g.some((x) => x.overdue);
            const due = g.map((x) => x.dueDate).filter((d): d is string => !!d)[0];
            return (
              <li key={p.orderId} className="flex items-start gap-3 py-3">
                {canMove && (
                  <input
                    type="checkbox"
                    className="mt-1 size-4 accent-primary"
                    aria-label={`Select order ${p.orderNo}`}
                    checked={picked.has(p.orderId)}
                    onChange={() => toggle(p.orderId)}
                  />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <Link href={`/orders/${p.orderId}`} className="font-medium hover:underline">
                      Order #{p.orderNo}
                    </Link>
                    <span className="text-xs text-muted-foreground">
                      {g.length} piece{g.length > 1 ? "s" : ""}
                      {p.customerName ? ` · ${p.customerName}` : ""}
                    </span>
                    {g.some((x) => x.priority) && <Badge tone="danger">Priority</Badge>}
                  </div>
                  <ul className="mt-1 space-y-0.5 text-xs text-muted-foreground">
                    {g.map((x) => (
                      <li key={x.id} className="flex flex-wrap items-center gap-1.5">
                        <span>
                          Item {x.itemNo}
                          {x.itemType ? ` (${x.itemType})` : ""}
                          {x.approxWeightG ? ` · ${x.approxWeightG} g` : ""}
                        </span>
                        <Badge tone={x.stage === "IN_MAKING" ? "gold" : "neutral"}>{x.stage === "IN_MAKING" ? "In making" : "Sent"}</Badge>
                      </li>
                    ))}
                  </ul>
                  <p className={cn("mt-1 text-xs", late ? "font-medium text-destructive" : "text-muted-foreground")}>
                    {due ? `${late ? "Late: was due" : "Due"} ${fmtDate(due)}` : "No due date"}
                  </p>
                </div>
                {canMove && (
                  <div className="flex shrink-0 gap-1">
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => open("reassign", p.orderId)}
                      aria-label={`Reassign order ${p.orderNo}`}
                    >
                      <ArrowRightLeft className="size-4" />
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => open("recall", p.orderId)} aria-label={`Recall order ${p.orderNo}`}>
                      <Undo2 className="size-4" />
                    </Button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <ConfirmDialog
        open={ask === "reassign"}
        onClose={() => setAsk(null)}
        title={chosenOrders.length > 1 ? `Reassign ${chosenOrders.length} orders` : `Reassign order #${chosenOrders[0]?.[0].orderNo ?? ""}`}
        description={`${names}. Every piece with ${vendorName} starts again at "Sent to vendor" with the new vendor; ${vendorName}'s link stops working.`}
        confirmLabel="Reassign"
        loading={reassign.isPending}
        disabled={!to}
        onConfirm={() => reassign.mutate()}
      >
        <div className="space-y-3">
          <Field label="New vendor" required>
            <SelectInput value={to} onValueChange={setTo} options={others} placeholder="Pick a vendor" />
          </Field>
          <Field label="New due date" hint="Leave empty to keep each piece's due date">
            <DatePicker value={due} onChange={setDue} />
          </Field>
          {reassign.error && <p className="text-sm text-destructive">{errorMessage(reassign.error)}</p>}
        </div>
      </ConfirmDialog>

      <ConfirmDialog
        open={ask === "recall"}
        onClose={() => setAsk(null)}
        title={chosenOrders.length > 1 ? `Recall ${chosenOrders.length} orders` : `Recall order #${chosenOrders[0]?.[0].orderNo ?? ""}`}
        description={`${names}. Every piece with ${vendorName} comes back to the shop with no vendor ("Not sent"), even if already in making; ${vendorName}'s link stops working. Settle any metal given in the vendor book.`}
        confirmLabel="Recall"
        loading={recall.isPending}
        onConfirm={() => recall.mutate()}
      >
        <div className="space-y-3">
          <Field label="Reason" hint="Goes in the order's history">
            <Textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Customer changed the design, vendor too slow…"
              maxLength={300}
            />
          </Field>
          {recall.error && <p className="text-sm text-destructive">{errorMessage(recall.error)}</p>}
        </div>
      </ConfirmDialog>
    </Card>
  );
}
