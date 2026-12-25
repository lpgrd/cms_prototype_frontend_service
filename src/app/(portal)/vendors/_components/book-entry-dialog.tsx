"use client";

import { Alert, Button, Checkbox, Field, Input, Modal, SelectInput, Textarea } from "@/components/ui";
import { api } from "@/lib/api";
import { storeToday as todayYmd } from "@/lib/orders";
import { cn } from "@/lib/utils";
import { useMutation } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { ReceiptField } from "./receipts";
import {
  atTouch,
  BOOK_KINDS,
  type Draft,
  effectOf,
  eps,
  fineOf,
  grams,
  inOutThings,
  KEYS,
  metalDef,
  minus,
  owes,
  plus,
  qty,
  r2,
  signed,
  toneClass,
  touchLabel,
  uploadReceipt,
  vendorMetals,
  vendorTouch,
  parseTouch,
} from "@/lib/vendor-book";
import type { Balances, BookEntry, BookKind, BookPhoto, Direction, Metal, Vendor } from "@/lib/types";

type TouchPick = "999" | "vendor" | "other";
type Line = { weight: string; pick: TouchPick; other: string; inBook: boolean };
type Side = "we" | "they";

const toNum = (s: string) => {
  const t = s.trim().replace(/,/g, "");
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : NaN;
};
const str = (v: number | null | undefined) => (v === null || v === undefined ? "" : String(v));
const decimal = (s: string) => s.replace(/[^\d.]/g, "");

/** A row of mutually exclusive choices. */
function Segmented<T extends string>({
  value,
  onChange,
  options,
  label,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string }[];
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="grid auto-cols-fr grid-flow-col gap-1 rounded-lg bg-muted p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "rounded-md px-2 py-1.5 text-sm font-medium transition-colors",
            value === o.value ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** A small toggle pill. */
function Chip({ on, onClick, children, label }: { on: boolean; onClick: () => void; children: React.ReactNode; label?: string }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={label}
      onClick={onClick}
      className={cn(
        "inline-flex h-8 items-center gap-1 rounded-full border px-3 text-sm font-medium transition-colors",
        on ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background text-foreground hover:bg-muted",
      )}
    >
      {children}
    </button>
  );
}

/**
 * One form for every vendor book entry: Received / Given / Convert / Adjust. `balance` is the vendor's balances now
 * (with `existing` in them when editing); the form shows what they will be after saving.
 */
export function BookEntryDialog({
  vendor,
  balance,
  existing,
  initialKind = "IN",
  onClose,
  onSaved,
}: {
  vendor: Vendor;
  balance: Balances;
  existing?: BookEntry;
  /** A new entry's type to start with. */
  initialKind?: BookKind;
  onClose: () => void;
  onSaved: () => void;
}) {
  const base = useMemo(
    () =>
      existing
        ? minus(balance, {
            gold: existing.goldEffect,
            silver: existing.silverEffect,
            diamond: existing.diamondEffect,
            money: existing.moneyEffect,
          })
        : balance,
    [balance, existing],
  );
  const metals = vendorMetals(vendor, base);
  const io = existing && (existing.kind === "IN" || existing.kind === "OUT") ? existing : null;

  const [kind, setKind] = useState<BookKind>(existing?.kind ?? initialKind);
  const [date, setDate] = useState(existing?.entryDate ?? todayYmd());

  // Received / Given: one line per metal.
  const lineFor = (m: "gold" | "silver"): Line => {
    const vt = vendorTouch(vendor, m);
    const w = io?.[`${m}WeightG`];
    const t = io?.[`${m}Touch`] ?? vt ?? 100;
    const pick: TouchPick = t === 100 ? "999" : t === vt ? "vendor" : "other";
    return { weight: str(w), pick, other: pick === "other" ? String(t) : "", inBook: io ? io[`${m}In`] : true };
  };
  const [gold, setGold] = useState<Line>(() => lineFor("gold"));
  const [silver, setSilver] = useState<Line>(() => lineFor("silver"));
  const [diamond, setDiamond] = useState({ ct: str(io?.diamondCt), inBook: io ? io.diamondIn : true });
  const [amount, setAmount] = useState(str(io?.amount));
  const [moneyIn, setMoneyIn] = useState(io ? io.moneyIn : true);
  const lines = { gold: [gold, setGold], silver: [silver, setSilver] } as const;

  // Convert
  const cv = existing?.kind === "CONVERT" ? existing : null;
  const [cMetal, setCMetal] = useState<Metal>(cv?.metal ?? metals[0]?.key ?? "gold");
  const [direction, setDirection] = useState<Direction>(cv?.direction ?? "TO_MONEY");
  const [cQty, setCQty] = useState(
    cv?.metal ? str(cv.metal === "gold" ? cv.goldFineG : cv.metal === "silver" ? cv.silverFineG : cv.diamondCt) : "",
  );
  const [rate, setRate] = useState(str(cv?.rate));
  const [cAmount, setCAmount] = useState(str(cv?.amount));
  const [amountTyped, setAmountTyped] = useState(!!cv);

  // Adjust: what each balance should be (starts at what it is).
  const [target, setTarget] = useState<Record<keyof Balances, { v: string; side: Side }>>(
    () =>
      Object.fromEntries(
        KEYS.map((k) => {
          const now = balance[k];
          return [k, { v: Math.abs(now) < eps(k) ? "" : String(Math.abs(now)), side: now < 0 ? "they" : "we" }];
        }),
      ) as Record<keyof Balances, { v: string; side: Side }>,
  );
  const setTgt = (k: keyof Balances, p: Partial<{ v: string; side: Side }>) => setTarget((t) => ({ ...t, [k]: { ...t[k], ...p } }));

  const [isBill, setIsBill] = useState(existing?.isBill ?? false);
  const [billNo, setBillNo] = useState(existing?.billNo ?? "");
  const [note, setNote] = useState(existing?.note ?? "");
  const [photos, setPhotos] = useState<BookPhoto[]>(existing?.photos ?? []);
  const [uploading, setUploading] = useState(0);
  const [problem, setProblem] = useState("");

  // Convert: the amount follows quantity × rate until typed over.
  const autoAmount = (() => {
    const q = toNum(cQty);
    const r = toNum(rate);
    return q && r ? String(r2(q * r)) : "";
  })();
  const convertAmount = amountTyped ? cAmount : autoAmount;

  const touchOf = (m: "gold" | "silver") => {
    const l = lines[m][0];
    return l.pick === "999" ? 100 : l.pick === "vendor" ? (vendorTouch(vendor, m) ?? 100) : parseTouch(l.other);
  };

  const draft: Draft = {
    kind,
    gold: { weight: toNum(gold.weight), touch: touchOf("gold"), inBook: gold.inBook },
    silver: { weight: toNum(silver.weight), touch: touchOf("silver"), inBook: silver.inBook },
    diamond: { ct: toNum(diamond.ct), inBook: diamond.inBook },
    amount: toNum(amount),
    moneyIn,
    convert: {
      metal: cMetal,
      direction,
      quantity: toNum(cQty),
      rate: toNum(rate),
      amount: toNum(convertAmount),
      side: cv && cv.metal === cMetal && cv.direction === direction ? cv.side : null,
    },
    set: Object.fromEntries(KEYS.map((k) => [k, (toNum(target[k].v) || 0) * (target[k].side === "we" ? 1 : -1)])) as unknown as Balances,
  };
  // Adjust leaves balances not shown as they are.
  const shownKeys: (keyof Balances)[] = [...metals.map((m) => m.key), "money"];
  if (kind === "ADJUST") for (const k of KEYS) if (!shownKeys.includes(k)) draft.set[k] = base[k];

  const bad = (v: number | null) => v !== null && (Number.isNaN(v) || v <= 0);
  const things = kind === "IN" || kind === "OUT" ? inOutThings(draft, metals) : [];
  const effect = effectOf(draft, base, metals);
  const after = plus(base, effect);
  const changes = KEYS.some((k) => Math.abs(effect[k]) >= eps(k));

  const addFiles = async (files: File[]) => {
    setUploading((n) => n + files.length);
    const results = await Promise.allSettled(files.map((f) => uploadReceipt(vendor.id, f)));
    setUploading((n) => n - files.length);
    const ok = results.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
    setPhotos((p) => [...p, ...ok]);
    const failed = results.find((r): r is PromiseRejectedResult => r.status === "rejected");
    if (failed) toast.error(failed.reason instanceof Error ? failed.reason.message : "A photo did not upload");
  };

  /** The request body; null (with `problem` set) when something is missing. */
  function body() {
    const b: Record<string, unknown> = {
      kind,
      entryDate: date,
      isBill,
      billNo: isBill ? billNo.trim() : null,
      note: note.trim() || null,
      photoIds: photos.map((p) => p.id),
    };
    if (kind === "IN" || kind === "OUT") {
      for (const m of metals) {
        if (m.key === "diamond") {
          if (!diamond.ct.trim()) continue;
          if (bad(draft.diamond.ct)) return `Diamond: carats must be more than 0.`;
          Object.assign(b, { diamondCt: draft.diamond.ct, diamondIn: diamond.inBook });
          continue;
        }
        const l = lines[m.key][0];
        if (!l.weight.trim()) continue;
        if (bad(draft[m.key].weight)) return `${m.label}: weight must be more than 0.`;
        const t = draft[m.key].touch;
        if (t === null)
          return l.other.trim() ? `${m.label}: touch must be like 92, 91.6 or 916.` : `${m.label}: enter the touch, e.g. 92 or 916.`;
        Object.assign(b, { [`${m.key}WeightG`]: draft[m.key].weight, [`${m.key}Touch`]: t, [`${m.key}In`]: l.inBook });
      }
      if (amount.trim()) {
        if (bad(draft.amount)) return "The amount must be more than 0.";
        Object.assign(b, { amount: draft.amount, moneyIn });
      }
      if (!things.length)
        return `Enter ${[...metals.map((m) => m.label.toLowerCase()), "or the amount"].join(", ").replace(/, or/, " or")}.`;
      if (things.length > 1 && !things.some((t) => t.inBook)) return "Tick at least one thing that goes into the book.";
    } else if (kind === "CONVERT") {
      const m = metalDef(cMetal);
      if (!draft.convert.quantity || bad(draft.convert.quantity)) return `Enter the ${m.touch ? "fine grams" : "carats"} to convert.`;
      if (!draft.convert.rate || bad(draft.convert.rate)) return `Enter the rate per ${m.rateUnit}.`;
      if (!draft.convert.amount || bad(draft.convert.amount)) return "Enter the amount.";
      Object.assign(b, {
        metal: cMetal,
        direction,
        quantity: draft.convert.quantity,
        rate: draft.convert.rate,
        amount: draft.convert.amount,
      });
    } else {
      for (const k of shownKeys) {
        if (Number.isNaN(toNum(target[k].v))) return `${k === "money" ? "Money" : metalDef(k).label}: enter a number.`;
        b[`set${k[0].toUpperCase()}${k.slice(1)}`] = draft.set[k];
      }
      if (!changes) return "Change at least one balance.";
      if (!note.trim()) return "Write why the balance is being changed.";
    }
    if (isBill && !billNo.trim()) return "Enter the bill number.";
    if (!photos.length) return "Add a photo of the receipt.";
    return b;
  }

  const save = useMutation({
    mutationFn: (b: Record<string, unknown>) =>
      existing ? api.put(`/vendors/book/${existing.id}`, b) : api.post(`/vendors/${vendor.id}/book`, b),
    onSuccess: () => {
      toast.success(existing ? "Entry saved" : "Entry added");
      onSaved();
      onClose();
    },
  });
  const submit = () => {
    const b = body();
    if (typeof b === "string") return setProblem(b);
    setProblem("");
    save.mutate(b);
  };

  const cm = metalDef(cMetal);
  const cmTouch = vendorTouch(vendor, cMetal);

  return (
    <Modal
      open
      wide
      onClose={onClose}
      title={`${existing ? "Edit entry" : "New entry"} · ${vendor.name}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={save.isPending} disabled={uploading > 0} onClick={submit}>
            {existing ? "Save" : "Add entry"}
          </Button>
        </>
      }
    >
      <form
        className="space-y-6"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <div className="space-y-1.5">
          <Segmented
            label="Type of entry"
            value={kind}
            onChange={setKind}
            options={BOOK_KINDS.map((k) => ({ value: k.key, label: k.label }))}
          />
          <p className="text-xs text-muted-foreground">{BOOK_KINDS.find((k) => k.key === kind)!.hint}</p>
        </div>

        <Field label="Date" className="max-w-48">
          <Input type="date" value={date} max={todayYmd()} onChange={(e) => setDate(e.target.value)} />
        </Field>

        {(kind === "IN" || kind === "OUT") && (
          <div className="space-y-4">
            {metals.map((m) => {
              if (m.key === "diamond")
                return (
                  <Field key={m.key} label="Diamond (carats)">
                    <Input
                      inputMode="decimal"
                      placeholder="e.g. 0.50"
                      value={diamond.ct}
                      onChange={(e) => setDiamond((d) => ({ ...d, ct: decimal(e.target.value) }))}
                    />
                  </Field>
                );
              const [l, set] = lines[m.key];
              const vt = vendorTouch(vendor, m.key);
              const fine = fineOf(draft[m.key].weight, draft[m.key].touch);
              return (
                <div key={m.key} className="space-y-2">
                  <Field label={`${m.label} weight (g)`}>
                    <Input
                      inputMode="decimal"
                      placeholder="e.g. 19.620"
                      value={l.weight}
                      onChange={(e) => set({ ...l, weight: decimal(e.target.value) })}
                    />
                  </Field>
                  <div className="flex flex-wrap items-center gap-1.5 text-sm">
                    <span className="mr-1 text-muted-foreground">Touch</span>
                    <Chip on={l.pick === "999"} onClick={() => set({ ...l, pick: "999" })}>
                      999
                    </Chip>
                    {vt && vt !== 100 && (
                      <Chip on={l.pick === "vendor"} onClick={() => set({ ...l, pick: "vendor" })}>
                        {touchLabel(vt)}
                      </Chip>
                    )}
                    <Chip on={l.pick === "other"} onClick={() => set({ ...l, pick: "other" })}>
                      Other
                    </Chip>
                    {l.pick === "other" && (
                      <Input
                        inputMode="decimal"
                        aria-label={`${m.label} touch %`}
                        placeholder="92 / 916"
                        className="h-8 w-24"
                        value={l.other}
                        autoFocus
                        onChange={(e) => set({ ...l, other: decimal(e.target.value) })}
                      />
                    )}
                    {/* 916 is read as 91.6: say so, so nobody is surprised by the fine grams. */}
                    {l.pick === "other" && draft[m.key].touch !== null && Number(l.other) > 100 && (
                      <span className="text-muted-foreground">= {touchLabel(draft[m.key].touch!)}%</span>
                    )}
                    {fine !== null && draft[m.key].touch !== 100 && (
                      <span className="tabular ml-auto text-muted-foreground">= {grams(fine)} fine</span>
                    )}
                  </div>
                </div>
              );
            })}
            <Field label="Amount (₹)">
              <Input inputMode="decimal" placeholder="e.g. 4500" value={amount} onChange={(e) => setAmount(decimal(e.target.value))} />
            </Field>
            {things.length > 1 && (
              <div className="space-y-2 rounded-lg border border-border p-3">
                <div className="text-sm font-medium">Goes into the book</div>
                <div className="flex flex-wrap gap-1.5">
                  {things.map((t) => {
                    const label = t.key === "money" ? "Amount" : metalDef(t.key).label;
                    const toggle =
                      t.key === "money"
                        ? () => setMoneyIn((x) => !x)
                        : t.key === "diamond"
                          ? () => setDiamond((d) => ({ ...d, inBook: !d.inBook }))
                          : () => {
                              const [l, set] = lines[t.key as "gold" | "silver"];
                              set({ ...l, inBook: !l.inBook });
                            };
                    return (
                      <Chip key={t.key} on={t.inBook} onClick={toggle}>
                        {t.inBook && <Check className="size-3.5" aria-hidden />}
                        {label} {qty(t.key, t.qty)}
                      </Chip>
                    );
                  })}
                </div>
                <p className="text-xs text-muted-foreground">
                  Rate already cut on the bill? Untick the metal. Unticked numbers stay on the entry as a note.
                </p>
              </div>
            )}
          </div>
        )}

        {kind === "CONVERT" && (
          <div className="space-y-4">
            {metals.length > 1 && (
              <Segmented
                label="Metal"
                value={cMetal}
                onChange={setCMetal}
                options={metals.map((m) => ({ value: m.key, label: m.label }))}
              />
            )}
            <Segmented
              label="Direction"
              value={direction}
              onChange={setDirection}
              options={[
                { value: "TO_MONEY", label: `${cm.label} → Money` },
                { value: "TO_METAL", label: `Money → ${cm.label}` },
              ]}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                label={cm.touch ? "Fine grams (999)" : "Carats"}
                hint={cmTouch && toNum(cQty) ? `= ${grams(atTouch(toNum(cQty)!, cmTouch))} @${touchLabel(cmTouch)}` : undefined}
              >
                <Input inputMode="decimal" value={cQty} onChange={(e) => setCQty(decimal(e.target.value))} />
              </Field>
              <Field label={`Rate (₹ per ${cm.rateUnit})`}>
                <Input inputMode="decimal" value={rate} onChange={(e) => setRate(decimal(e.target.value))} />
              </Field>
            </div>
            <Field label="Amount (₹)" hint={amountTyped ? undefined : "Quantity × rate; change it if the bill says otherwise."}>
              <Input
                inputMode="decimal"
                value={convertAmount}
                onChange={(e) => {
                  setAmountTyped(true);
                  setCAmount(decimal(e.target.value));
                }}
              />
            </Field>
          </div>
        )}

        {kind === "ADJUST" && (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">Type what each balance should be. Leave the others as they are.</p>
            {shownKeys.map((k) => {
              const m = k === "money" ? null : metalDef(k);
              const vt = m && m.touch ? vendorTouch(vendor, m.key) : null;
              const v = toNum(target[k].v);
              return (
                <Field
                  key={k}
                  label={m ? `${m.label} balance (${m.touch ? "fine g, 999" : "carats"})` : "Money balance (₹)"}
                  hint={
                    <>
                      Now: {owes(k, base[k]).tone === "settled" ? "settled" : `${owes(k, base[k]).who.toLowerCase()} ${qty(k, base[k])}`}
                      {vt && v ? ` · typed = ${grams(atTouch(v, vt))} @${touchLabel(vt)}` : ""}
                    </>
                  }
                >
                  <div className="flex gap-2">
                    <SelectInput
                      className="w-44 shrink-0"
                      aria-label="Who owes"
                      value={target[k].side}
                      onValueChange={(s) => setTgt(k, { side: s as Side })}
                      options={[
                        { value: "we", label: "We owe" },
                        { value: "they", label: "Vendor owes us" },
                      ]}
                    />
                    <Input
                      inputMode="decimal"
                      placeholder="0"
                      value={target[k].v}
                      onChange={(e) => setTgt(k, { v: decimal(e.target.value) })}
                    />
                  </div>
                </Field>
              );
            })}
          </div>
        )}

        <div className="space-y-2">
          <Checkbox label="This is a bill" checked={isBill} onCheckedChange={setIsBill} />
          {isBill && (
            <Field label="Bill number" required>
              <Input value={billNo} maxLength={60} autoFocus onChange={(e) => setBillNo(e.target.value)} />
            </Field>
          )}
        </div>

        <div className="space-y-1.5">
          <div className="text-sm font-medium text-muted-foreground">
            Receipt photo<span className="ml-0.5 text-destructive">*</span>
          </div>
          <ReceiptField
            photos={photos}
            uploading={uploading}
            onRemove={(id) => setPhotos((p) => p.filter((x) => x.id !== id))}
            onFiles={addFiles}
          />
        </div>

        <Field label="Note" required={kind === "ADJUST"}>
          <Textarea
            rows={2}
            maxLength={2000}
            value={note}
            placeholder={kind === "ADJUST" ? "Why? e.g. opening balance from the old book" : undefined}
            onChange={(e) => setNote(e.target.value)}
          />
        </Field>

        <div className="rounded-lg bg-muted/60 p-3">
          <div className="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">After this entry</div>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {shownKeys.map((k) => {
              const o = owes(k, after[k]);
              const ch = effect[k];
              return (
                <div key={k} className="min-w-0">
                  <dt className="text-xs text-muted-foreground">{k === "money" ? "Money" : metalDef(k).label}</dt>
                  <dd className={cn("tabular text-sm font-semibold", toneClass[o.tone])}>{qty(k, after[k])}</dd>
                  <dd className="text-[11px] text-muted-foreground">
                    {o.who.toLowerCase()}
                    {Math.abs(ch) >= eps(k) ? ` · ${signed(k, ch)}` : ""}
                  </dd>
                </div>
              );
            })}
          </dl>
        </div>

        {(problem || save.isError) && (
          <Alert tone="danger">{problem || (save.error instanceof Error ? save.error.message : "Could not save")}</Alert>
        )}
      </form>
    </Modal>
  );
}
