"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Alert, Button, Checkbox, Field, Input, MaskedInput, Modal, SelectInput, Textarea } from "@/components/ui";
import { api, ApiError, errorMessage } from "@/lib/api";
import type { Metal, Vendor } from "@/lib/types";
import { cn } from "@/lib/utils";
import { METALS, parseTouch } from "@/lib/vendor-book";

type Form = Record<
  "name" | "phone" | "speciality" | "accountName" | "bankName" | "bankBranch" | "accountNo" | "ifsc" | "upiId" | "notes",
  string
>;

/** "" = 999 only; otherwise the touch the balance is also shown at. */
type TouchChoice = string;
const touchOptions = (quick: number[], now: number | null) => [
  { value: "", label: "999 only" },
  ...[...new Set([...quick, ...(now ? [now] : [])])].map((t) => ({ value: String(t), label: `Also at ${t}` })),
  { value: "other", label: "Other…" },
];

/** Adds a vendor, or edits one: details, payment details and what its vendor book shows. */
export function VendorDialog({ vendor, onClose }: { vendor: Vendor | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [form, setForm] = useState<Form>({
    name: vendor?.name ?? "",
    phone: vendor?.phone ?? "",
    speciality: vendor?.speciality ?? "",
    accountName: vendor?.accountName ?? "",
    bankName: vendor?.bankName ?? "",
    bankBranch: vendor?.bankBranch ?? "",
    accountNo: vendor?.accountNo ?? "",
    ifsc: vendor?.ifsc ?? "",
    upiId: vendor?.upiId ?? "",
    notes: vendor?.notes ?? "",
  });
  const [active, setActive] = useState(vendor?.isActive ?? true);
  const [metals, setMetals] = useState<Metal[]>(vendor?.bookMetals?.length ? vendor.bookMetals : ["gold"]);
  const [touch, setTouch] = useState<Record<"gold" | "silver", { pick: TouchChoice; other: string }>>(() => ({
    gold: { pick: vendor?.goldTouch ? String(vendor.goldTouch) : "", other: "" },
    silver: { pick: vendor?.silverTouch ? String(vendor.silverTouch) : "", other: "" },
  }));
  const touchValue = (m: "gold" | "silver") => {
    const t = touch[m];
    if (!t.pick) return null;
    return t.pick === "other" ? parseTouch(t.other) : Number(t.pick);
  };
  const touchOk = (m: "gold" | "silver") => {
    const v = touchValue(m);
    // "Other…" left empty or unreadable is not "999 only": ask for it. 999 itself is "999 only".
    if (touch[m].pick === "other") return v !== null && v < 100;
    return v === null || (v > 0 && v < 100);
  };
  const book = () => ({ bookMetals: metals, goldTouch: touchValue("gold"), silverTouch: touchValue("silver") });
  const set = (k: keyof Form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const save = useMutation({
    mutationFn: () =>
      vendor ? api.patch(`/vendors/${vendor.id}`, { ...form, ...book(), isActive: active }) : api.post("/vendors", { ...form, ...book() }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["vendors"] });
      // The order page's vendor dropdown.
      qc.invalidateQueries({ queryKey: ["orders", "vendors"] });
      if (vendor) qc.invalidateQueries({ queryKey: ["vendor-book", vendor.id] });
      toast.success(vendor ? "Vendor saved" : `${form.name} added`);
      onClose();
    },
  });
  const err = save.error instanceof ApiError ? save.error : null;
  const valid = form.name.trim() && (!form.phone || form.phone.length === 10) && metals.length > 0 && touchOk("gold") && touchOk("silver");

  return (
    <Modal
      open
      wide
      onClose={onClose}
      title={vendor ? vendor.name : "Add a vendor"}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={save.isPending} disabled={!valid} onClick={() => save.mutate()}>
            {vendor ? "Save" : "Add vendor"}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        {save.isError && <Alert tone="danger">{errorMessage(save.error)}</Alert>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name" required error={err?.field("name")}>
            <Input value={form.name} maxLength={120} onChange={set("name")} />
          </Field>
          <Field label="Mobile" hint="For sending them work on WhatsApp." error={err?.field("phone")}>
            <MaskedInput mask="mobile" value={form.phone} onChange={set("phone")} />
          </Field>
          <Field label="Speciality" hint="e.g. Antique haarams, Bangles" error={err?.field("speciality")}>
            <Input value={form.speciality} maxLength={120} onChange={set("speciality")} />
          </Field>
        </div>
        <fieldset className="space-y-4">
          <legend className="mb-2 text-sm font-semibold">Vendor book</legend>
          <div className="space-y-1.5">
            <div className="text-sm font-medium text-muted-foreground">Deals in</div>
            <div className="flex flex-wrap gap-1.5">
              {METALS.map((m) => {
                const on = metals.includes(m.key);
                return (
                  <button
                    key={m.key}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setMetals((x) => (on ? (x.length > 1 ? x.filter((k) => k !== m.key) : x) : [...x, m.key]))}
                    className={cn(
                      "inline-flex h-8 items-center gap-1 rounded-full border px-3 text-sm font-medium transition-colors",
                      on ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background hover:bg-muted",
                    )}
                  >
                    {on && <Check className="size-3.5" aria-hidden />}
                    {m.label}
                  </button>
                );
              })}
            </div>
            <span className="block text-xs text-muted-foreground">The entry form and balances show only these.</span>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {(["gold", "silver"] as const)
              .filter((m) => metals.includes(m))
              .map((m) => {
                const def = METALS.find((x) => x.key === m)!;
                const now = m === "gold" ? vendor?.goldTouch : vendor?.silverTouch;
                return (
                  <Field
                    key={m}
                    label={`${def.label} balance`}
                    hint="Kept in 999 (fine). Also shows it at this vendor's touch."
                    error={touchOk(m) ? undefined : "A touch like 92, 91.6 or 916 (for 999, pick 999 only)"}
                  >
                    <div className="flex gap-2">
                      <SelectInput
                        className="flex-1"
                        aria-label={`${def.label} touch`}
                        value={touch[m].pick}
                        onValueChange={(pick) => setTouch((t) => ({ ...t, [m]: { ...t[m], pick } }))}
                        options={touchOptions(def.quick, now ?? null)}
                      />
                      {touch[m].pick === "other" && (
                        <Input
                          inputMode="decimal"
                          className="w-24"
                          placeholder="92 / 916"
                          aria-label={`${def.label} touch %`}
                          value={touch[m].other}
                          onChange={(e) => setTouch((t) => ({ ...t, [m]: { ...t[m], other: e.target.value.replace(/[^\d.]/g, "") } }))}
                        />
                      )}
                    </div>
                  </Field>
                );
              })}
          </div>
        </fieldset>
        <fieldset className="space-y-4">
          <legend className="mb-2 text-sm font-semibold">Payment details</legend>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Account holder" error={err?.field("accountName")}>
              <Input value={form.accountName} maxLength={120} onChange={set("accountName")} />
            </Field>
            <Field label="Account number" error={err?.field("accountNo")}>
              <MaskedInput mask="upper" value={form.accountNo} maxLength={34} onChange={set("accountNo")} />
            </Field>
            <Field label="IFSC" error={err?.field("ifsc")}>
              <MaskedInput mask="ifsc" value={form.ifsc} onChange={set("ifsc")} />
            </Field>
            <Field label="Bank and branch">
              <div className="flex gap-2">
                <Input value={form.bankName} maxLength={120} onChange={set("bankName")} placeholder="Bank" aria-label="Bank" />
                <Input value={form.bankBranch} maxLength={120} onChange={set("bankBranch")} placeholder="Branch" aria-label="Branch" />
              </div>
            </Field>
            <Field label="UPI id" error={err?.field("upiId")}>
              <Input value={form.upiId} maxLength={80} onChange={set("upiId")} placeholder="name@bank" />
            </Field>
          </div>
        </fieldset>
        <Field label="Notes">
          <Textarea value={form.notes} maxLength={2000} rows={3} onChange={set("notes")} />
        </Field>
        {vendor && <Checkbox label="Active: staff can send new work to them" checked={active} onCheckedChange={setActive} />}
      </div>
    </Modal>
  );
}
