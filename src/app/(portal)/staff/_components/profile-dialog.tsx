"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { Alert, Button, Checkbox, DatePicker, Field, Input, Modal, SelectInput } from "@/components/ui";
import { api, ApiError, errorMessage } from "@/lib/api";
import { KIND_HINT, KIND_LABEL, LEVEL_HINT, LEVEL_LABEL } from "@/lib/staff";
import type { StaffKind, StaffPerson } from "@/lib/types";

/**
 * Puts someone on the staff list, or changes how they fit the rota. Without it they can't mark attendance or open the
 * Staff app. Used on Staff → Setup and Team → Store staff.
 */
export function ProfileDialog({
  person,
  candidates = [],
  onClose,
}: {
  person: StaffPerson | null;
  candidates?: StaffPerson[];
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const p = person?.profile;
  const [userId, setUserId] = useState(person?.id ?? "");
  const [kind, setKind] = useState<StaffKind>(p?.kind ?? "REP");
  const [level, setLevel] = useState(String(p?.level ?? 3));
  const [carryStart, setCarry] = useState(String(p?.carryStart ?? 0));
  const [joinedOn, setJoined] = useState(p?.joinWeek ?? "");
  const [active, setActive] = useState(p?.isActive ?? true);
  const save = useMutation({
    mutationFn: () =>
      api.put(`/staff/people/${userId}`, {
        kind,
        level: kind === "REP" ? Number(level) : null,
        carryStart: Number(carryStart) || 0,
        joinedOn: joinedOn || undefined,
        isActive: active,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["staff-people"] });
      qc.invalidateQueries({ queryKey: ["staff-today"] });
      qc.invalidateQueries({ queryKey: ["staff-rota"] });
      qc.invalidateQueries({ queryKey: ["users"] });
      toast.success(person ? "Saved" : "Added to the staff");
      onClose();
    },
  });
  const err = save.error instanceof ApiError ? save.error : null;
  const chosen = person ?? candidates.find((c) => c.id === userId);

  return (
    <Modal
      open
      onClose={onClose}
      title={person ? person.name : "Add to the staff"}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={!userId} loading={save.isPending} onClick={() => save.mutate()}>
            {person ? "Save" : "Add"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {save.isError && <Alert tone="danger">{errorMessage(save.error)}</Alert>}
        {!person && (
          <Field label="Person" required hint="Store staff not on the staff list yet.">
            <SelectInput
              value={userId}
              onValueChange={setUserId}
              placeholder="Choose"
              options={candidates.map((c) => ({ value: c.id, label: c.name }))}
            />
          </Field>
        )}
        {chosen && !chosen.hasPin && (
          <Alert tone="warning">
            {chosen.name} has no PIN yet: give one on{" "}
            <Link href="/team/store-staff" className="font-medium underline">
              Team → Store staff
            </Link>{" "}
            so they can mark attendance.
          </Alert>
        )}
        <Field label="Works as" required hint={KIND_HINT[kind]} error={err?.field("kind")}>
          <SelectInput
            value={kind}
            onValueChange={(v) => setKind(v as StaffKind)}
            options={(Object.keys(KIND_LABEL) as StaffKind[]).map((k) => ({ value: k, label: KIND_LABEL[k] }))}
          />
        </Field>
        {kind === "REP" && (
          <Field label="Level" required hint={LEVEL_HINT[Number(level)]}>
            <SelectInput
              value={level}
              onValueChange={setLevel}
              options={[1, 2, 3].map((l) => ({ value: String(l), label: LEVEL_LABEL[l] }))}
            />
          </Field>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Joined" hint="Day offs are earned from that week.">
            <DatePicker value={joinedOn} onChange={setJoined} placeholder="This week" />
          </Field>
          <Field label="Day offs brought in" hint="Saved day offs they had when joining, this season." error={err?.field("carryStart")}>
            <Input type="number" min={0} max={60} value={carryStart} onChange={(e) => setCarry(e.target.value)} />
          </Field>
        </div>
        {person && (
          <Checkbox label="On the staff (untick when they leave; their history stays)" checked={active} onCheckedChange={setActive} />
        )}
      </div>
    </Modal>
  );
}
