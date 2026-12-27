"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronRight, Plus, Trash2, UserCheck } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Alert, Badge, Button, Card, Checkbox, Field, Input, SelectInput, Textarea } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import {
  addDays,
  cleanPhone,
  day,
  DEFAULT_ITEM_CATEGORY,
  DELIVERY_DAYS,
  HOLD_DEFAULT_DAYS,
  HOLD_MAX_DAYS,
  ITEM_CATEGORIES,
  ORDER_TYPES,
  storeToday,
  TYPE_LABEL,
} from "@/lib/orders";
import type { CustomerSuggestion, OrderDetail, OrderItemDetail, OrderType, SaveOrder } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useCan } from "@/providers/auth";
import { Combo, popupClass, popupItemClass } from "./combo";
import { PhotoPicker, uploadOrderPhoto } from "./photos";
import { type Recording, uploadVoiceNote, VoicePlayer, VoiceRecorder } from "./voice";
import { orderKey } from "./use-order";

// The Orders app's booking form (store_apps/apps/orders/src/components/order-form.tsx), for the portal. Booking needs
// orders.edit; changing the type of a booked order or its advance, and removing saved items, need orders.manage.

/** One item being entered or edited; `id` is set for items already saved. */
interface ItemDraft {
  key: string;
  id?: string;
  itemNo?: number;
  hasVendor: boolean;
  itemType: string;
  description: string;
  category: string;
  approxWeightG: string;
  size: string;
  quantity: string;
  stones: string;
  changesFromImage: string;
  vendorNotes: string;
  tagNo: string;
  files: File[];
}

const newKey = () => Math.random().toString(36).slice(2);
const draftFrom = (it: OrderItemDetail): ItemDraft => ({
  key: it.id,
  id: it.id,
  itemNo: it.itemNo,
  hasVendor: !!it.vendorId,
  itemType: it.itemType ?? "",
  description: it.description ?? "",
  category: it.category ?? DEFAULT_ITEM_CATEGORY,
  approxWeightG: it.approxWeightG?.toString() ?? "",
  size: it.size ?? "",
  quantity: String(it.quantity),
  stones: it.stones ?? "",
  changesFromImage: it.changesFromImage ?? "",
  vendorNotes: it.vendorNotes ?? "",
  tagNo: it.tagNo ?? "",
  files: [],
});
/** An item nothing was typed into (Change request, Dec 2026: left out when voice notes carry the details). */
const isBlankItem = (it: ItemDraft) =>
  !it.id &&
  !it.files.length &&
  ![it.itemType, it.description, it.approxWeightG, it.size, it.stones, it.changesFromImage, it.vendorNotes, it.tagNo].some((v) => v.trim());

const blankItem = (category = DEFAULT_ITEM_CATEGORY): ItemDraft => ({
  key: newKey(),
  hasVendor: false,
  itemType: "",
  description: "",
  category,
  approxWeightG: "",
  size: "",
  quantity: "1",
  stones: "",
  changesFromImage: "",
  vendorNotes: "",
  tagNo: "",
  files: [],
});

/** What happens to the details when an order changes type (the backend does it; this says so before saving). */
function typeChangeNote(from: OrderType, to: OrderType, itemCount: number) {
  const head = `Changing ${TYPE_LABEL[from]} → ${TYPE_LABEL[to]}. Order no., customer, dates, advance, rate, event and notes stay.`;
  if (to === "ADVANCE")
    return itemCount
      ? `${head} The ${itemCount} item(s) are removed and their details copied into the internal notes; their photos stay on the order.`
      : head;
  if (from === "ADVANCE") return `${head} Add the item(s) below.`;
  if (to === "RESERVED")
    return `${head} Enter the tag no. of each piece. "Changes from the photo" and "Notes for vendor" move into the internal notes. Vendors are removed and their links stop working.`;
  return `${head} Pieces become items to send to vendors; give them vendors on the order page after saving.`;
}

const num = (s: string) => (s.trim() === "" ? null : Number(s));

export function OrderForm({
  existing,
  convertTo,
  addItem,
  orderNo,
}: {
  existing?: OrderDetail;
  convertTo?: OrderType;
  addItem?: boolean;
  orderNo?: string;
}) {
  const router = useRouter();
  const qc = useQueryClient();
  const can = useCan();
  const manager = can("orders.manage");
  const editing = !!existing;
  const [type, setType] = useState<OrderType | null>(convertTo ?? existing?.type ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; existingId?: string } | null>(null);

  const bookedOn = existing?.bookedOn ?? storeToday();
  const [f, setF] = useState({
    magnaOrderNo: existing?.magnaOrderNo ?? orderNo ?? "",
    phone: existing?.customer.phone ?? "",
    name: existing?.customer.name ?? "",
    internalNotes: existing?.internalNotes ?? "",
    rateFixed: existing?.rateFixed ?? false,
    rate: existing?.rate?.toString() ?? "",
    advanceAmount: existing && existing.advanceAmount ? String(existing.advanceAmount) : "",
    bookedOn,
    promisedDate: existing ? (existing.promisedDate ?? "") : addDays(bookedOn, DELIVERY_DAYS),
    priority: existing?.priority ?? false,
    holdUntil: existing?.holdUntil ?? addDays(bookedOn, HOLD_DEFAULT_DAYS),
    event: existing?.event ?? "",
  });
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((p) => ({ ...p, [k]: v }));
  const [receipts, setReceipts] = useState<File[]>([]);
  /** Voice notes recorded while booking (Change request, Dec 2026): saved with the order, like the photos. */
  const [voices, setVoices] = useState<Recording[]>([]);
  /** With voice notes (new or already on the order) only the Magna order no. is needed: the rest can follow. */
  const detailsLater = voices.length > 0 || (existing?.voiceNotes?.length ?? 0) > 0;
  const [returning, setReturning] = useState<CustomerSuggestion | null>(null);

  const [items, setItems] = useState<ItemDraft[]>(() => {
    // Every saved item is sent back: one left out of the form would be removed.
    const saved = [...(existing?.items ?? [])].sort((a, b) => a.itemNo - b.itemNo).map(draftFrom);
    if (!saved.length) return [blankItem()];
    return addItem ? [...saved, blankItem(saved[saved.length - 1].category)] : saved;
  });
  const setItem = (key: string, patch: Partial<ItemDraft>) =>
    setItems((list) => list.map((it) => (it.key === key ? { ...it, ...patch } : it)));
  const removeItem = (it: ItemDraft) => {
    if (it.hasVendor && !window.confirm("This item is with a vendor. Remove it from the order? Its vendor link stops working.")) return;
    setItems((list) => list.filter((x) => x.key !== it.key));
  };

  const itemTypes = useQuery({
    queryKey: ["orders", "item-types"],
    queryFn: () => api.get<string[]>("/orders/item-types"),
    staleTime: 300_000,
  });
  const designs = useQuery({ queryKey: ["orders", "designs"], queryFn: () => api.get<string[]>("/orders/designs"), staleTime: 300_000 });
  /** A new item type is saved straight away, so it's there next time even if this form is left. */
  const addItemType = (name: string) => {
    api
      .post<string[]>("/orders/item-types", { name })
      .then((list) => qc.setQueryData(["orders", "item-types"], list))
      .catch(() => toast.error(`Could not save the item type “${name}”`));
  };

  /** Changing the booked date moves the default delivery and hold dates with it, unless they were changed by hand. */
  const setBookedOn = (v: string) =>
    setF((p) => ({
      ...p,
      bookedOn: v,
      promisedDate: p.promisedDate === addDays(p.bookedOn, DELIVERY_DAYS) ? addDays(v, DELIVERY_DAYS) : p.promisedDate,
      holdUntil: p.holdUntil === addDays(p.bookedOn, HOLD_DEFAULT_DAYS) ? addDays(v, HOLD_DEFAULT_DAYS) : p.holdUntil,
    }));

  // Step 1 of a new order: what kind.
  if (!type) {
    return (
      <div className="grid gap-3 md:grid-cols-3">
        {ORDER_TYPES.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setType(t.key)}
            className="rounded-xl border border-border bg-card p-5 text-left transition-colors hover:border-primary"
          >
            <div className="flex items-center justify-between text-lg font-semibold text-primary">
              {t.label} <ChevronRight className="size-5" aria-hidden />
            </div>
            <div className="text-sm text-muted-foreground">{t.hint}</div>
          </button>
        ))}
      </div>
    );
  }

  const current: OrderType = type;
  const isCustom = type === "CUSTOM";
  const isReserved = type === "RESERVED";
  const isAdvance = type === "ADVANCE";
  const holdMax = addDays(f.bookedOn, HOLD_MAX_DAYS);
  // Advance changes need a manager (except while booking).
  const advanceLocked = editing && !manager;
  // Item numbers as they will be saved: saved items keep theirs, new ones follow the highest.
  let lastNo = Math.max(0, ...items.map((x) => x.itemNo ?? 0));
  const numbers = items.map((x) => x.itemNo ?? ++lastNo);
  // Type: managers may change it; anyone may turn an advance into a custom or reserved order.
  const canChangeType = editing && (manager || existing!.type === "ADVANCE");

  const changeType = (t: OrderType) => {
    if (t === type) return;
    const atVendor = (existing?.items ?? []).filter((it) => it.vendorId).length;
    if (
      t !== "CUSTOM" &&
      existing?.type === "CUSTOM" &&
      atVendor &&
      !window.confirm(
        `${atVendor} item(s) are with vendors. Changing to ${TYPE_LABEL[t]} removes their vendors and their links stop working. Carry on?`,
      )
    )
      return;
    setType(t);
    if (t !== "ADVANCE" && items.length === 0) setItems([blankItem()]);
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const phone = cleanPhone(f.phone);
    if (phone && phone.length !== 10) return setError({ message: "The phone number needs 10 digits, or leave it empty." });
    if (!f.magnaOrderNo.trim()) return setError({ message: "Enter the Magna order no." });
    if (!detailsLater && f.rateFixed && !(Number(f.rate) > 0)) return setError({ message: "Enter the fixed rate." });
    if (isReserved && f.holdUntil > holdMax)
      return setError({ message: `A piece can be held at most ${HOLD_MAX_DAYS} days from booking (until ${day(holdMax)}).` });
    if (!detailsLater && !isAdvance && items.length === 0) return setError({ message: "Add at least one item." });
    if (!detailsLater && isCustom && items.some((it) => !it.itemType.trim()))
      return setError({ message: "Choose the item type of every item." });
    if (!detailsLater && isReserved && items.some((it) => !it.tagNo.trim()))
      return setError({ message: "Enter the tag / barcode no. of every piece." });
    if ((isAdvance || f.advanceAmount) && Number.isNaN(Number(f.advanceAmount || 0)))
      return setError({ message: "The advance must be a number." });

    const sentItems = detailsLater ? items.filter((it) => !isBlankItem(it)) : items;
    const body: SaveOrder = {
      magnaOrderNo: f.magnaOrderNo.trim(),
      type: current,
      customerPhone: phone || null,
      customerName: f.name.trim() || null,
      event: f.event.trim() || null,
      bookedOn: f.bookedOn,
      promisedDate: f.promisedDate || null,
      holdUntil: isReserved ? f.holdUntil : null,
      advanceAmount: Number(f.advanceAmount || 0),
      rateFixed: f.rateFixed && (!detailsLater || Number(f.rate) > 0),
      rate: f.rateFixed && Number(f.rate) > 0 ? Number(f.rate) : null,
      priority: isCustom && f.priority,
      internalNotes: f.internalNotes.trim() || null,
      ...(!editing && voices.length ? { withVoiceNotes: true } : {}),
      items: isAdvance
        ? []
        : sentItems.map((it) => ({
            ...(it.id ? { id: it.id } : {}),
            itemType: it.itemType.trim() || null,
            description: it.description.trim() || null,
            category: it.category,
            approxWeightG: num(it.approxWeightG),
            size: it.size.trim() || null,
            quantity: Number(it.quantity) || 1,
            stones: it.stones.trim() || null,
            changesFromImage: isCustom ? it.changesFromImage.trim() || null : null,
            vendorNotes: isCustom ? it.vendorNotes.trim() || null : null,
            tagNo: it.tagNo.trim() || null,
          })),
    };

    setBusy(true);
    let saved: OrderDetail;
    try {
      saved = editing ? await api.put<OrderDetail>(`/orders/${existing!.id}`, body) : await api.post<OrderDetail>("/orders", body);
    } catch (err) {
      setBusy(false);
      if (err instanceof ApiError && err.code === "ORDER_EXISTS") {
        return setError({ message: err.message, existingId: (err.details as { id?: string } | undefined)?.id });
      }
      return setError({ message: err instanceof Error ? err.message : "Could not save the order" });
    }

    // Photos go up after the order is saved; a failed photo doesn't undo the order.
    const savedItems = [...saved.items].sort((a, b) => a.itemNo - b.itemNo);
    const knownIds = new Set(existing?.items.map((i) => i.id) ?? []);
    const newSaved = savedItems.filter((i) => !knownIds.has(i.id));
    const uploads: Promise<unknown>[] = [];
    let newIdx = 0;
    if (!isAdvance) {
      for (const it of sentItems) {
        const itemId = it.id ?? newSaved[newIdx++]?.id;
        for (const file of it.files) if (itemId) uploads.push(uploadOrderPhoto(saved.id, file, { itemId }));
      }
    }
    for (const file of receipts) uploads.push(uploadOrderPhoto(saved.id, file, { kind: "RECEIPT" }));
    const results = await Promise.allSettled(uploads);
    const failed = results.filter((r) => r.status === "rejected").length;
    const voiceResults = await Promise.allSettled(voices.map((v) => uploadVoiceNote(saved.id, v)));
    const voiceFailed = voiceResults.filter((r) => r.status === "rejected").length;
    if (failed) toast.error(`The order is saved, but ${failed} photo(s) did not upload. Add them again on the order page.`);
    if (voiceFailed)
      toast.error(`The order is saved, but ${voiceFailed} voice note(s) did not upload. Record them again on the order page.`);
    else toast.success(editing ? "Order saved" : `Order #${saved.magnaOrderNo} booked`);
    qc.invalidateQueries({ queryKey: ["orders"] });
    qc.invalidateQueries({ queryKey: orderKey(saved.id) });
    router.replace(`/orders/${saved.id}`);
  }

  return (
    <form onSubmit={submit} noValidate={detailsLater} className="space-y-10">
      {editing ? (
        canChangeType && (
          <Card boxed>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-medium text-muted-foreground">Order type</span>
              <div className="flex rounded-lg border border-border p-0.5 text-sm">
                {ORDER_TYPES.filter((t) => manager || t.key !== "ADVANCE" || existing!.type === "ADVANCE").map((t) => (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => changeType(t.key)}
                    className={cn("rounded-md px-3 py-2", type === t.key ? "bg-primary text-primary-foreground" : "hover:bg-muted")}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>
            {existing!.type !== type && (
              <div className="mt-3">
                <Alert tone="warning">{typeChangeNote(existing!.type, type, existing!.items.length)}</Alert>
              </div>
            )}
          </Card>
        )
      ) : (
        <div className="flex items-center gap-2 text-sm">
          <Badge tone="gold">{TYPE_LABEL[type]}</Badge>
          <button type="button" className="text-primary underline" onClick={() => setType(null)}>
            change type
          </button>
        </div>
      )}

      {!editing && (
        <Card title="Voice notes">
          <div className="space-y-2">
            <p className="text-sm text-muted-foreground">
              Say what the customer wants: up to 5 minutes each, as many as you need. Shop only, never sent to vendors.
            </p>
            {voices.map((v, i) => (
              <VoicePlayer
                key={i}
                src={v.blob}
                durationMs={v.durationMs}
                label={`Voice note ${i + 1} · saved with the order`}
                onDelete={() => setVoices((all) => all.filter((x) => x !== v))}
              />
            ))}
            {voices.length > 0 && (
              <Alert tone="info">With a voice note, only the Magna order no. is needed now. Fill in the rest later from the order.</Alert>
            )}
            <VoiceRecorder
              onRecorded={(r) => setVoices((all) => [...all, r])}
              label={voices.length ? "Record another" : "Record voice note"}
            />
          </div>
        </Card>
      )}

      <Card title="Order and customer">
        <div className="grid gap-3 md:grid-cols-3">
          <Field label="Magna order no." required>
            <Input required value={f.magnaOrderNo} onChange={(e) => set("magnaOrderNo", e.target.value)} autoComplete="off" />
          </Field>
          <CustomerFields
            phone={f.phone}
            name={f.name}
            returning={returning}
            onPhone={(v) => {
              set("phone", v);
              setReturning(null);
            }}
            onName={(v) => set("name", v)}
            onPick={(c) => {
              setReturning(c);
              setF((p) => ({ ...p, phone: c.mobile, name: c.name }));
            }}
          />
          {isAdvance && (
            <Field label="Advance (₹)" required hint={advanceLocked ? "Only a manager can change the advance" : undefined}>
              <Input
                inputMode="decimal"
                required
                disabled={advanceLocked}
                value={f.advanceAmount}
                onChange={(e) => set("advanceAmount", e.target.value.replace(/[^\d.]/g, ""))}
              />
            </Field>
          )}
          <div className="space-y-1.5 md:col-span-3">
            <span className="text-sm font-medium text-muted-foreground">Order receipt photo (optional)</span>
            <div className="flex flex-wrap items-center gap-2">
              <PhotoPicker label="Receipt photo" onFiles={(fs) => setReceipts((l) => [...l, ...fs])} />
              {receipts.length > 0 && (
                <span className="text-xs text-muted-foreground">
                  {receipts.length} photo(s) upload when you save.{" "}
                  <button type="button" className="underline" onClick={() => setReceipts([])}>
                    Clear
                  </button>
                </span>
              )}
            </div>
          </div>
        </div>
      </Card>

      <Collapsible
        title="Order details"
        summary={[
          f.event,
          `Booked ${day(f.bookedOn)}`,
          !isAdvance && Number(f.advanceAmount) > 0 && `Advance ₹${f.advanceAmount}`,
          f.promisedDate && `Delivery ${day(f.promisedDate)}`,
          isReserved && `Hold till ${day(f.holdUntil)}`,
          f.rateFixed && `Rate ₹${f.rate}/g`,
          f.priority && isCustom && "Priority",
        ]
          .filter(Boolean)
          .join(" · ")}
      >
        <Field label="Event">
          <Input placeholder="Wedding, naming ceremony, gruhapravesha…" value={f.event} onChange={(e) => set("event", e.target.value)} />
        </Field>
        <Field label="Booked on" required>
          <Input type="date" required value={f.bookedOn} onChange={(e) => setBookedOn(e.target.value)} />
        </Field>
        {!isAdvance && (
          <Field label="Advance (₹)" hint={advanceLocked ? "Only a manager can change the advance" : undefined}>
            <Input
              inputMode="decimal"
              disabled={advanceLocked}
              value={f.advanceAmount}
              onChange={(e) => set("advanceAmount", e.target.value.replace(/[^\d.]/g, ""))}
            />
          </Field>
        )}
        <Field label="Delivery date" hint={`Usually ${DELIVERY_DAYS} days after booking`}>
          <Input type="date" min={f.bookedOn} value={f.promisedDate} onChange={(e) => set("promisedDate", e.target.value)} />
        </Field>
        {isReserved && (
          <Field label="Hold until" required hint={`At most ${HOLD_MAX_DAYS} days from booking`}>
            <Input
              type="date"
              required
              min={f.bookedOn}
              max={holdMax}
              value={f.holdUntil}
              onChange={(e) => set("holdUntil", e.target.value)}
            />
          </Field>
        )}
        <div className="flex items-end">
          <Checkbox label="Rate fixed" checked={f.rateFixed} onCheckedChange={(v) => set("rateFixed", v)} />
        </div>
        {f.rateFixed && (
          <Field label="Rate (₹ per gram)" required>
            <Input inputMode="decimal" required value={f.rate} onChange={(e) => set("rate", e.target.value.replace(/[^\d.]/g, ""))} />
          </Field>
        )}
        {isCustom && (
          <div className="flex items-end">
            <Checkbox label="Priority / urgent" checked={f.priority} onCheckedChange={(v) => set("priority", v)} />
          </div>
        )}
      </Collapsible>

      {!isAdvance &&
        items.map((it, idx) => (
          <Card
            boxed
            key={it.key}
            title={`${isReserved ? "Reserved piece" : "Item"} ${numbers[idx]}${items.length > 1 ? ` of ${items.length}` : ""}`}
            actions={
              items.length > 1 &&
              (manager || !it.id) && (
                <Button variant="ghost" size="sm" icon={<Trash2 className="size-4" aria-hidden />} onClick={() => removeItem(it)}>
                  Remove
                </Button>
              )
            }
          >
            <div className="grid gap-3 md:grid-cols-3">
              <Field label="Item type" required={isCustom}>
                <Combo
                  label="Item type"
                  mode="pick"
                  required={isCustom}
                  value={it.itemType}
                  onChange={(v) => setItem(it.key, { itemType: v })}
                  options={itemTypes.data ?? []}
                  onAdd={addItemType}
                />
              </Field>
              <Field label={isCustom ? "Design / style" : "Description"}>
                <Combo
                  label={isCustom ? "Design / style" : "Description"}
                  mode="suggest"
                  value={it.description}
                  onChange={(v) => setItem(it.key, { description: v })}
                  options={designs.data ?? []}
                  placeholder={isCustom ? "Rope chain, nakshi, Lakshmi kasu…" : "Lakshmi haram, ruby stones…"}
                />
              </Field>
              <Field label="Category">
                <SelectInput
                  value={it.category}
                  onValueChange={(v) => setItem(it.key, { category: v })}
                  options={ITEM_CATEGORIES.map((c) => ({ value: c, label: c }))}
                />
              </Field>
              {isReserved && (
                <Field label="Tag / barcode no." required>
                  <Input required value={it.tagNo} onChange={(e) => setItem(it.key, { tagNo: e.target.value })} autoComplete="off" />
                </Field>
              )}
              <div className={cn("space-y-1.5", isReserved ? "md:col-span-2" : "md:col-span-3")}>
                <span className="text-sm font-medium text-muted-foreground">
                  {it.id ? "Add more photos" : isCustom ? "Design photos" : "Photo of the piece"}
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <PhotoPicker label="Add photos" onFiles={(fs) => setItem(it.key, { files: [...it.files, ...fs] })} />
                  {it.files.length > 0 && (
                    <span className="text-xs text-muted-foreground">
                      {it.files.length} photo(s) upload when you save.{" "}
                      <button type="button" className="underline" onClick={() => setItem(it.key, { files: [] })}>
                        Clear
                      </button>
                    </span>
                  )}
                </div>
              </div>
              <Collapsible
                inner
                title="More item details"
                summary={[
                  it.approxWeightG && `${it.approxWeightG} g`,
                  it.size && `size ${it.size}`,
                  isCustom && Number(it.quantity) > 1 && `qty ${it.quantity}`,
                  it.stones && "stones",
                  isCustom && it.changesFromImage && "changes",
                  isCustom && it.vendorNotes && "vendor notes",
                ]
                  .filter(Boolean)
                  .join(" · ")}
              >
                <Field label={isCustom ? "Approx. weight (g)" : "Weight at reservation (g)"}>
                  <Input
                    inputMode="decimal"
                    value={it.approxWeightG}
                    onChange={(e) => setItem(it.key, { approxWeightG: e.target.value.replace(/[^\d.]/g, "") })}
                  />
                </Field>
                <Field label="Size / length">
                  <Input
                    placeholder="24 inch, 2.6 bangle, ring 14…"
                    value={it.size}
                    onChange={(e) => setItem(it.key, { size: e.target.value })}
                  />
                </Field>
                {isCustom && (
                  <Field label="Quantity">
                    <Input
                      inputMode="numeric"
                      value={it.quantity}
                      onChange={(e) => setItem(it.key, { quantity: e.target.value.replace(/\D/g, "") })}
                    />
                  </Field>
                )}
                <Field label="Stones" className="md:col-span-3">
                  <Input
                    placeholder="12 ruby, 1 emerald centre, CZ…"
                    value={it.stones}
                    onChange={(e) => setItem(it.key, { stones: e.target.value })}
                  />
                </Field>
                {isCustom && (
                  <>
                    <Field label="Changes from the photo" className="md:col-span-3">
                      <Textarea
                        placeholder="What should differ from the photo: longer, no stones, matte finish…"
                        value={it.changesFromImage}
                        onChange={(e) => setItem(it.key, { changesFromImage: e.target.value })}
                      />
                    </Field>
                    <Field label="Notes for the vendor" hint="Shown on this item's vendor link" className="md:col-span-3">
                      <Textarea
                        placeholder="Hook type, finish, anything else the vendor must know"
                        value={it.vendorNotes}
                        onChange={(e) => setItem(it.key, { vendorNotes: e.target.value })}
                      />
                    </Field>
                  </>
                )}
              </Collapsible>
            </div>
          </Card>
        ))}

      {!isAdvance && (
        <Button
          variant="secondary"
          className="w-full border-dashed"
          icon={<Plus className="size-4" aria-hidden />}
          onClick={() => setItems((l) => [...l, blankItem(l[l.length - 1]?.category)])}
        >
          Add item
        </Button>
      )}

      <Card title="Notes">
        <Field
          label="Internal notes"
          hint={
            voices.length
              ? `For the shop only: never shown to vendors. ${voices.length} voice note(s) recorded above go here too.`
              : "For the shop only: never shown to vendors"
          }
        >
          <Textarea
            placeholder={
              isAdvance ? "What the customer is thinking of buying, follow-up notes" : "Customer requests, payment talk, reminders"
            }
            value={f.internalNotes}
            onChange={(e) => set("internalNotes", e.target.value)}
          />
        </Field>
      </Card>

      {error && (
        <Alert tone="danger">
          {error.message}
          {error.existingId && (
            <>
              {" "}
              <Link href={`/orders/${error.existingId}`} className="font-medium underline">
                Open that order
              </Link>
            </>
          )}
        </Alert>
      )}
      <div className="flex gap-2">
        <Button type="submit" className="flex-1 md:flex-none" loading={busy}>
          {convertTo
            ? `Convert to ${TYPE_LABEL[convertTo]}`
            : editing
              ? "Save changes"
              : `Book ${TYPE_LABEL[type].toLowerCase()} order${!isAdvance && items.length > 1 ? ` (${items.length} items)` : ""}`}
        </Button>
        <Button variant="ghost" onClick={() => router.back()}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

/** Starts closed; opens by itself when a required field inside is left empty on save. */
function Collapsible({ title, summary, inner, children }: { title: string; summary?: string; inner?: boolean; children: React.ReactNode }) {
  return (
    <details
      className={cn("group", inner ? "rounded-lg border border-border md:col-span-3" : "rounded-xl border border-border bg-card")}
      onInvalidCapture={(e) => {
        e.currentTarget.open = true;
      }}
    >
      <summary
        className={cn(
          "flex cursor-pointer list-none items-center gap-2 [&::-webkit-details-marker]:hidden",
          inner ? "px-3 py-2.5 text-sm" : "p-4",
        )}
      >
        <ChevronRight className="size-4 text-muted-foreground transition-transform group-open:rotate-90" aria-hidden />
        <span className={inner ? "font-medium" : "font-semibold"}>{title}</span>
        {summary && <span className="min-w-0 truncate text-xs text-muted-foreground group-open:hidden">{summary}</span>}
      </summary>
      <div className={cn("grid gap-3 md:grid-cols-3", inner ? "px-3 pb-3" : "px-4 pb-4")}>{children}</div>
    </details>
  );
}

/**
 * Phone and name, with the shop's existing customers offered as you type either: picking one links the order to that
 * customer in the CMS. A new phone with a name adds the customer when the order is saved.
 */
function CustomerFields({
  phone,
  name,
  returning,
  onPhone,
  onName,
  onPick,
}: {
  phone: string;
  name: string;
  returning: CustomerSuggestion | null;
  onPhone: (v: string) => void;
  onName: (v: string) => void;
  onPick: (c: CustomerSuggestion) => void;
}) {
  const [focus, setFocus] = useState<"phone" | "name" | null>(null);
  const [term, setTerm] = useState("");
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const raw = focus === "phone" ? phone.replace(/\D/g, "") : focus === "name" ? name.trim() : "";
    const ok = focus === "phone" ? raw.length >= 3 : raw.length >= 2;
    const t = window.setTimeout(() => setTerm(ok ? raw : ""), 250);
    return () => window.clearTimeout(t);
  }, [focus, phone, name]);
  const suggest = useQuery({
    queryKey: ["orders", "customer-suggest", term],
    queryFn: () => api.get<CustomerSuggestion[]>("/orders/customer-suggest", { q: term }),
    enabled: !!term && !returning,
    staleTime: 30_000,
  });
  const list = !returning && focus && term && suggest.data?.length ? suggest.data : [];

  // A full number that is exactly one customer's: say so.
  const exact = suggest.data?.find((c) => c.mobile === cleanPhone(phone));
  const linked = returning ?? (exact && exact.name === name ? exact : null);

  return (
    <div
      ref={box}
      className="relative grid gap-3 md:col-span-2 md:grid-cols-2"
      onBlur={(e) => !box.current?.contains(e.relatedTarget as Node) && setFocus(null)}
    >
      <Field label="Customer phone" hint={linked ? undefined : "Type a few digits to find an existing customer"}>
        <Input
          inputMode="tel"
          autoComplete="off"
          value={phone}
          onFocus={() => setFocus("phone")}
          onChange={(e) => onPhone(e.target.value)}
        />
      </Field>
      <Field label="Customer name">
        <Input autoComplete="off" value={name} onFocus={() => setFocus("name")} onChange={(e) => onName(e.target.value)} />
      </Field>
      {linked && (
        <p className="-mt-1 flex items-center gap-1.5 text-xs text-muted-foreground md:col-span-2">
          <UserCheck className="size-3.5 text-primary" aria-hidden /> Existing customer{linked.city ? ` from ${linked.city}` : ""}: the
          order shows on their CMS page.
        </p>
      )}
      {list.length > 0 && (
        <ul className={cn(popupClass, "absolute! top-[3.9rem] w-full md:col-span-2")} role="listbox" aria-label="Existing customers">
          {list.map((c) => (
            <li key={c.id} role="option" aria-selected={false}>
              <button
                type="button"
                className={cn(popupItemClass, "cursor-pointer justify-between gap-3 py-2 hover:bg-foreground/10")}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onPick(c);
                  setFocus(null);
                }}
              >
                <span className="min-w-0 truncate font-medium">{c.name}</span>
                <span className="tabular shrink-0 text-xs text-muted-foreground">
                  {c.mobile}
                  {c.city ? ` · ${c.city}` : ""}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
