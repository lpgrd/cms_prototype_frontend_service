"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Alert, Button, Checkbox, Field, Input, MaskedInput, Modal, Textarea } from "@/components/ui";
import { api, ApiError, errorMessage } from "@/lib/api";
import type { Vendor } from "@/lib/types";

type Form = Record<
  "name" | "phone" | "speciality" | "accountName" | "bankName" | "bankBranch" | "accountNo" | "ifsc" | "upiId" | "notes",
  string
>;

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
  const set = (k: keyof Form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const save = useMutation({
    mutationFn: () => (vendor ? api.patch(`/vendors/${vendor.id}`, { ...form, isActive: active }) : api.post("/vendors", form)),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["vendors"] });
      // The order page's vendor dropdown.
      qc.invalidateQueries({ queryKey: ["orders", "vendors"] });
      if (vendor) qc.invalidateQueries({ queryKey: ["vendor-ledger", vendor.id] });
      toast.success(vendor ? "Vendor saved" : `${form.name} added`);
      onClose();
    },
  });
  const err = save.error instanceof ApiError ? save.error : null;
  const valid = form.name.trim() && (!form.phone || form.phone.length === 10);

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
