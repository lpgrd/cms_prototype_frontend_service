"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Archive, ArchiveRestore, Ban, MoreHorizontal, Pencil, Plus, Printer, Star } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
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
import { Button as ShadcnButton, buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { api, errorMessage } from "@/lib/api";
import { inr, phone, storeDateTime } from "@/lib/format";
import {
  addDays,
  CATEGORY_LABEL,
  CLOSED_STAGES,
  day,
  HOLD_MAX_DAYS,
  ITEM_STAGE_LABEL,
  STAGE_FLOW,
  STAGE_LABEL,
  stageTone,
  storeToday,
  TYPE_LABEL,
  VENDOR_PHASE,
} from "@/lib/orders";
import type { OrderDetail, OrderStage, VendorSummary } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useCan } from "@/providers/auth";
import { ItemCard } from "../_components/item-card";
import { OrderDatesForm } from "../_components/order-dates";
import { PhotoStrip } from "../_components/photos";
import { VoiceNotes } from "../_components/voice";
import { OrderVendorMove } from "../_components/order-vendor-move";
import { orderKey, useOrder } from "../_components/use-order";
import { type OrderAsk, OrderSteps, useOrderAction } from "../_components/order-steps";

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
  const reload = () => qc.invalidateQueries({ queryKey: orderKey(o.id) });
  const vendors = useQuery({
    queryKey: ["orders", "vendors"],
    queryFn: () => api.get<VendorSummary[]>("/orders/vendors"),
    // Always fetched again on open and on coming back to the tab: a vendor may have just been added.
    staleTime: 0,
    enabled: edit && o.type === "CUSTOM",
  });

  const [hold, setHold] = useState(o.holdUntil ?? "");
  const [changingDates, setChangingDates] = useState(false);
  const [note, setNote] = useState("");
  const [ask, setAsk] = useState<OrderAsk | null>(null);
  const act = useOrderAction(o, () => setAsk(null));
  const addNote = useMutation({
    mutationFn: () => api.post(`/orders/${o.id}/notes`, { note: note.trim() }),
    onSuccess: () => {
      setNote("");
      reload();
    },
  });
  const setStage = (stage: OrderStage) => act.mutate({ path: "stage", body: { stage } });

  const isCustom = o.type === "CUSTOM";
  const items = o.items;
  const live = items.filter((i) => i.stage !== "CANCELLED");
  const receipts = o.photos.filter((p) => p.kind === "RECEIPT");
  const orderPhotos = o.photos.filter((p) => !p.itemId && p.kind !== "RECEIPT");
  const archived = !!o.archivedAt;
  const flow = STAGE_FLOW[o.type];
  const itemsEditable = isCustom && !archived && VENDOR_PHASE.includes(o.stage);
  const holdMax = addDays(o.bookedOn, HOLD_MAX_DAYS);
  // Change request (Dec 2026): delivery and vendor due dates can be changed while the order is open.
  const datesEditable = edit && !archived && !CLOSED_STAGES.includes(o.stage) && o.type !== "ADVANCE";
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
            {edit && !archived && o.type === "CUSTOM" && <OrderVendorMove o={o} vendors={vendors.data ?? []} />}
            <a href={`/order-slip/${o.id}`} target="_blank" rel="noopener" className={linkButton}>
              <Printer aria-hidden /> Slip
            </a>
            {manage && (
              <DropdownMenu>
                <DropdownMenuTrigger render={<ShadcnButton variant="outline" size="icon" aria-label="More for this order" />}>
                  <MoreHorizontal />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-48">
                  <DropdownMenuItem onClick={() => act.mutate({ path: "archive", body: { archived: !archived } })}>
                    {archived ? <ArchiveRestore /> : <Archive />} {archived ? "Restore" : "Archive"}
                  </DropdownMenuItem>
                  {!archived && !CLOSED_STAGES.includes(o.stage) && (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem variant="destructive" onClick={() => setAsk("cancel")}>
                        <Ban /> Cancel order
                      </DropdownMenuItem>
                    </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </>
        }
      />

      <div className="space-y-12">
        {o.type !== "ADVANCE" && !o.items.length && (o.voiceNotes?.length ?? 0) > 0 && (
          <Alert tone="warning">
            Booked with a voice note only: listen to it under Internal notes, then edit the order to add its items.
          </Alert>
        )}
        {archived && (
          <Alert tone="info">
            Archived on {day(o.archivedAt!.slice(0, 10))}. Not on the dashboard or in the open lists.
            {manage ? " Restore it to make changes." : " A manager can restore it."}
          </Alert>
        )}

        <OrderSteps
          o={o}
          vendors={vendors.data ?? []}
          vendorsLoading={vendors.isLoading}
          onReloadVendors={() => vendors.refetch()}
          onAsk={setAsk}
        />

        <div className="grid gap-x-12 gap-y-12 lg:grid-cols-3">
          <div className="space-y-12 lg:col-span-2">
            {o.type !== "ADVANCE" && (
              <Card
                title={`Items (${live.length}${live.length !== items.length ? ` + ${items.length - live.length} cancelled` : ""})`}
                actions={
                  edit && !archived ? (
                    <Link href={`/orders/${o.id}/edit?add=1`} className={linkButton}>
                      <Plus aria-hidden /> Add item
                    </Link>
                  ) : undefined
                }
              >
                {items.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No items yet.</p>
                ) : (
                  <ul className="divide-y divide-border">
                    {items.map((it) => (
                      <ItemCard
                        key={`${it.id}-${it.vendorId}-${it.vendorDueDate}`}
                        o={o}
                        it={it}
                        vendors={vendors.data ?? []}
                        vendorsLoading={vendors.isLoading}
                        onReloadVendors={() => vendors.refetch()}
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
            <Card
              title="Dates and money"
              actions={
                datesEditable && !changingDates ? (
                  <Button size="sm" variant="ghost" onClick={() => setChangingDates(true)}>
                    Change dates
                  </Button>
                ) : undefined
              }
            >
              {changingDates && (
                <div className="mb-4">
                  <OrderDatesForm o={o} onDone={() => setChangingDates(false)} />
                </div>
              )}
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
            {(o.internalNotes || o.voiceNotes?.length || (edit && !archived)) && (
              <Card title="Internal notes">
                <div className="space-y-3">
                  {o.internalNotes && <p className="text-sm whitespace-pre-wrap">{o.internalNotes}</p>}
                  <VoiceNotes orderId={o.id} notes={o.voiceNotes ?? []} canRecord={edit && !archived} />
                </div>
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
