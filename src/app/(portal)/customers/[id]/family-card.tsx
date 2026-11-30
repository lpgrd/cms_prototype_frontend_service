"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { MoreHorizontal, Plus, Trash2, UsersRound } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Alert, Badge, Button, Card, ConfirmDialog, Field, Input, Modal, SelectInput, Textarea } from "@/components/ui";
import { Button as ShadcnButton } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { api, errorMessage } from "@/lib/api";
import { RELATIONSHIPS, relationshipLabel } from "@/lib/format";
import type { CustomerRelative, Relationship } from "@/lib/types";

/**
 * People who share this customer's number. A customer's mobile is unique (billing finds customers by it), so family
 * members on the same phone are kept here rather than as customers of their own.
 */
export function FamilyCard({ customerId, relatives, editable }: { customerId: string; relatives: CustomerRelative[]; editable: boolean }) {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<CustomerRelative | "new" | null>(null);
  const [removing, setRemoving] = useState<CustomerRelative | null>(null);
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["customer", customerId] });
    qc.invalidateQueries({ queryKey: ["customers"] });
  };
  const remove = useMutation({
    mutationFn: (id: string) => api.delete(`/customers/${customerId}/relatives/${id}`),
    onSuccess: () => (refresh(), setRemoving(null), toast.success("Family member removed")),
    onError: (e) => toast.error(errorMessage(e)),
  });

  if (!relatives.length && !editable) return null;

  return (
    <Card
      title="Family members"
      icon={UsersRound}
      actions={
        editable && (
          <Button size="sm" variant="secondary" icon={<Plus className="size-4" />} onClick={() => setEditing("new")}>
            Add
          </Button>
        )
      }
    >
      {relatives.length === 0 ? (
        <p className="text-sm text-muted-foreground">No one else is recorded on this customer&apos;s number.</p>
      ) : (
        <ul className="space-y-3">
          {relatives.map((r) => (
            <li key={r.id} className="flex items-start gap-3 text-sm">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-medium">{r.name}</span>
                  <Badge>{relationshipLabel(r.relationship)}</Badge>
                </div>
                {r.relation && <p className="mt-0.5 text-xs text-muted-foreground">{r.relation}</p>}
                {(r.address || r.city) && (
                  <p className="mt-0.5 text-xs text-muted-foreground">{[r.address, r.city, r.state].filter(Boolean).join(", ")}</p>
                )}
                {r.notes && <p className="mt-0.5 text-xs whitespace-pre-line text-muted-foreground">{r.notes}</p>}
              </div>
              {editable && (
                <DropdownMenu>
                  <DropdownMenuTrigger render={<ShadcnButton variant="ghost" size="icon-sm" aria-label={`Actions for ${r.name}`} />}>
                    <MoreHorizontal />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onClick={() => setEditing(r)}>Edit…</DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem variant="destructive" onClick={() => setRemoving(r)}>
                      Remove
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 border-t border-border pt-3 text-xs text-muted-foreground">
        People who use this customer&apos;s number. Searching a family member&apos;s name finds this customer.
      </p>

      <ConfirmDialog
        open={!!removing}
        onClose={() => setRemoving(null)}
        title="Remove this family member?"
        description={
          <>
            <span className="text-foreground">{removing?.name}</span> will no longer be recorded under this customer.
          </>
        }
        confirmLabel="Remove"
        icon={<Trash2 className="size-4" />}
        loading={remove.isPending}
        onConfirm={() => removing && remove.mutate(removing.id)}
      />

      {editing && (
        <RelativeDialog
          customerId={customerId}
          relative={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={refresh}
        />
      )}
    </Card>
  );
}

function RelativeDialog({
  customerId,
  relative,
  onClose,
  onSaved,
}: {
  customerId: string;
  relative: CustomerRelative | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState({
    name: relative?.name ?? "",
    relationship: relative?.relationship ?? ("FAMILY" as Relationship),
    relation: relative?.relation ?? "",
    address: relative?.address ?? "",
    city: relative?.city ?? "",
    state: relative?.state ?? "",
    notes: relative?.notes ?? "",
  });
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm({ ...form, [k]: e.target.value });

  const save = useMutation({
    mutationFn: () => {
      const orNull = (v: string) => v.trim() || null;
      const body = {
        name: form.name.trim(),
        relationship: form.relationship,
        relation: orNull(form.relation),
        address: orNull(form.address),
        city: orNull(form.city),
        state: orNull(form.state),
        notes: orNull(form.notes),
      };
      return relative
        ? api.patch(`/customers/${customerId}/relatives/${relative.id}`, body)
        : api.post(`/customers/${customerId}/relatives`, body);
    },
    onSuccess: () => {
      onSaved();
      onClose();
      toast.success(relative ? "Family member updated" : "Family member added");
    },
  });

  return (
    <Modal
      open
      onClose={onClose}
      title={relative ? "Edit family member" : "Add family member"}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={save.isPending} disabled={!form.name.trim()} onClick={() => save.mutate()}>
            Save
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {save.isError && <Alert tone="danger">{errorMessage(save.error)}</Alert>}
        <div className="grid gap-4 sm:grid-cols-[1fr_10rem]">
          <Field label="Name" required>
            <Input autoFocus maxLength={120} value={form.name} onChange={set("name")} />
          </Field>
          <Field label="Relationship">
            <SelectInput
              value={form.relationship}
              onValueChange={(v) => setForm({ ...form, relationship: v as Relationship })}
              options={RELATIONSHIPS.map((r) => ({ value: r.value, label: r.label }))}
            />
          </Field>
        </div>
        <Field label="Relation" hint="S/O, D/O, W/O or C/O, as on the store's records">
          <Input maxLength={80} value={form.relation} onChange={set("relation")} />
        </Field>
        <Field label="Address">
          <Textarea rows={2} maxLength={500} value={form.address} onChange={set("address")} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="City">
            <Input maxLength={80} value={form.city} onChange={set("city")} />
          </Field>
          <Field label="State">
            <Input maxLength={60} value={form.state} onChange={set("state")} />
          </Field>
        </div>
        <Field label="Notes">
          <Textarea rows={2} maxLength={1000} value={form.notes} onChange={set("notes")} />
        </Field>
      </div>
    </Modal>
  );
}
