"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Alert, Badge, Button, Field, Input, Modal, SelectInput } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { clock, mins, shortDay, SOURCE_LABEL, STATUS_LABEL, STATUS_TONE } from "@/lib/staff";
import type { Attendance, PunchRef, StaffOuting, StaffSettings } from "@/lib/types";
import { useCan } from "@/providers/auth";
import { StaffPhoto } from "../_components/photo";

/** One person's day: arriving, leaving and time out, with the tablet's photos; the office can correct the times. */
export function DayDialog({ data, userId, day, onClose }: { data: Attendance; userId: string; day: string; onClose: () => void }) {
  const manage = useCan()("staff.manage");
  const person = data.people.find((p) => p.userId === userId);
  const d = person?.days.find((x) => x.day === day);
  if (!person || !d) return null;
  return (
    <Modal open wide onClose={onClose} title={`${person.name} · ${shortDay(day)}`}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Badge tone={STATUS_TONE[d.status]}>{STATUS_LABEL[d.status]}</Badge>
          {d.in && d.in.lateBy > 0 && <span className="text-muted-foreground">{d.in.lateBy} min late</span>}
          {d.outMinutes > 0 && <span className="text-muted-foreground">· out of the shop {mins(d.outMinutes)}</span>}
        </div>
        <div className="grid gap-6 sm:grid-cols-2">
          <PunchRow label="Arrived" kind="IN" punch={d.in} userId={userId} day={day} manage={manage} />
          <PunchRow label="Left" kind="OUT" punch={d.out} userId={userId} day={day} manage={manage} />
        </div>
        <Outings outings={d.outings} userId={userId} day={day} manage={manage} />
      </div>
    </Modal>
  );
}

function useRefresh() {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: ["staff-attendance"] });
    qc.invalidateQueries({ queryKey: ["staff-today"] });
  };
}

function PunchRow(props: { label: string; kind: "IN" | "OUT"; punch: PunchRef | null; userId: string; day: string; manage: boolean }) {
  const { label, kind, punch, userId, day, manage } = props;
  const refresh = useRefresh();
  const [time, setTime] = useState(punch?.time ?? "");
  const save = useMutation({
    mutationFn: () =>
      punch ? api.patch(`/staff/punches/${punch.id}`, { atTime: time }) : api.post("/staff/punches", { userId, day, kind, atTime: time }),
    onSuccess: () => {
      refresh();
      toast.success(`${label} saved`);
    },
  });
  const remove = useMutation({
    mutationFn: () => api.delete(`/staff/punches/${punch!.id}`),
    onSuccess: () => {
      refresh();
      setTime("");
      toast.success(`${label} removed`);
    },
  });
  return (
    <div className="space-y-2">
      <div className="text-sm font-semibold">{label}</div>
      <div className="flex items-start gap-3">
        {punch?.photoId ? <StaffPhoto id={punch.photoId} alt={`${label} ${clock(punch.time)}`} className="size-20" /> : null}
        <div className="min-w-0 flex-1 text-sm">
          <div className="tabular text-lg font-semibold">{punch ? clock(punch.time) : "Not marked"}</div>
          {punch && <div className="text-xs text-muted-foreground">{SOURCE_LABEL[punch.source]}</div>}
        </div>
      </div>
      {manage && (
        <div className="space-y-2">
          {(save.isError || remove.isError) && <Alert tone="danger">{errorMessage(save.error ?? remove.error)}</Alert>}
          <div className="flex gap-2">
            <Input type="time" value={time} onChange={(e) => setTime(e.target.value)} aria-label={`${label} time`} className="w-32" />
            <Button
              variant="secondary"
              size="sm"
              disabled={!time || time === punch?.time}
              loading={save.isPending}
              onClick={() => save.mutate()}
            >
              {punch ? "Change" : "Add"}
            </Button>
            {punch && (
              <Button
                variant="ghost"
                size="sm"
                aria-label={`Remove ${label.toLowerCase()}`}
                loading={remove.isPending}
                onClick={() => remove.mutate()}
              >
                <Trash2 className="size-4" aria-hidden />
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function Outings({ outings, userId, day, manage }: { outings: StaffOuting[]; userId: string; day: string; manage: boolean }) {
  const [adding, setAdding] = useState(false);
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div className="text-sm font-semibold">Stepped out</div>
        {manage && !adding && (
          <Button variant="ghost" size="sm" onClick={() => setAdding(true)}>
            Add time out
          </Button>
        )}
      </div>
      {!outings.length && !adding && <p className="text-sm text-muted-foreground">Didn&apos;t step out.</p>}
      <ul className="divide-y divide-border">
        {outings.map((o) => (
          <OutingRow key={o.id} o={o} manage={manage} />
        ))}
      </ul>
      {adding && <AddOuting userId={userId} day={day} onDone={() => setAdding(false)} />}
    </div>
  );
}

function OutingRow({ o, manage }: { o: StaffOuting; manage: boolean }) {
  const refresh = useRefresh();
  const [outAt, setOutAt] = useState(o.outAt);
  const [backAt, setBackAt] = useState(o.backAt ?? "");
  const save = useMutation({
    mutationFn: () => api.patch(`/staff/outings/${o.id}`, { outAt, backAt: backAt || null }),
    onSuccess: () => {
      refresh();
      toast.success("Time out saved");
    },
  });
  const remove = useMutation({ mutationFn: () => api.delete(`/staff/outings/${o.id}`), onSuccess: refresh });
  const photos = [
    [o.photoOutId, "Going out"],
    [o.photoItemId, "Jewellery taken"],
    [o.photoBackId, "Back"],
  ].filter((x): x is [string, string] => !!x[0]);
  return (
    <li className="space-y-2 py-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">
          {o.icon} {o.reason}
        </span>
        <span className="tabular text-muted-foreground">
          {clock(o.outAt)} – {o.backAt ? clock(o.backAt) : "not marked back"}
        </span>
        {!o.work && <Badge>Personal</Badge>}
        {o.tookItem && <Badge tone={o.itemBackAt ? "success" : "danger"}>{o.itemBackAt ? "Jewellery back" : "Jewellery outside"}</Badge>}
        {o.source === "MANUAL" && <span className="text-xs text-muted-foreground">entered by the office</span>}
      </div>
      {o.note && <div className="text-muted-foreground">{o.note}</div>}
      {photos.length > 0 && (
        <div className="flex gap-2">
          {photos.map(([id, alt]) => (
            <StaffPhoto key={id} id={id} alt={`${o.reason}: ${alt}`} />
          ))}
        </div>
      )}
      {manage && (
        <>
          {(save.isError || remove.isError) && <Alert tone="danger">{errorMessage(save.error ?? remove.error)}</Alert>}
          <div className="flex flex-wrap items-center gap-2">
            <Input type="time" value={outAt} onChange={(e) => setOutAt(e.target.value)} aria-label="Went out" className="w-32" />
            <span className="text-muted-foreground">to</span>
            <Input type="time" value={backAt} onChange={(e) => setBackAt(e.target.value)} aria-label="Back" className="w-32" />
            <Button
              variant="secondary"
              size="sm"
              loading={save.isPending}
              disabled={outAt === o.outAt && backAt === (o.backAt ?? "")}
              onClick={() => save.mutate()}
            >
              Save
            </Button>
            <Button variant="ghost" size="sm" aria-label="Remove this time out" loading={remove.isPending} onClick={() => remove.mutate()}>
              <Trash2 className="size-4" aria-hidden />
            </Button>
          </div>
        </>
      )}
    </li>
  );
}

function AddOuting({ userId, day, onDone }: { userId: string; day: string; onDone: () => void }) {
  const refresh = useRefresh();
  const { data: settings } = useQuery({ queryKey: ["staff-settings"], queryFn: () => api.get<StaffSettings>("/staff/settings") });
  const reasons = (settings?.reasons ?? []).filter((r) => r.isActive);
  const [reasonId, setReasonId] = useState("");
  const [outAt, setOutAt] = useState("");
  const [backAt, setBackAt] = useState("");
  const [note, setNote] = useState("");
  const add = useMutation({
    mutationFn: () => api.post("/staff/outings", { userId, day, reasonId, outAt, backAt: backAt || null, note }),
    onSuccess: () => {
      refresh();
      toast.success("Time out added");
      onDone();
    },
  });
  return (
    <div className="space-y-3 rounded-lg border border-border p-3">
      {add.isError && <Alert tone="danger">{errorMessage(add.error)}</Alert>}
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Why" required>
          <SelectInput
            value={reasonId}
            onValueChange={setReasonId}
            placeholder="Choose"
            options={reasons.map((r) => ({ value: r.id, label: `${r.icon} ${r.name}` }))}
          />
        </Field>
        <Field label="Went out" required>
          <Input type="time" value={outAt} onChange={(e) => setOutAt(e.target.value)} />
        </Field>
        <Field label="Back">
          <Input type="time" value={backAt} onChange={(e) => setBackAt(e.target.value)} />
        </Field>
      </div>
      <Field label="Note">
        <Input value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
      </Field>
      <div className="flex justify-end gap-2">
        <Button variant="secondary" size="sm" onClick={onDone}>
          Cancel
        </Button>
        <Button size="sm" disabled={!reasonId || !outAt} loading={add.isPending} onClick={() => add.mutate()}>
          Add
        </Button>
      </div>
    </div>
  );
}
