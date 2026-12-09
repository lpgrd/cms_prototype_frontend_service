"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Archive, ArchiveRestore, ArrowRight, MessageCircle, Pencil, Plus, Printer, Star, Undo2 } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import {
  Alert,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  DefinitionList,
  ErrorState,
  Field,
  Input,
  PageHeader,
  PageSkeleton,
  Textarea,
} from "@/components/ui";
import { buttonVariants } from "@/components/ui/button";
import { api, errorMessage } from "@/lib/api";
import { inr, phone, storeDateTime } from "@/lib/format";
import {
  addDays,
  BILLED_STAGES,
  CATEGORY_LABEL,
  CLOSED_STAGES,
  day,
  HOLD_MAX_DAYS,
  ITEM_STAGE_LABEL,
  manualMoves,
  PARTIAL_AFTER,
  STAGE_FLOW,
  STAGE_LABEL,
  stageTone,
  storeToday,
  TYPE_LABEL,
  VENDOR_PHASE,
} from "@/lib/orders";
import type { ItemStage, OrderDetail, OrderItemDetail, OrderStage, VendorSummary } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useCan } from "@/providers/auth";
import { ItemCard } from "../_components/item-card";
import { PhotoStrip } from "../_components/photos";
import { orderKey, useOrder, useOrderSaved } from "../_components/use-order";
import { vendorMessageMany, whatsappUrl } from "../_components/vendor-link";

const label = (stage: string | null) =>
  !stage ? null : ((STAGE_LABEL as Record<string, string>)[stage] ?? (ITEM_STAGE_LABEL as Record<string, string>)[stage] ?? stage);

/**
 * One order: everything about it, its photos and history, and (with orders.edit) the same moves as the Orders app:
 * edit, add items, send items to vendors and move them, hold dates, photos and notes. Cancelling, re-opening,
 * archiving and cancelling items need orders.manage. The backend checks every one.
 */
export default function OrderPage() {
  const { id } = useParams<{ id: string }>();
  const { data: o, isLoading, error } = useOrder(id);
  if (isLoading) return <PageSkeleton kind="detail" />;
  if (error || !o) {
    return (
      <>
        <PageHeader backHref="/orders" title="Couldn't load this order" />
        <ErrorState error={error} />
      </>
    );
  }
  return <Order key={o.id} o={o} />;
}

function Order({ o }: { o: OrderDetail }) {
  const can = useCan();
  const manage = can("orders.manage");
  const edit = can("orders.edit");
  const qc = useQueryClient();
  const saved = useOrderSaved();
  const reload = () => qc.invalidateQueries({ queryKey: orderKey(o.id) });
  const vendors = useQuery({
    queryKey: ["orders", "vendors"],
    queryFn: () => api.get<VendorSummary[]>("/orders/vendors"),
    staleTime: 120_000,
    enabled: edit && o.type === "CUSTOM",
  });

  const [billNo, setBillNo] = useState(o.billNo ?? "");
  const [hold, setHold] = useState(o.holdUntil ?? "");
  const [note, setNote] = useState("");
  const [ask, setAsk] = useState<"cancel" | "reopen" | "release" | null>(null);

  const act = useMutation({
    mutationFn: (a: { path: string; body?: unknown }) => api.post<OrderDetail>(`/orders/${o.id}/${a.path}`, a.body),
    onSuccess: (d, a) => {
      saved(d);
      setAsk(null);
      if (a.path === "archive") toast.success(d.archivedAt ? "Order archived" : "Order restored");
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const addNote = useMutation({
    mutationFn: () => api.post(`/orders/${o.id}/notes`, { note: note.trim() }),
    onSuccess: () => {
      setNote("");
      reload();
    },
  });
  const setStage = (stage: OrderStage) =>
    act.mutate({ path: "stage", body: { stage, billNo: BILLED_STAGES.includes(stage) ? billNo.trim() || null : undefined } });

  const isCustom = o.type === "CUSTOM";
  const items = o.items;
  const live = items.filter((i) => i.stage !== "CANCELLED");
  const receipts = o.photos.filter((p) => p.kind === "RECEIPT");
  const orderPhotos = o.photos.filter((p) => !p.itemId && p.kind !== "RECEIPT");
  const archived = !!o.archivedAt;
  const cancelled = o.stage === "CANCELLED";

  // While items are with vendors a custom order's stage follows them; its own buttons start once all are received.
  const vendorPhase = isCustom && VENDOR_PHASE.includes(o.stage) && o.stage !== "RECEIVED_QC";
  const moves = archived || !edit ? [] : manualMoves(o.type, o.stage);
  const flow = STAGE_FLOW[o.type];
  const forward = moves.find((s) => flow.findIndex((f) => f.key === s) > flow.findIndex((f) => f.key === o.stage) && s !== "RELEASED");
  const back = moves.find((s) => s !== forward && s !== "RELEASED");
  const closing = !!forward && BILLED_STAGES.includes(forward);
  const itemsEditable = isCustom && !archived && VENDOR_PHASE.includes(o.stage);

  // Progress bar: "some items …" stages sit half-way after their main stage.
  const partial = PARTIAL_AFTER[o.stage];
  const at =
    o.stage === "RELEASED"
      ? flow.length
      : partial
        ? flow.findIndex((s) => s.key === partial) + 0.5
        : flow.findIndex((s) => s.key === o.stage);

  const count = (s: ItemStage) => live.filter((i) => i.stage === s).length;
  // Several items with one vendor: one WhatsApp message for all of them.
  const byVendor = new Map<string, OrderItemDetail[]>();
  for (const it of live) if (it.vendorId) byVendor.set(it.vendorId, [...(byVendor.get(it.vendorId) ?? []), it]);
  const groups = [...byVendor.values()].filter((g) => g.length > 1);
  const holdMax = addDays(o.bookedOn, HOLD_MAX_DAYS);
  const holdEnded = o.stage === "RESERVED" && !!o.holdUntil && o.holdUntil < storeToday();
  const linkButton = buttonVariants({ variant: "outline" });

  return (
    <>
      <PageHeader
        backHref="/orders"
        title={
          <span className="flex flex-wrap items-center gap-3">
            Order #{o.magnaOrderNo}
            {o.priority && <Star className="size-5 fill-current text-primary" aria-label="Priority" />}
            <Badge tone={stageTone(o.stage)}>{STAGE_LABEL[o.stage]}</Badge>
            {archived && <Badge>Archived</Badge>}
          </span>
        }
        description={`${TYPE_LABEL[o.type]} order · ${CATEGORY_LABEL[o.category]} · booked ${day(o.bookedOn)}`}
        actions={
          <>
            {edit && !archived && (
              <Link href={`/orders/${o.id}/edit`} className={linkButton}>
                <Pencil aria-hidden /> Edit
              </Link>
            )}
            {edit && !archived && o.type !== "ADVANCE" && (
              <Link href={`/orders/${o.id}/edit?add=1`} className={linkButton}>
                <Plus aria-hidden /> Add item
              </Link>
            )}
            <a href={`/order-slip/${o.id}`} target="_blank" rel="noopener" className={linkButton}>
              <Printer aria-hidden /> Slip
            </a>
            {manage && (
              <Button
                variant="secondary"
                loading={act.isPending && act.variables?.path === "archive"}
                icon={archived ? <ArchiveRestore className="size-4" aria-hidden /> : <Archive className="size-4" aria-hidden />}
                onClick={() => act.mutate({ path: "archive", body: { archived: !archived } })}
              >
                {archived ? "Restore" : "Archive"}
              </Button>
            )}
          </>
        }
      />

      <div className="space-y-12">
        {archived && (
          <Alert tone="info">
            Archived on {day(o.archivedAt!.slice(0, 10))}. Not on the dashboard or in the open lists.
            {manage ? " Restore it to make changes." : " A manager can restore it."}
          </Alert>
        )}

        <Card boxed>
          <ol className="mb-4 grid gap-1" style={{ gridTemplateColumns: `repeat(${flow.length}, minmax(0, 1fr))` }} aria-label="Progress">
            {flow.map((s, i) => {
              const full = !cancelled && i <= at;
              const half = !cancelled && !full && i - 0.5 === at;
              return (
                <li key={s.key} className="text-center">
                  <div
                    className={cn("h-1.5 rounded-full", full ? "bg-primary" : half ? "bg-linear-to-r from-primary to-muted" : "bg-muted")}
                  />
                  <div
                    className={cn(
                      "mt-1 text-[10px] leading-tight md:text-xs",
                      i === Math.floor(at) ? "font-semibold text-primary" : "text-muted-foreground",
                    )}
                  >
                    {s.short}
                  </div>
                </li>
              );
            })}
          </ol>

          {cancelled ? (
            manage && !archived ? (
              <Button variant="secondary" disabled={act.isPending} onClick={() => setAsk("reopen")}>
                Re-open order
              </Button>
            ) : (
              <p className="text-sm text-muted-foreground">This order is cancelled.</p>
            )
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              {vendorPhase && (
                <p className="w-full text-sm text-muted-foreground">
                  {live.length} item{live.length === 1 ? "" : "s"}:{" "}
                  {[
                    count("BOOKED") && `${count("BOOKED")} no vendor yet`,
                    count("SENT_TO_VENDOR") && `${count("SENT_TO_VENDOR")} sent`,
                    count("IN_MAKING") && `${count("IN_MAKING")} making`,
                    count("RECEIVED_QC") && `${count("RECEIVED_QC")} received`,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                  . The order&apos;s stage follows its items below.
                </p>
              )}
              {closing && (
                <Input
                  className="max-w-44"
                  placeholder="Magna bill no."
                  value={billNo}
                  onChange={(e) => setBillNo(e.target.value)}
                  aria-label="Magna bill no."
                />
              )}
              {forward && (
                <Button
                  icon={<ArrowRight className="size-4" aria-hidden />}
                  loading={act.isPending && act.variables?.path === "stage"}
                  onClick={() => setStage(forward)}
                >
                  {STAGE_LABEL[forward]}
                </Button>
              )}
              {moves.includes("RELEASED") && (
                <Button variant="secondary" disabled={act.isPending} onClick={() => setAsk("release")}>
                  Release to stock
                </Button>
              )}
              {edit && o.stage === "ADVANCE_RECEIVED" && !archived && (
                <>
                  <Link className={linkButton} href={`/orders/${o.id}/edit?convert=CUSTOM`}>
                    Convert → Custom
                  </Link>
                  <Link className={linkButton} href={`/orders/${o.id}/edit?convert=RESERVED`}>
                    Convert → Reserved
                  </Link>
                </>
              )}
              {back && (
                <Button
                  variant="ghost"
                  icon={<Undo2 className="size-4" aria-hidden />}
                  disabled={act.isPending}
                  onClick={() => setStage(back)}
                >
                  Back to {STAGE_LABEL[back].toLowerCase()}
                </Button>
              )}
              {manage && !archived && !CLOSED_STAGES.includes(o.stage) && (
                <Button variant="ghost" className="ml-auto text-muted-foreground" disabled={act.isPending} onClick={() => setAsk("cancel")}>
                  Cancel order
                </Button>
              )}
              {!vendorPhase && !forward && !back && !moves.includes("RELEASED") && !(edit && o.stage === "ADVANCE_RECEIVED") && (
                <p className="text-sm text-muted-foreground">{STAGE_LABEL[o.stage]}.</p>
              )}
            </div>
          )}
        </Card>

        <div className="grid gap-x-12 gap-y-12 lg:grid-cols-3">
          <div className="space-y-12 lg:col-span-2">
            {o.type !== "ADVANCE" && (
              <Card
                title={`Items (${live.length}${live.length !== items.length ? ` + ${items.length - live.length} cancelled` : ""})`}
                actions={
                  edit &&
                  itemsEditable &&
                  live.length > 1 && (
                    <div className="flex flex-wrap gap-2">
                      {count("SENT_TO_VENDOR") > 0 && (
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={act.isPending}
                          onClick={() => act.mutate({ path: "items/move", body: { from: ["SENT_TO_VENDOR"], to: "IN_MAKING" } })}
                        >
                          All sent → In making
                        </Button>
                      )}
                      {count("SENT_TO_VENDOR") + count("IN_MAKING") > 0 && (
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={act.isPending}
                          onClick={() =>
                            act.mutate({ path: "items/move", body: { from: ["SENT_TO_VENDOR", "IN_MAKING"], to: "RECEIVED_QC" } })
                          }
                        >
                          All at vendors → Received
                        </Button>
                      )}
                    </div>
                  )
                }
              >
                {edit && groups.length > 0 && itemsEditable && (
                  <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
                    <span className="text-muted-foreground">Send together:</span>
                    {groups.map((g) => (
                      <a
                        key={g[0].vendorId}
                        className={buttonVariants({ variant: "outline", size: "sm" })}
                        target="_blank"
                        rel="noreferrer"
                        href={whatsappUrl(g[0].vendor?.phone, vendorMessageMany(o, g))}
                      >
                        <MessageCircle aria-hidden /> {g.length} items to {g[0].vendor?.name}
                      </a>
                    ))}
                  </div>
                )}
                {items.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No items yet.{edit && !archived ? " Use “Add item”." : ""}</p>
                ) : (
                  <ul className="divide-y divide-border">
                    {items.map((it) => (
                      <ItemCard
                        key={`${it.id}-${it.vendorId}-${it.vendorDueDate}`}
                        o={o}
                        it={it}
                        vendors={vendors.data ?? []}
                        editable={itemsEditable}
                        photos={o.photos.filter((p) => p.itemId === it.id)}
                        onPhotosChanged={reload}
                      />
                    ))}
                  </ul>
                )}
              </Card>
            )}

            {(receipts.length > 0 || (edit && !archived)) && (
              <Card title="Order receipt">
                <PhotoStrip orderId={o.id} kind="RECEIPT" photos={receipts} onChanged={reload} canAdd={edit && !archived} />
              </Card>
            )}
            {(orderPhotos.length > 0 || (o.type === "ADVANCE" && edit && !archived)) && (
              <Card title="Order photos">
                <PhotoStrip orderId={o.id} photos={orderPhotos} onChanged={reload} canAdd={edit && !archived} />
              </Card>
            )}

            <Card title="History">
              {edit && (
                <form
                  className="mb-6 space-y-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (note.trim()) addNote.mutate();
                  }}
                >
                  <Field label="Add a note">
                    <Textarea
                      value={note}
                      rows={2}
                      maxLength={2000}
                      placeholder="Vendor called, needs 2 more days…"
                      onChange={(e) => setNote(e.target.value)}
                    />
                  </Field>
                  {addNote.isError && <Alert tone="danger">{errorMessage(addNote.error)}</Alert>}
                  <Button type="submit" size="sm" variant="secondary" loading={addNote.isPending} disabled={!note.trim()}>
                    Add note
                  </Button>
                </form>
              )}
              <ol className="space-y-3">
                {o.events.map((e) => (
                  <li key={e.id} className="border-l border-border pl-3 text-sm">
                    <div>
                      {e.fromStage && e.toStage ? (
                        <>
                          {e.note && e.itemId ? `${e.note}: ` : ""}
                          {label(e.fromStage)} → <span className="font-medium">{label(e.toStage)}</span>
                          {!e.itemId && <span className="text-muted-foreground"> (order)</span>}
                          {e.note && !e.itemId ? ` · ${e.note}` : ""}
                        </>
                      ) : e.toStage && !e.note ? (
                        <span className="font-medium">{label(e.toStage)}</span>
                      ) : (
                        e.note
                      )}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {storeDateTime(e.at)}
                      {e.by && ` · ${e.by}`}
                    </div>
                  </li>
                ))}
              </ol>
            </Card>
          </div>

          <div className="space-y-12">
            <Card title="Customer">
              <DefinitionList
                items={[
                  [
                    "Name",
                    o.customer.id ? (
                      <Link href={`/customers/${o.customer.id}`} className="text-primary hover:underline">
                        {o.customer.name ?? "Customer"}
                      </Link>
                    ) : (
                      (o.customer.name ?? "—")
                    ),
                  ],
                  ["Phone", o.customer.phone ? phone(o.customer.phone) : "—"],
                  ["Occasion", o.event ?? "—"],
                ]}
              />
            </Card>
            <Card title="Dates and money">
              <DefinitionList
                items={[
                  ["Booked", day(o.bookedOn)],
                  ...(o.type === "RESERVED"
                    ? ([["Hold until", day(o.holdUntil)]] as [string, string][])
                    : ([["Promised delivery", day(o.promisedDate)]] as [string, string][])),
                  ...(o.vendorDueDate ? ([["Next vendor due", day(o.vendorDueDate)]] as [string, string][]) : []),
                  ["Advance", o.advanceAmount ? inr(o.advanceAmount) : "—"],
                  ["Rate", o.rateFixed && o.rate ? `Fixed at ${inr(o.rate)}/g` : "On delivery day"],
                  ...(o.billNo ? ([["Magna bill no.", o.billNo]] as [string, string][]) : []),
                  ...(o.convertedFromAdvance ? ([["Started as", "An advance"]] as [string, string][]) : []),
                ]}
              />
            </Card>
            {o.type === "RESERVED" && (
              <Card title="Hold">
                <div className="space-y-3">
                  <p className={cn("text-sm", holdEnded ? "font-semibold text-destructive" : "text-muted-foreground")}>
                    Held until {day(o.holdUntil)}
                    {holdEnded ? " — ended" : ""}
                  </p>
                  {edit && o.stage === "RESERVED" && !archived && (
                    <>
                      <Field label="New hold date" hint={`At most ${HOLD_MAX_DAYS} days from booking (${day(holdMax)})`}>
                        <Input type="date" min={o.bookedOn} max={holdMax} value={hold} onChange={(e) => setHold(e.target.value)} />
                      </Field>
                      <Button
                        variant="secondary"
                        disabled={!hold || hold === o.holdUntil}
                        loading={act.isPending && act.variables?.path === "hold"}
                        onClick={() => act.mutate({ path: "hold", body: { holdUntil: hold } })}
                      >
                        Change hold date
                      </Button>
                    </>
                  )}
                </div>
              </Card>
            )}
            {o.internalNotes && (
              <Card title="Internal notes">
                <p className="text-sm whitespace-pre-wrap">{o.internalNotes}</p>
              </Card>
            )}
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={ask === "cancel"}
        onClose={() => setAsk(null)}
        title={`Cancel order #${o.magnaOrderNo}?`}
        description="Every item stops; vendors' links show the order as cancelled. A manager can re-open it."
        confirmLabel="Cancel order"
        loading={act.isPending}
        onConfirm={() => setStage("CANCELLED")}
      />
      <ConfirmDialog
        open={ask === "reopen"}
        onClose={() => setAsk(null)}
        title={`Re-open order #${o.magnaOrderNo}?`}
        description="It starts again from where its items are."
        confirmLabel="Re-open"
        loading={act.isPending}
        onConfirm={() => setStage(isCustom ? "BOOKED" : flow[0].key)}
      />
      <ConfirmDialog
        open={ask === "release"}
        onClose={() => setAsk(null)}
        title="Release to stock?"
        description="The piece goes back on sale and the customer's hold ends."
        confirmLabel="Release to stock"
        loading={act.isPending}
        onConfirm={() => setStage("RELEASED")}
      />
    </>
  );
}
