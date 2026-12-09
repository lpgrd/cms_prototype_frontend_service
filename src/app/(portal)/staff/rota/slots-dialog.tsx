"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Alert, Button, Modal, SelectInput } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { LEVEL_LABEL, shortDay, SLOT_LABEL, SLOT_ROLES } from "@/lib/staff";
import type { Rota, RotaDay, SlotRole, StaffSlot } from "@/lib/types";

/** Who stands at which counter on one day. Saving a published day keeps it published: staff see the change. */
export function SlotsDialog({ rota, day, names, onClose }: { rota: Rota; day: string; names: Map<string, string>; onClose: () => void }) {
  const qc = useQueryClient();
  const d = rota.days.find((x) => x.day === day)!;
  const [slots, setSlots] = useState<Record<string, StaffSlot[]>>(() =>
    Object.fromEntries(rota.counters.map((c) => [c.id, [...(d.slots[c.id] ?? [])]])),
  );
  const placed = new Set(
    Object.values(slots)
      .flat()
      .map((s) => s.userId),
  );
  const offIds = new Set(d.off.filter((o) => o.kind === "DAY_OFF" || o.status === "APPROVED").map((o) => o.userId));
  const free = rota.reps.filter((r) => !placed.has(r.id));
  const label = (id: string) => {
    const r = rota.reps.find((x) => x.id === id);
    return `${names.get(id) ?? r?.name ?? "Someone"}${r?.level ? ` · ${LEVEL_LABEL[r.level]}` : ""}${offIds.has(id) ? " · off" : ""}`;
  };
  const set = (cid: string, list: StaffSlot[]) => setSlots((s) => ({ ...s, [cid]: list }));

  const save = useMutation({
    mutationFn: () => api.put<RotaDay>(`/staff/rota/${day}/slots`, { slots }),
    onSuccess: (r) => {
      qc.setQueryData<Rota>(["staff-rota", rota.weekStart], (x) => (x ? { ...x, days: x.days.map((y) => (y.day === day ? r : y)) } : x));
      qc.invalidateQueries({ queryKey: ["staff-today"] });
      toast.success(r.warnings.length ? `Saved, with ${r.warnings.length} thing${r.warnings.length > 1 ? "s" : ""} to check` : "Saved");
      onClose();
    },
  });

  return (
    <Modal
      open
      wide
      onClose={onClose}
      title={`Counters on ${shortDay(day)}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={save.isPending} onClick={() => save.mutate()}>
            Save
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        {save.isError && <Alert tone="danger">{errorMessage(save.error)}</Alert>}
        {d.published && <Alert tone="info">This day is published; staff see your changes once saved.</Alert>}
        {rota.counters.map((c) => {
          const list = slots[c.id] ?? [];
          return (
            <fieldset key={c.id} className="space-y-2">
              <legend className="text-sm font-semibold">
                {c.name}{" "}
                <span className="font-normal text-muted-foreground">
                  · {list.length} of {c.need}
                  {c.l1Only ? " · Level 1 only" : ""}
                </span>
              </legend>
              {list.map((s, i) => (
                <div key={s.userId} className="flex items-center gap-2">
                  <div className="min-w-0 flex-1 truncate text-sm">{label(s.userId)}</div>
                  <SelectInput
                    className="w-32"
                    aria-label="Place"
                    value={s.role}
                    onValueChange={(v) =>
                      set(
                        c.id,
                        list.map((x, j) => (j === i ? { ...x, role: v as SlotRole } : x)),
                      )
                    }
                    options={SLOT_ROLES.map((r) => ({ value: r, label: SLOT_LABEL[r] }))}
                  />
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`Remove from ${c.name}`}
                    onClick={() =>
                      set(
                        c.id,
                        list.filter((_, j) => j !== i),
                      )
                    }
                  >
                    <X className="size-4" aria-hidden />
                  </Button>
                </div>
              ))}
              {free.length > 0 && (
                <SelectInput
                  className="sm:w-72"
                  aria-label={`Add to ${c.name}`}
                  value=""
                  placeholder="+ Add someone"
                  onValueChange={(v) => v && set(c.id, [...list, { userId: v, role: "SUPPORT" }])}
                  options={free.map((r) => ({ value: r.id, label: label(r.id) }))}
                />
              )}
            </fieldset>
          );
        })}
        {free.length > 0 && (
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Plus className="size-3" aria-hidden />
            Not placed: {free.map((r) => label(r.id)).join(", ")}
          </p>
        )}
      </div>
    </Modal>
  );
}
