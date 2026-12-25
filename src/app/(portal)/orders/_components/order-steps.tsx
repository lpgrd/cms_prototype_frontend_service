"use client";

import { useMutation } from "@tanstack/react-query";
import { ArrowRight, Check, Hammer, MessageCircle, PackageCheck, Phone, Send, Undo2 } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useState } from "react";
import { toast } from "sonner";
import { Button, Input } from "@/components/ui";
import { buttonVariants } from "@/components/ui/button";
import { api, errorMessage } from "@/lib/api";
import { phone as fmtPhone } from "@/lib/format";
import { BILLED_STAGES, day, isItemOverdue, manualMoves, STAGE_FLOW, STAGE_LABEL, storeToday } from "@/lib/orders";
import type { ItemStage, OrderDetail, OrderItemDetail, OrderStage, VendorSummary } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useCan } from "@/providers/auth";
import { useItemAction, VendorPicker } from "./item-actions";
import { useOrderSaved } from "./use-order";
import { SendToVendor, ToGroupButton, useVendorSend } from "./vendor-link";

/* ---------- Rules for the steps ---------- */

const ITEM_RANK: Record<ItemStage, number> = { BOOKED: 0, SENT_TO_VENDOR: 1, IN_MAKING: 2, RECEIVED_QC: 3, CANCELLED: -1 };
const AFTER_VENDORS: Partial<Record<OrderStage, number>> = { CUSTOMER_INFORMED: 4, DELIVERED: 5 };

type StepState = "done" | "current" | "todo";
interface Step {
  key: OrderStage;
  label: string;
  state: StepState;
  caption?: string;
}

/** When the order reached a stage, from its history. */
function reachedOn(o: OrderDetail, stage: OrderStage) {
  const e = o.events.find((x) => !x.itemId && x.toStage === stage);
  return e ? day(e.at.slice(0, 10)) : undefined;
}

const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

/** "in 8 days", "today", "2 days late". */
export function dueIn(date: string | null) {
  if (!date) return "";
  const d = daysBetween(storeToday(), date);
  if (d === 0) return "due today";
  if (d > 0) return `in ${d} day${d === 1 ? "" : "s"}`;
  return `${-d} day${d === -1 ? "" : "s"} late`;
}

function stepsOf(o: OrderDetail): Step[] {
  const flow = STAGE_FLOW[o.type];
  const cancelled = o.stage === "CANCELLED";
  const live = o.items.filter((i) => i.stage !== "CANCELLED");
  const done: boolean[] = [];
  const labels: string[] = [];
  const captions: (string | undefined)[] = [];

  if (o.type === "CUSTOM") {
    const after = AFTER_VENDORS[o.stage] ?? 0;
    labels.push("Booked", "Sent to vendor", "Making", "Received", "Customer told", "Delivered");
    flow.forEach((s, i) => {
      if (i === 0) {
        done.push(true);
        captions.push(day(o.bookedOn));
      } else if (i <= 3) {
        const reached = live.filter((it) => ITEM_RANK[it.stage] >= i).length;
        const all = after > 0 || (live.length > 0 && reached === live.length);
        done.push(all);
        captions.push(all ? reachedOn(o, s.key) : reached > 0 ? `${reached} of ${live.length} items` : undefined);
      } else {
        done.push(after >= i);
        captions.push(after >= i ? reachedOn(o, s.key) : i === 5 && o.promisedDate ? `promised ${day(o.promisedDate)}` : undefined);
      }
    });
  } else {
    // Two steps: taken (reserved / advance paid), then closed (picked up, released, sold).
    const closed = o.stage === "PICKED_UP" || o.stage === "RELEASED" || o.stage === "CONVERTED";
    labels.push(STAGE_LABEL[flow[0].key], o.stage === "RELEASED" ? "Released to stock" : o.type === "ADVANCE" ? "Sold" : "Picked up");
    done.push(true, closed);
    captions.push(
      day(o.bookedOn),
      closed ? reachedOn(o, o.stage) : o.type === "RESERVED" && o.holdUntil ? `hold till ${day(o.holdUntil)}` : undefined,
    );
  }

  const current = cancelled ? -1 : done.indexOf(false);
  return flow.map((s, i) => ({
    key: s.key,
    label: labels[i],
    state: done[i] ? "done" : i === current ? "current" : "todo",
    caption: captions[i],
  }));
}

/* ---------- The panel ---------- */

export type OrderAsk = "cancel" | "reopen" | "release";

/** An order-level change (stage, archive). */
export function useOrderAction(o: OrderDetail, after?: () => void) {
  const saved = useOrderSaved();
  return useMutation({
    mutationFn: (a: { path: string; body?: unknown }) => api.post<OrderDetail>(`/orders/${o.id}/${a.path}`, a.body),
    onSuccess: (d, a) => {
      saved(d);
      after?.();
      if (a.path === "archive") toast.success(d.archivedAt ? "Order archived" : "Order restored");
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
}

/**
 * Where the order is and what to do next, in one place: the steps across the top, then the next step with its
 * buttons (choose a vendor, send the design, mark received, tell the customer, bill and hand over).
 */
export function OrderSteps({
  o,
  vendors,
  vendorsLoading,
  onReloadVendors,
  onAsk,
}: {
  o: OrderDetail;
  vendors: VendorSummary[];
  vendorsLoading: boolean;
  onReloadVendors: () => void;
  onAsk: (a: OrderAsk) => void;
}) {
  const steps = stepsOf(o);
  return (
    <section className="overflow-hidden rounded-xl border border-border bg-card text-card-foreground" aria-label="Order progress">
      <Stepper steps={steps} cancelled={o.stage === "CANCELLED"} />
      <div className="border-t border-border bg-muted/30 p-5">
        <NextStep o={o} vendors={vendors} vendorsLoading={vendorsLoading} onReloadVendors={onReloadVendors} onAsk={onAsk} />
      </div>
    </section>
  );
}

function Stepper({ steps, cancelled }: { steps: Step[]; cancelled: boolean }) {
  return (
    <ol className="grid px-2 pt-5 pb-4" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}>
      {steps.map((s, i) => {
        const next = steps[i + 1];
        return (
          <li
            key={s.key}
            className="relative flex flex-col items-center px-1 text-center"
            aria-current={s.state === "current" ? "step" : undefined}
          >
            {next && (
              <span
                aria-hidden
                className={cn(
                  "absolute top-3.5 left-[calc(50%+18px)] h-0.5 w-[calc(100%-36px)] rounded-full",
                  next.state === "done" ? "bg-primary" : next.state === "current" ? "bg-linear-to-r from-primary to-border" : "bg-border",
                )}
              />
            )}
            <span
              className={cn(
                "relative grid size-7 place-items-center rounded-full text-xs font-semibold",
                s.state === "done" && (cancelled ? "bg-muted-foreground text-background" : "bg-primary text-primary-foreground"),
                s.state === "current" && "bg-background text-primary ring-2 ring-primary ring-offset-2 ring-offset-card",
                s.state === "todo" && "border border-border bg-background text-muted-foreground",
              )}
            >
              {s.state === "done" ? <Check className="size-4" strokeWidth={3} aria-hidden /> : i + 1}
            </span>
            <span
              className={cn(
                "mt-2 text-[11px] leading-tight sm:text-xs",
                s.state === "current" ? "font-semibold text-foreground" : s.state === "done" ? "text-foreground" : "text-muted-foreground",
              )}
            >
              {s.label}
            </span>
            {s.caption && <span className="mt-0.5 hidden text-[11px] leading-tight text-muted-foreground sm:block">{s.caption}</span>}
          </li>
        );
      })}
    </ol>
  );
}

/** The heading of the next step: what to do, and why. */
function StepHead({
  eyebrow = "Next step",
  title,
  children,
  tone = "next",
}: {
  eyebrow?: string;
  title: string;
  children?: ReactNode;
  tone?: "next" | "done" | "stopped";
}) {
  return (
    <div className="space-y-1">
      <div
        className={cn(
          "text-xs font-semibold tracking-wide uppercase",
          tone === "next" ? "text-primary" : tone === "stopped" ? "text-destructive" : "text-muted-foreground",
        )}
      >
        {eyebrow}
      </div>
      <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
      {children && <p className="max-w-2xl text-sm text-muted-foreground">{children}</p>}
    </div>
  );
}

/** Names typed in capitals (SHIVAKUMARA H S) read better as Shivakumara H S. */
const nice = (name: string) => (name === name.toUpperCase() ? name.toLowerCase().replace(/\b\p{L}/gu, (c) => c.toUpperCase()) : name);
const customerName = (o: OrderDetail) => (o.customer.name ? nice(o.customer.name) : "the customer");
const customerPhone = (o: OrderDetail) => (o.customer.phone ?? "").replace(/\D/g, "");
const waTo = (digits: string, text: string) =>
  `https://wa.me/${digits.length === 10 ? `91${digits}` : digits}?text=${encodeURIComponent(text)}`;

/** Message the customer, or call. */
function CustomerContact({ o, text }: { o: OrderDetail; text: string }) {
  const digits = customerPhone(o);
  if (!digits) return null;
  return (
    <>
      <a className={buttonVariants({ variant: "outline" })} href={waTo(digits, text)} target="_blank" rel="noreferrer">
        <MessageCircle aria-hidden /> WhatsApp {customerName(o).split(" ")[0]}
      </a>
      <a className={buttonVariants({ variant: "ghost" })} href={`tel:${digits}`} title={fmtPhone(digits)}>
        <Phone aria-hidden /> Call
      </a>
    </>
  );
}

function NextStep({
  o,
  vendors,
  vendorsLoading,
  onReloadVendors,
  onAsk,
}: {
  o: OrderDetail;
  vendors: VendorSummary[];
  vendorsLoading: boolean;
  onReloadVendors: () => void;
  onAsk: (a: OrderAsk) => void;
}) {
  const can = useCan();
  const edit = can("orders.edit") && !o.archivedAt;
  const manage = can("orders.manage") && !o.archivedAt;
  const [billNo, setBillNo] = useState(o.billNo ?? "");
  const act = useOrderAction(o);
  const setStage = (stage: OrderStage) =>
    act.mutate({ path: "stage", body: { stage, billNo: BILLED_STAGES.includes(stage) ? billNo.trim() || null : undefined } });
  const moving = act.isPending && act.variables?.path === "stage";

  const moves = edit ? manualMoves(o.type, o.stage) : [];
  const flow = STAGE_FLOW[o.type];
  const rank = (s: OrderStage) => flow.findIndex((f) => f.key === s);
  const back =
    moves.find((s) => s !== "RELEASED" && rank(s) < rank(o.stage) && rank(s) >= 0) ??
    (o.stage === "RELEASED" && moves.includes("RESERVED") ? "RESERVED" : undefined);
  const undo = back && (
    <Button
      variant="ghost"
      size="sm"
      className="text-muted-foreground"
      icon={<Undo2 className="size-4" aria-hidden />}
      disabled={act.isPending}
      onClick={() => setStage(back)}
    >
      Undo: back to {STAGE_LABEL[back].toLowerCase()}
    </Button>
  );
  const name = customerName(o);
  const live = o.items.filter((i) => i.stage !== "CANCELLED");
  const itemsText = live
    .map((i) => i.itemType)
    .filter(Boolean)
    .join(", ");

  if (o.archivedAt && o.stage !== "CANCELLED")
    return (
      <StepHead eyebrow="Archived" tone="done" title={STAGE_LABEL[o.stage]}>
        Restore the order to make changes.
      </StepHead>
    );

  if (o.stage === "CANCELLED")
    return (
      <div className="flex flex-wrap items-end justify-between gap-4">
        <StepHead eyebrow="Stopped" tone="stopped" title="This order is cancelled">
          Vendors&apos; links show it as cancelled.{" "}
          {manage ? "Re-open it to carry on from where its items are." : "A manager can re-open it."}
        </StepHead>
        {manage && (
          <Button variant="secondary" onClick={() => onAsk("reopen")}>
            Re-open order
          </Button>
        )}
      </div>
    );

  const billInput = (
    <Input
      className="w-44"
      placeholder="Magna bill no."
      value={billNo}
      onChange={(e) => setBillNo(e.target.value)}
      aria-label="Magna bill no."
    />
  );
  const readOnly = !edit && (
    <p className="mt-3 text-sm text-muted-foreground">You can see this order; moving it needs the orders.edit permission.</p>
  );

  /* ----- Custom orders ----- */
  if (o.type === "CUSTOM") {
    if (o.stage === "DELIVERED")
      return (
        <div className="flex flex-wrap items-end justify-between gap-4">
          <StepHead eyebrow="Done" tone="done" title="Delivered">
            {name} has the piece{live.length > 1 ? "s" : ""}
            {o.billNo ? `. Magna bill no. ${o.billNo}` : ""}.
          </StepHead>
          {undo}
        </div>
      );
    if (o.stage === "CUSTOMER_INFORMED")
      return (
        <div className="space-y-4">
          <StepHead title="Hand over and bill">
            {name} knows it&apos;s ready{o.promisedDate ? ` (promised for ${day(o.promisedDate)})` : ""}. When they collect it, enter the
            Magna bill no. and mark it delivered.
          </StepHead>
          {edit && (
            <div className="flex flex-wrap items-center gap-2">
              {billInput}
              <Button icon={<PackageCheck className="size-4" aria-hidden />} loading={moving} onClick={() => setStage("DELIVERED")}>
                Mark delivered
              </Button>
              <CustomerContact
                o={o}
                text={`Hello ${name}, a reminder from Gayatri Jewellers: your order (${itemsText}) is ready to collect.`}
              />
              <span className="ml-auto">{undo}</span>
            </div>
          )}
          {readOnly}
        </div>
      );
    if (o.stage === "RECEIVED_QC")
      return (
        <div className="space-y-4">
          <StepHead title={`Tell ${name} it's ready`}>
            Every piece is back from the vendor. Check it, then let the customer know
            {o.promisedDate ? ` (promised for ${day(o.promisedDate)}, ${dueIn(o.promisedDate)})` : ""}.
          </StepHead>
          {edit && (
            <div className="flex flex-wrap items-center gap-2">
              <CustomerContact
                o={o}
                text={`Hello ${name}, your order (${itemsText}) from Gayatri Jewellers is ready. Please visit the store to collect it.`}
              />
              <Button icon={<ArrowRight className="size-4" aria-hidden />} loading={moving} onClick={() => setStage("CUSTOMER_INFORMED")}>
                Mark customer told
              </Button>
              <span className="ml-auto">
                <VendorStageUndo o={o} />
              </span>
            </div>
          )}
          {readOnly}
        </div>
      );
    return <VendorTasks o={o} edit={edit} vendors={vendors} vendorsLoading={vendorsLoading} onReloadVendors={onReloadVendors} />;
  }

  /* ----- Reserved pieces ----- */
  if (o.type === "RESERVED") {
    if (o.stage === "PICKED_UP" || o.stage === "RELEASED")
      return (
        <div className="flex flex-wrap items-end justify-between gap-4">
          <StepHead eyebrow="Done" tone="done" title={o.stage === "PICKED_UP" ? `Picked up by ${name}` : "Released to stock"}>
            {o.stage === "PICKED_UP" ? (o.billNo ? `Magna bill no. ${o.billNo}.` : "Billed.") : "The piece is back on sale."}
          </StepHead>
          {undo}
        </div>
      );
    const ended = !!o.holdUntil && o.holdUntil < storeToday();
    return (
      <div className="space-y-4">
        <StepHead title={ended ? "The hold has ended" : `Waiting for ${name} to pick it up`}>
          {ended
            ? `Held until ${day(o.holdUntil)} (${dueIn(o.holdUntil)}). Call ${name}, give a new hold date, or release the piece to stock.`
            : `Held until ${day(o.holdUntil)} (${dueIn(o.holdUntil)}). When they collect it, enter the Magna bill no. and mark it picked up.`}
        </StepHead>
        {edit && (
          <div className="flex flex-wrap items-center gap-2">
            {billInput}
            <Button icon={<PackageCheck className="size-4" aria-hidden />} loading={moving} onClick={() => setStage("PICKED_UP")}>
              Mark picked up
            </Button>
            <CustomerContact
              o={o}
              text={`Hello ${name}, a reminder from Gayatri Jewellers: we are holding your piece until ${day(o.holdUntil)}.`}
            />
            {moves.includes("RELEASED") && (
              <Button variant="ghost" className="ml-auto text-muted-foreground" disabled={act.isPending} onClick={() => onAsk("release")}>
                Release to stock
              </Button>
            )}
          </div>
        )}
        {readOnly}
      </div>
    );
  }

  /* ----- Advances ----- */
  if (o.stage === "CONVERTED")
    return (
      <div className="flex flex-wrap items-end justify-between gap-4">
        <StepHead eyebrow="Done" tone="done" title="Closed as a direct sale">
          {o.billNo ? `Magna bill no. ${o.billNo}.` : "The advance went towards a bill."}
        </StepHead>
        {undo}
      </div>
    );
  return (
    <div className="space-y-4">
      <StepHead title="Turn the advance into an order">
        {name} paid an advance. When they choose a design, make it a custom order; for a stock piece, a reserved order. If they bought
        something straight away, close it as a direct sale.
      </StepHead>
      {edit && (
        <div className="flex flex-wrap items-center gap-2">
          <Link className={buttonVariants()} href={`/orders/${o.id}/edit?convert=CUSTOM`}>
            Make it a custom order
          </Link>
          <Link className={buttonVariants({ variant: "outline" })} href={`/orders/${o.id}/edit?convert=RESERVED`}>
            Reserve a piece
          </Link>
          <span className="mx-2 hidden h-6 w-px bg-border sm:block" aria-hidden />
          {billInput}
          <Button variant="secondary" loading={moving} onClick={() => setStage("CONVERTED")}>
            Direct sale
          </Button>
        </div>
      )}
      {readOnly}
    </div>
  );
}

/** Once everything is received: moving one piece back undoes the step. */
function VendorStageUndo({ o }: { o: OrderDetail }) {
  const live = o.items.filter((i) => i.stage === "RECEIVED_QC");
  if (live.length !== 1) return null;
  return <ItemMoveButton it={live[0]} to="IN_MAKING" label="Undo: not received yet" variant="undo" />;
}

function ItemMoveButton({
  it,
  to,
  label,
  icon,
  variant = "primary",
}: {
  it: OrderItemDetail;
  to: ItemStage;
  label: string;
  icon?: ReactNode;
  variant?: "primary" | "secondary" | "undo";
}) {
  const act = useItemAction(it);
  return (
    <Button
      size="sm"
      variant={variant === "undo" ? "ghost" : variant}
      className={variant === "undo" ? "text-muted-foreground" : undefined}
      icon={variant === "undo" ? <Undo2 className="size-4" aria-hidden /> : icon}
      loading={act.isPending}
      onClick={() => act.mutate({ path: "stage", body: { stage: to } })}
    >
      {label}
    </Button>
  );
}

/** Custom orders while items are with vendors: one row per item, each with its own next move. */
function VendorTasks({
  o,
  edit,
  vendors,
  vendorsLoading,
  onReloadVendors,
}: {
  o: OrderDetail;
  edit: boolean;
  vendors: VendorSummary[];
  vendorsLoading: boolean;
  onReloadVendors: () => void;
}) {
  const live = o.items.filter((i) => i.stage !== "CANCELLED");
  const of = (s: ItemStage) => live.filter((i) => i.stage === s);
  const noVendor = of("BOOKED");
  const sent = of("SENT_TO_VENDOR");
  const making = of("IN_MAKING");
  const received = of("RECEIVED_QC");
  const orderAct = useOrderAction(o);
  const today = storeToday();
  // The headline step's buttons are the green ones; rows behind or ahead of it get quieter buttons.
  const lead: ItemStage | null = noVendor.length ? "BOOKED" : sent.length ? "SENT_TO_VENDOR" : making.length ? "IN_MAKING" : null;

  const head =
    live.length === 0 ? (
      <StepHead title="Add the items">This order has no items yet. Use “Add item” above.</StepHead>
    ) : noVendor.length ? (
      <StepHead
        title={
          noVendor.length === live.length
            ? "Choose a vendor"
            : `Choose a vendor for ${noVendor.length} more item${noVendor.length > 1 ? "s" : ""}`
        }
      >
        Pick who makes each piece and when it&apos;s due. Next, you&apos;ll send them the design on WhatsApp.
      </StepHead>
    ) : sent.length ? (
      <StepHead title="Send the design to the vendor">
        Share the photos and details on WhatsApp. When the vendor confirms, mark it started.
      </StepHead>
    ) : (
      <StepHead title="Waiting for the vendor">Check each piece when it arrives, then mark it received.</StepHead>
    );

  // Several items going to one vendor: one message for all of them.
  const byVendor = new Map<string, OrderItemDetail[]>();
  for (const it of sent) if (it.vendorId) byVendor.set(it.vendorId, [...(byVendor.get(it.vendorId) ?? []), it]);
  const groups = [...byVendor.values()].filter((g) => g.length > 1);

  return (
    <div className="space-y-4">
      {head}
      {edit && live.length > 0 && (
        <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
          {noVendor.map((it) => (
            <TaskRow key={it.id} it={it} status="No vendor yet" icon={<span className="size-2 rounded-full bg-amber-500" />}>
              <VendorPicker o={o} it={it} vendors={vendors} vendorsLoading={vendorsLoading} onReloadVendors={onReloadVendors} compact />
            </TaskRow>
          ))}
          {sent.map((it) => (
            <TaskRow
              key={it.id}
              it={it}
              icon={<Send className="size-3.5 text-primary" aria-hidden />}
              status={`Sent to ${it.vendor?.name ?? "vendor"} · due ${day(it.vendorDueDate)}`}
            >
              <SentActions o={o} it={it} lead={lead === "SENT_TO_VENDOR"} />
            </TaskRow>
          ))}
          {making.map((it) => {
            const late = isItemOverdue(it, today);
            return (
              <TaskRow
                key={it.id}
                it={it}
                icon={<Hammer className="size-3.5 text-muted-foreground" aria-hidden />}
                status={
                  <>
                    Making at {it.vendor?.name ?? "vendor"} · due {day(it.vendorDueDate)}{" "}
                    <span className={cn(late && "font-semibold text-destructive")}>({dueIn(it.vendorDueDate)})</span>
                  </>
                }
              >
                <ItemMoveButton
                  it={it}
                  to="RECEIVED_QC"
                  label="Received"
                  variant={lead === "IN_MAKING" ? "primary" : "secondary"}
                  icon={<PackageCheck className="size-4" aria-hidden />}
                />
              </TaskRow>
            );
          })}
          {received.map((it) => (
            <TaskRow
              key={it.id}
              it={it}
              muted
              icon={<Check className="size-3.5 text-primary" strokeWidth={3} aria-hidden />}
              status={`Received${it.receivedOn ? ` ${day(it.receivedOn)}` : ""} from ${it.vendor?.name ?? "the vendor"}`}
            />
          ))}
        </ul>
      )}
      {edit && (groups.length > 0 || making.length > 1 || sent.length > 1) && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">All at once:</span>
          {groups.map((g) => (
            <SendToVendor key={g[0].vendorId} o={o} items={g} label={`Send ${g.length} designs to ${g[0].vendor?.name}`} />
          ))}
          {sent.length > 1 && (
            <Button
              size="sm"
              variant="secondary"
              disabled={orderAct.isPending}
              onClick={() => orderAct.mutate({ path: "items/move", body: { from: ["SENT_TO_VENDOR"], to: "IN_MAKING" } })}
            >
              All {sent.length} started
            </Button>
          )}
          {making.length > 1 && (
            <Button
              size="sm"
              variant="secondary"
              disabled={orderAct.isPending}
              onClick={() => orderAct.mutate({ path: "items/move", body: { from: ["IN_MAKING"], to: "RECEIVED_QC" } })}
            >
              All {making.length} received
            </Button>
          )}
        </div>
      )}
      {!edit && <p className="text-sm text-muted-foreground">You can see this order; moving it needs the orders.edit permission.</p>}
    </div>
  );
}

function SentActions({ o, it, lead }: { o: OrderDetail; it: OrderItemDetail; lead: boolean }) {
  const v = useVendorSend(o, [it]);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button size="sm" variant="secondary" icon={<MessageCircle className="size-4" aria-hidden />} loading={v.preparing} onClick={v.send}>
        WhatsApp{v.photoCount ? ` + ${v.photoCount} photo${v.photoCount > 1 ? "s" : ""}` : ""}
      </Button>
      <ToGroupButton v={v} />
      <ItemMoveButton
        it={it}
        to="IN_MAKING"
        label="Vendor started"
        variant={lead ? "primary" : "secondary"}
        icon={<Hammer className="size-4" aria-hidden />}
      />
    </div>
  );
}

function TaskRow({
  it,
  status,
  icon,
  muted,
  children,
}: {
  it: OrderItemDetail;
  status: ReactNode;
  icon: ReactNode;
  muted?: boolean;
  children?: ReactNode;
}) {
  return (
    <li className={cn("flex flex-col gap-3 px-4 py-3 lg:flex-row lg:items-center lg:justify-between", muted && "bg-muted/30")}>
      <div className="min-w-0">
        <div className={cn("text-sm font-medium", muted && "text-muted-foreground")}>
          {it.itemNo}. {it.itemType ?? "Item"}
          {it.quantity > 1 && <span className="text-muted-foreground"> × {it.quantity}</span>}
        </div>
        <div className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
          <span className="grid size-4 place-items-center">{icon}</span>
          <span>{status}</span>
        </div>
      </div>
      {children && <div className="shrink-0">{children}</div>}
    </li>
  );
}
