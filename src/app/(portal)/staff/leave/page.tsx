"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Plane, Plus, Trash2, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import {
  Alert,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  DatePicker,
  Empty,
  ErrorState,
  Field,
  HIDE_BELOW,
  Input,
  Modal,
  SelectInput,
  Table,
  TableSkeleton,
  Td,
  Th,
} from "@/components/ui";
import { TabIntro } from "@/components/section-tabs";
import { api, ApiError, errorMessage } from "@/lib/api";
import { day as fmtDay, storeToday } from "@/lib/orders";
import { addDays, LEAVE_TYPES, OFF_KIND_LABEL, OFF_STATUS_LABEL, OFF_STATUS_TONE, onStaff, useStaffPeople } from "@/lib/staff";
import type { OffKind, OffStatus, StaffOff } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useCan } from "@/providers/auth";

const span = (o: Pick<StaffOff, "fromDay" | "toDay">) =>
  o.fromDay === o.toDay ? fmtDay(o.fromDay) : `${fmtDay(o.fromDay)} to ${fmtDay(o.toDay)}`;
const days = (o: Pick<StaffOff, "fromDay" | "toDay">) => Math.round((Date.parse(o.toDay) - Date.parse(o.fromDay)) / 864e5) + 1;

/** Day offs and leave. A day off needs no approval; leave recorded by anyone but the owner waits for the owner. */
export default function LeavePage() {
  const can = useCan();
  const manage = can("staff.manage");
  const approve = can("staff.approve");
  const qc = useQueryClient();
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<StaffOff | null>(null);
  const [status, setStatus] = useState<"" | OffStatus>("");
  const [kind, setKind] = useState<"" | OffKind>("");
  const [userId, setUserId] = useState("");
  const { data: people } = useStaffPeople();
  const from = addDays(storeToday(), -60);

  const pending = useQuery({
    queryKey: ["staff-offs", "pending"],
    queryFn: () => api.get<StaffOff[]>("/staff/offs", { status: "PENDING" }),
  });
  const list = useQuery({
    queryKey: ["staff-offs", status, kind, userId],
    queryFn: () => api.get<StaffOff[]>("/staff/offs", { status, kind, userId, from: status === "PENDING" ? undefined : from }),
    placeholderData: keepPreviousData,
  });
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["staff-offs"] });
    qc.invalidateQueries({ queryKey: ["staff-today"] });
    qc.invalidateQueries({ queryKey: ["staff-rota"] });
    qc.invalidateQueries({ queryKey: ["staff-attendance"] });
  };
  const decide = useMutation({
    mutationFn: ({ id, status }: { id: string; status: "APPROVED" | "REJECTED" }) =>
      api.post<StaffOff>(`/staff/offs/${id}/decide`, { status }),
    onSuccess: (o) => {
      refresh();
      toast.success(`${o.user?.name ?? "Leave"}: ${o.status === "APPROVED" ? "approved" : "turned down"}`);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.delete(`/staff/offs/${id}`),
    onSuccess: () => {
      refresh();
      setRemoving(null);
      toast.success("Removed");
    },
  });

  return (
    <>
      <TabIntro
        actions={
          manage && (
            <Button icon={<Plus className="size-4" aria-hidden />} onClick={() => setAdding(true)}>
              Record day off or leave
            </Button>
          )
        }
      >
        Everyone earns one day off a week; unused ones are saved for later in the year. Leave is paid time off and needs the owner&apos;s
        approval. Staff can also ask for leave in the Staff app, and mark tomorrow off at the entrance tablet.
      </TabIntro>

      {pending.data && pending.data.length > 0 && (
        <Card title={`Waiting for the owner (${pending.data.length})`} className="mb-10">
          {!approve && <p className="mb-3 text-sm text-muted-foreground">Only the owner approves leave.</p>}
          <ul className="divide-y divide-border">
            {pending.data.map((o) => (
              <li key={o.id} className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1 text-sm">
                  <div className="font-medium">
                    {o.user.name} · {span(o)}{" "}
                    <span className="font-normal text-muted-foreground">
                      ({days(o)} day{days(o) > 1 ? "s" : ""}
                      {o.leaveType ? `, ${o.leaveType}` : ""})
                    </span>
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {o.recordedBy ? (o.recordedBy.id === o.userId ? "Asked by them" : `Recorded by ${o.recordedBy.name}`) : ""}
                    {o.note ? ` · ${o.note}` : ""}
                  </div>
                </div>
                {approve && (
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      icon={<Check className="size-4" aria-hidden />}
                      loading={decide.isPending && decide.variables?.id === o.id && decide.variables.status === "APPROVED"}
                      onClick={() => decide.mutate({ id: o.id, status: "APPROVED" })}
                    >
                      Approve
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      icon={<X className="size-4" aria-hidden />}
                      loading={decide.isPending && decide.variables?.id === o.id && decide.variables.status === "REJECTED"}
                      onClick={() => decide.mutate({ id: o.id, status: "REJECTED" })}
                    >
                      Turn down
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card padded={false}>
        <div className="flex flex-col gap-3 border-b border-border p-3 sm:flex-row sm:items-center">
          <SelectInput
            className="sm:w-52"
            aria-label="Person"
            value={userId}
            onValueChange={setUserId}
            options={[{ value: "", label: "Everyone" }, ...onStaff(people).map((p) => ({ value: p.id, label: p.name }))]}
          />
          <SelectInput
            className="sm:w-40"
            aria-label="Type"
            value={kind}
            onValueChange={(v) => setKind(v as OffKind | "")}
            options={[
              { value: "", label: "Day offs and leave" },
              { value: "DAY_OFF", label: "Day offs" },
              { value: "LEAVE", label: "Leave" },
            ]}
          />
          <SelectInput
            className="sm:w-48"
            aria-label="Status"
            value={status}
            onValueChange={(v) => setStatus(v as OffStatus | "")}
            options={[
              { value: "", label: "Any status" },
              ...(["PENDING", "APPROVED", "REJECTED"] as const).map((s) => ({ value: s, label: OFF_STATUS_LABEL[s] })),
            ]}
          />
          <span className="text-xs text-muted-foreground sm:ml-auto">From {fmtDay(from)} on</span>
        </div>
        {list.isLoading ? (
          <TableSkeleton rows={5} columns={4} />
        ) : list.error || !list.data ? (
          <div className="p-4">
            <ErrorState error={list.error} />
          </div>
        ) : !list.data.length ? (
          <Empty icon={Plane} title="No day offs or leave" description="Nothing recorded for this selection." />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Person</Th>
                <Th>When</Th>
                <Th className={HIDE_BELOW.md}>Recorded</Th>
                <Th className="text-right">Status</Th>
              </tr>
            </thead>
            <tbody>
              {list.data.map((o) => {
                const canRemove = manage && (o.kind === "DAY_OFF" || o.status === "PENDING" || approve);
                return (
                  <tr key={o.id} className={cn("hover:bg-accent/50", o.status === "REJECTED" && "text-muted-foreground")}>
                    <Td>
                      <div className="font-medium">{o.user.name}</div>
                      <div className="text-xs text-muted-foreground">
                        {OFF_KIND_LABEL[o.kind]}
                        {o.leaveType ? ` · ${o.leaveType}` : ""}
                      </div>
                    </Td>
                    <Td className="whitespace-nowrap">
                      {span(o)}
                      {o.note && <div className="max-w-64 truncate text-xs text-muted-foreground">{o.note}</div>}
                    </Td>
                    <Td className={cn(HIDE_BELOW.md, "text-sm text-muted-foreground")}>
                      {o.recordedBy ? (o.recordedBy.id === o.userId ? "By them" : o.recordedBy.name) : "—"}
                      {o.decidedBy && o.kind === "LEAVE" && <div className="text-xs">decided by {o.decidedBy.name}</div>}
                    </Td>
                    <Td className="text-right whitespace-nowrap">
                      <div className="flex items-center justify-end gap-2">
                        <Badge tone={OFF_STATUS_TONE[o.status]}>{OFF_STATUS_LABEL[o.status]}</Badge>
                        {canRemove && (
                          <Button variant="ghost" size="sm" aria-label="Remove" onClick={() => setRemoving(o)}>
                            <Trash2 className="size-4" aria-hidden />
                          </Button>
                        )}
                      </div>
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </Card>
      {adding && <OffDialog approve={approve} onClose={() => setAdding(false)} onSaved={refresh} />}
      <ConfirmDialog
        open={!!removing}
        onClose={() => (setRemoving(null), remove.reset())}
        title="Remove this?"
        description={
          removing
            ? `${removing.user.name}'s ${OFF_KIND_LABEL[removing.kind].toLowerCase()} ${span(removing)} will be removed. They count as expected at work those days.`
            : ""
        }
        confirmLabel="Remove"
        loading={remove.isPending}
        onConfirm={() => removing && remove.mutate(removing.id)}
      >
        {remove.isError && (
          <Alert tone="danger">
            {remove.error instanceof ApiError && remove.error.code === "OWNER_ONLY"
              ? "Only the owner can remove leave once it is decided."
              : errorMessage(remove.error)}
          </Alert>
        )}
      </ConfirmDialog>
    </>
  );
}

function OffDialog({ approve, onClose, onSaved }: { approve: boolean; onClose: () => void; onSaved: () => void }) {
  const { data: people } = useStaffPeople();
  const tomorrow = addDays(storeToday(), 1);
  const [userId, setUserId] = useState("");
  const [kind, setKind] = useState<OffKind>("DAY_OFF");
  const [fromDay, setFrom] = useState(tomorrow);
  const [toDay, setTo] = useState(tomorrow);
  const [leaveType, setLeaveType] = useState(LEAVE_TYPES[0]);
  const [note, setNote] = useState("");
  const save = useMutation({
    mutationFn: () =>
      api.post<StaffOff>("/staff/offs", {
        userId,
        kind,
        fromDay,
        toDay: kind === "DAY_OFF" ? fromDay : toDay,
        leaveType: kind === "LEAVE" ? leaveType : undefined,
        note,
      }),
    onSuccess: (o) => {
      onSaved();
      toast.success(o.status === "PENDING" ? "Leave recorded: waiting for the owner" : "Recorded");
      onClose();
    },
  });
  const err = save.error instanceof ApiError ? save.error : null;

  return (
    <Modal
      open
      onClose={onClose}
      title="Record day off or leave"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={!userId || !fromDay || (kind === "LEAVE" && toDay < fromDay)}
            loading={save.isPending}
            onClick={() => save.mutate()}
          >
            Record
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {save.isError && <Alert tone="danger">{errorMessage(save.error)}</Alert>}
        <Field label="Person" required error={err?.field("userId")}>
          <SelectInput
            value={userId}
            onValueChange={setUserId}
            placeholder="Choose"
            options={onStaff(people).map((p) => ({ value: p.id, label: p.name }))}
          />
        </Field>
        <Field label="Type" required>
          <SelectInput
            value={kind}
            onValueChange={(v) => setKind(v as OffKind)}
            options={[
              { value: "DAY_OFF", label: "Day off: one day, from their saved day offs" },
              { value: "LEAVE", label: "Leave: paid, one or more days" },
            ]}
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={kind === "DAY_OFF" ? "Day" : "From"} required error={err?.field("fromDay")}>
            <DatePicker value={fromDay} onChange={(v) => (setFrom(v), toDay < v && setTo(v))} />
          </Field>
          {kind === "LEAVE" && (
            <Field label="To (last day)" required error={err?.field("toDay")}>
              <DatePicker value={toDay} onChange={setTo} />
            </Field>
          )}
        </div>
        {kind === "LEAVE" && (
          <Field label="Reason">
            <SelectInput value={leaveType} onValueChange={setLeaveType} options={LEAVE_TYPES.map((t) => ({ value: t, label: t }))} />
          </Field>
        )}
        <Field label="Note">
          <Input value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} />
        </Field>
        {kind === "LEAVE" && !approve && <Alert tone="info">Leave you record waits for the owner to approve it.</Alert>}
      </div>
    </Modal>
  );
}
