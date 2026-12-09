"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Paperclip, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Alert, Button, Checkbox, Field, Input, Modal, SelectInput, Textarea } from "@/components/ui";
import { api, ApiError, errorMessage } from "@/lib/api";
import { inr } from "@/lib/format";
import { grams, KIND_HINT, KIND_LABEL, LEDGER_CATEGORIES, PAY_MODE_LABEL } from "@/lib/ledger";
import { day, storeToday } from "@/lib/orders";
import type { LedgerEntry, PayMode, VendorEntryKind } from "@/lib/types";

const MAX_DOC_BYTES = 10 * 1024 * 1024;
const DOC_TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"];

/** Uploads files to a vendor (and an entry), one at a time, as the raw request body. */
export async function uploadDocs(vendorId: string, files: File[], entryId?: string, kind?: string) {
  for (const file of files) {
    const qs = new URLSearchParams({ fileName: file.name, ...(entryId ? { entryId } : {}), ...(kind ? { kind } : {}) });
    const res = await fetch(`/api/vendors/${vendorId}/docs?${qs}`, {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": file.type },
      body: file,
    });
    if (!res.ok) {
      const err = (await res.json().catch(() => ({})))?.error ?? {};
      throw new ApiError(res.status, err.code ?? "ERROR", `${file.name}: ${err.message ?? "upload failed"}`);
    }
  }
}

/** Checks files before upload; returns a message for the first problem. */
export function docProblem(files: File[]) {
  for (const f of files) {
    if (!DOC_TYPES.includes(f.type)) return `${f.name}: only photos (JPEG, PNG, WebP) and PDFs can be kept`;
    if (f.size > MAX_DOC_BYTES) return `${f.name} is larger than 10 MB`;
  }
  return null;
}

type Form = Record<
  | "entryDate"
  | "category"
  | "weightG"
  | "pieces"
  | "touchPct"
  | "rate"
  | "amount"
  | "refNo"
  | "dueDate"
  | "billId"
  | "description"
  | "notes",
  string
> & { payMode: PayMode | "" };

const str = (v: string | number | null | undefined) => (v === null || v === undefined ? "" : String(v));
const num = (v: string) => (v.trim() === "" ? null : Number(v));

/**
 * Adds or edits one ledger entry. The fields follow the kind: grams for metal, a rate for a rate fix (its amount is
 * grams × rate until changed), the rate fixes a bill covers, the bill a payment is for.
 */
export function EntryDialog({
  vendorId,
  kind,
  existing,
  preset,
  entries,
  onClose,
}: {
  vendorId: string;
  kind: VendorEntryKind;
  existing?: LedgerEntry;
  preset?: Partial<Form>;
  entries: LedgerEntry[];
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [f, setF] = useState<Form>(() => ({
    entryDate: existing?.entryDate ?? storeToday(),
    category: existing?.category ?? (kind === "BILL" || kind === "PAYMENT" ? "" : "22K"),
    weightG: str(existing?.weightG),
    pieces: str(existing?.pieces),
    touchPct: str(existing?.touchPct),
    rate: str(existing?.rate),
    amount: str(existing?.amount),
    refNo: existing?.refNo ?? "",
    payMode: existing?.payMode ?? (kind === "PAYMENT" ? "BANK" : ""),
    dueDate: existing?.dueDate ?? "",
    billId: existing?.billId ?? "",
    description: existing?.description ?? "",
    notes: existing?.notes ?? "",
    ...preset,
  }));
  const [amountTouched, setAmountTouched] = useState(!!existing || !!preset?.amount);
  const fixesForBill = entries.filter((e) => e.kind === "RATE_FIX" && (!e.billId || (existing && e.billId === existing.id)));
  const [fixIds, setFixIds] = useState<Set<string>>(
    () => new Set(existing ? fixesForBill.filter((e) => e.billId === existing.id).map((e) => e.id) : []),
  );
  const openBills = entries.filter((e) => e.kind === "BILL" && (e.bill?.state !== "PAID" || e.id === existing?.billId));
  const [files, setFiles] = useState<File[]>([]);

  const set = (k: keyof Form) => (v: string) =>
    setF((prev) => {
      const next = { ...prev, [k]: v };
      // A rate fix's amount follows grams × rate until someone types their own.
      if (kind === "RATE_FIX" && !amountTouched && (k === "weightG" || k === "rate")) {
        const w = Number(next.weightG);
        const r = Number(next.rate);
        next.amount = w > 0 && r > 0 ? (Math.round(w * r * 100) / 100).toFixed(2) : "";
      }
      return next;
    });
  const onInput = (k: keyof Form) => (e: { target: { value: string } }) => set(k)(e.target.value);

  const showGrams = kind !== "BILL" && kind !== "PAYMENT";
  const showAmount = kind !== "METAL_GIVEN";
  const fixTotal = fixesForBill.filter((e) => fixIds.has(e.id)).reduce((s, e) => s + Number(e.amount ?? 0), 0);

  const save = useMutation({
    mutationFn: async () => {
      const body = {
        kind,
        entryDate: f.entryDate,
        category: showGrams ? f.category || null : null,
        weightG: showGrams ? num(f.weightG) : null,
        pieces: kind === "PURCHASE" ? num(f.pieces) : null,
        touchPct: kind === "PURCHASE" || kind === "METAL_GIVEN" ? num(f.touchPct) : null,
        rate: kind === "RATE_FIX" ? num(f.rate) : null,
        amount: showAmount ? num(f.amount) : null,
        refNo: f.refNo || null,
        payMode: kind === "PAYMENT" ? f.payMode || null : null,
        dueDate: kind === "BILL" ? f.dueDate || null : null,
        billId: kind === "PAYMENT" || kind === "RATE_FIX" ? f.billId || null : null,
        ...(kind === "BILL" ? { fixIds: [...fixIds] } : {}),
        description: f.description || null,
        notes: f.notes || null,
      };
      const saved = existing
        ? await api.put<LedgerEntry>(`/vendors/entries/${existing.id}`, body)
        : await api.post<LedgerEntry>(`/vendors/${vendorId}/entries`, body);
      if (files.length) await uploadDocs(vendorId, files, saved.id);
      return saved;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["vendor-ledger", vendorId] });
      qc.invalidateQueries({ queryKey: ["vendors"] });
      qc.invalidateQueries({ queryKey: ["vendor-bills"] });
      toast.success(`${KIND_LABEL[kind]} saved`);
      onClose();
    },
    // A failed upload after the entry saved still changes the ledger.
    onError: () => qc.invalidateQueries({ queryKey: ["vendor-ledger", vendorId] }),
  });
  const err = save.error instanceof ApiError ? save.error : null;
  const fileProblem = docProblem(files);

  return (
    <Modal
      open
      wide
      onClose={onClose}
      title={`${existing ? "Edit" : "Add"} ${KIND_LABEL[kind].toLowerCase()}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={save.isPending} disabled={!!fileProblem} onClick={() => save.mutate()}>
            Save
          </Button>
        </>
      }
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!fileProblem) save.mutate();
        }}
      >
        <p className="text-sm text-muted-foreground">{KIND_HINT[kind]}</p>
        {save.isError && <Alert tone="danger">{errorMessage(save.error)}</Alert>}
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Date" required error={err?.field("entryDate")}>
            <Input type="date" value={f.entryDate} onChange={onInput("entryDate")} />
          </Field>
          {showGrams && (
            <>
              <Field label="Category">
                <SelectInput
                  value={f.category}
                  onValueChange={set("category")}
                  options={[{ value: "", label: "Not given" }, ...LEDGER_CATEGORIES.map((c) => ({ value: c, label: c }))]}
                />
              </Field>
              <Field
                label={kind === "ADJUSTMENT" ? "Grams (+ or −)" : "Grams"}
                required={kind !== "ADJUSTMENT"}
                error={err?.field("weightG")}
              >
                <Input inputMode="decimal" className="tabular" value={f.weightG} onChange={onInput("weightG")} />
              </Field>
            </>
          )}
          {kind === "PURCHASE" && (
            <Field label="Pieces">
              <Input inputMode="numeric" value={f.pieces} onChange={onInput("pieces")} />
            </Field>
          )}
          {(kind === "PURCHASE" || kind === "METAL_GIVEN") && (
            <Field
              label="Touch %"
              hint={f.touchPct && f.weightG ? `Fine ${grams((Number(f.weightG) * Number(f.touchPct)) / 100)}` : undefined}
            >
              <Input inputMode="decimal" value={f.touchPct} onChange={onInput("touchPct")} />
            </Field>
          )}
          {kind === "RATE_FIX" && (
            <Field label="Rate per gram" required error={err?.field("rate")}>
              <Input inputMode="decimal" className="tabular" value={f.rate} onChange={onInput("rate")} />
            </Field>
          )}
          {showAmount && (
            <Field
              label={kind === "PURCHASE" ? "Making / other charges" : kind === "ADJUSTMENT" ? "Amount (+ or −)" : "Amount"}
              required={kind === "BILL" || kind === "PAYMENT"}
              hint={kind === "RATE_FIX" && !amountTouched ? "Grams × rate" : undefined}
              error={err?.field("amount")}
            >
              <Input
                inputMode="decimal"
                className="tabular"
                value={f.amount}
                onChange={(e) => {
                  setAmountTouched(true);
                  set("amount")(e.target.value);
                }}
              />
            </Field>
          )}
          {kind === "BILL" && (
            <Field label="Pay by">
              <Input type="date" value={f.dueDate} onChange={onInput("dueDate")} />
            </Field>
          )}
          {kind === "PAYMENT" && (
            <Field label="Paid by">
              <SelectInput
                value={f.payMode}
                onValueChange={(v) => setF((p) => ({ ...p, payMode: v as PayMode }))}
                options={(Object.keys(PAY_MODE_LABEL) as PayMode[]).map((m) => ({ value: m, label: PAY_MODE_LABEL[m] }))}
              />
            </Field>
          )}
          <Field label={kind === "BILL" ? "Bill no." : kind === "PAYMENT" ? "UTR / cheque no." : "Ref / slip no."}>
            <Input value={f.refNo} maxLength={60} onChange={onInput("refNo")} />
          </Field>
        </div>

        {(kind === "PAYMENT" || kind === "RATE_FIX") && (
          <Field label={kind === "PAYMENT" ? "For bill" : "On bill"}>
            <SelectInput
              value={f.billId}
              onValueChange={(v) => {
                set("billId")(v);
                const bill = openBills.find((b) => b.id === v);
                if (kind === "PAYMENT" && bill?.bill && !f.amount) set("amount")(bill.bill.balance.toFixed(2));
              }}
              options={[
                { value: "", label: kind === "PAYMENT" ? "On account (no bill)" : "Not on a bill yet" },
                ...openBills.map((b) => ({
                  value: b.id,
                  label: `${b.refNo ? `#${b.refNo}` : "Bill"} of ${day(b.entryDate)} · ${inr(Number(b.amount))}${b.bill ? ` · due ${inr(b.bill.balance)}` : ""}`,
                })),
              ]}
            />
          </Field>
        )}

        {kind === "BILL" && fixesForBill.length > 0 && (
          <fieldset className="space-y-2 rounded-lg border border-border p-3">
            <legend className="px-1 text-sm font-medium">Rate fixes this bill covers</legend>
            {fixesForBill.map((x) => (
              <Checkbox
                key={x.id}
                label={`${day(x.entryDate)} · ${x.summary}`}
                checked={fixIds.has(x.id)}
                onCheckedChange={(on) =>
                  setFixIds((s) => {
                    const n = new Set(s);
                    if (on) n.add(x.id);
                    else n.delete(x.id);
                    return n;
                  })
                }
              />
            ))}
            {fixIds.size > 0 && (
              <p className="text-xs text-muted-foreground">
                Selected fixes come to {inr(fixTotal)}.{" "}
                {!f.amount && (
                  <button type="button" className="text-primary underline" onClick={() => set("amount")(fixTotal.toFixed(2))}>
                    Use as the bill amount
                  </button>
                )}
              </p>
            )}
          </fieldset>
        )}

        <Field label="Description">
          <Input value={f.description} maxLength={200} onChange={onInput("description")} placeholder="e.g. 4 bangles, antique finish" />
        </Field>
        <Field label="Notes">
          <Textarea rows={2} value={f.notes} maxLength={4000} onChange={onInput("notes")} />
        </Field>
        <div>
          <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-primary hover:underline">
            <Paperclip className="size-4" aria-hidden />
            Attach bill copies, receipts or slips
            <input
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp,application/pdf"
              className="sr-only"
              onChange={(e) => {
                setFiles((prev) => [...prev, ...Array.from(e.target.files ?? [])]);
                e.target.value = "";
              }}
            />
          </label>
          {files.length > 0 && (
            <ul className="mt-2 space-y-1 text-sm">
              {files.map((file, i) => (
                <li key={`${file.name}-${i}`} className="flex items-center gap-2">
                  <span className="truncate">{file.name}</span>
                  <button type="button" aria-label={`Remove ${file.name}`} onClick={() => setFiles(files.filter((_, j) => j !== i))}>
                    <X className="size-4 text-muted-foreground" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {fileProblem && <p className="mt-1 text-sm text-destructive">{fileProblem}</p>}
        </div>
      </form>
    </Modal>
  );
}
