"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ClipboardCheck, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import {
  Alert,
  Badge,
  Button,
  Card,
  Checkbox,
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
  Textarea,
  Th,
} from "@/components/ui";
import { TabIntro } from "@/components/section-tabs";
import { api, errorMessage } from "@/lib/api";
import { day as fmtDay } from "@/lib/orders";
import { onStaff, TASK_STATUS_LABEL, TASK_STATUS_TONE, useStaffPeople } from "@/lib/staff";
import type { StaffTask, TaskStatus } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useCan } from "@/providers/auth";

const STATUSES: TaskStatus[] = ["TODO", "DOING", "DONE"];

/** Work given to people, and what they noted themselves in the Staff app or at the tablet. */
export default function TasksPage() {
  const manage = useCan()("staff.manage");
  const qc = useQueryClient();
  const [userId, setUserId] = useState("");
  const [all, setAll] = useState(false);
  const [editing, setEditing] = useState<StaffTask | "new" | null>(null);
  const [removing, setRemoving] = useState<StaffTask | null>(null);
  const { data: people } = useStaffPeople();
  const { data, isLoading, isFetching, error } = useQuery({
    queryKey: ["staff-tasks", userId, all],
    queryFn: () => api.get<StaffTask[]>("/staff/tasks", { userId, show: all ? "all" : "open" }),
    placeholderData: keepPreviousData,
  });
  const status = useMutation({
    mutationFn: ({ id, status }: { id: string; status: TaskStatus }) => api.patch(`/staff/tasks/${id}`, { status }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["staff-tasks"] }),
    onError: (e) => toast.error(errorMessage(e)),
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.delete(`/staff/tasks/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["staff-tasks"] });
      setRemoving(null);
      toast.success("Task removed");
    },
  });

  return (
    <>
      <TabIntro
        actions={
          manage && (
            <Button icon={<Plus className="size-4" aria-hidden />} onClick={() => setEditing("new")}>
              Give a task
            </Button>
          )
        }
      >
        People see their tasks in the Staff app and at the entrance tablet, and mark them doing or done. They can also note what they are
        working on themselves.
      </TabIntro>
      <Card padded={false}>
        <div className="flex flex-col gap-3 border-b border-border p-3 sm:flex-row sm:items-center">
          <SelectInput
            className="sm:w-52"
            aria-label="Person"
            value={userId}
            onValueChange={setUserId}
            options={[{ value: "", label: "Everyone" }, ...onStaff(people).map((p) => ({ value: p.id, label: p.name }))]}
          />
          <Checkbox label="Show all finished tasks" checked={all} onCheckedChange={setAll} />
        </div>
        {isLoading ? (
          <TableSkeleton rows={5} columns={4} />
        ) : error || !data ? (
          <div className="p-4">
            <ErrorState error={error} />
          </div>
        ) : !data.length ? (
          <Empty
            icon={ClipboardCheck}
            title="No tasks"
            description={all ? undefined : "Open tasks, and those finished in the last week, show here."}
          />
        ) : (
          <div className={isFetching ? "opacity-60 transition-opacity" : "transition-opacity"} aria-busy={isFetching}>
            <Table>
              <thead>
                <tr>
                  <Th>Task</Th>
                  <Th className={HIDE_BELOW.sm}>For</Th>
                  <Th className={HIDE_BELOW.md}>Due</Th>
                  <Th className="text-right">Status</Th>
                </tr>
              </thead>
              <tbody>
                {data.map((t) => (
                  <tr key={t.id} className={cn("hover:bg-accent/50", t.status === "DONE" && "text-muted-foreground")}>
                    <Td>
                      {manage ? (
                        <button type="button" className="text-left font-medium hover:underline" onClick={() => setEditing(t)}>
                          {t.title}
                        </button>
                      ) : (
                        <span className="font-medium">{t.title}</span>
                      )}
                      {t.details && <div className="max-w-96 text-xs text-muted-foreground">{t.details}</div>}
                      <div className="text-xs text-muted-foreground sm:hidden">{t.user.name}</div>
                    </Td>
                    <Td className={HIDE_BELOW.sm}>
                      {t.user.name}
                      <div className="text-xs text-muted-foreground">
                        {t.createdById === t.userId ? "noted by them" : t.createdBy ? `from ${t.createdBy.name}` : ""}
                      </div>
                    </Td>
                    <Td className={cn(HIDE_BELOW.md, "whitespace-nowrap", t.overdue && "font-semibold text-destructive")}>
                      {t.due ? fmtDay(t.due) : "—"}
                      {t.overdue && <div className="text-xs">overdue</div>}
                    </Td>
                    <Td className="text-right whitespace-nowrap">
                      <div className="flex items-center justify-end gap-2">
                        {manage ? (
                          <SelectInput
                            className="w-28"
                            aria-label="Status"
                            value={t.status}
                            onValueChange={(v) => status.mutate({ id: t.id, status: v as TaskStatus })}
                            options={STATUSES.map((s) => ({ value: s, label: TASK_STATUS_LABEL[s] }))}
                          />
                        ) : (
                          <Badge tone={TASK_STATUS_TONE[t.status]}>{TASK_STATUS_LABEL[t.status]}</Badge>
                        )}
                        {manage && (
                          <Button variant="ghost" size="sm" aria-label="Remove task" onClick={() => setRemoving(t)}>
                            <Trash2 className="size-4" aria-hidden />
                          </Button>
                        )}
                      </div>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </div>
        )}
      </Card>
      {editing && <TaskDialog task={editing === "new" ? null : editing} defaultUser={userId} onClose={() => setEditing(null)} />}
      <ConfirmDialog
        open={!!removing}
        onClose={() => setRemoving(null)}
        title="Remove this task?"
        description={removing ? `"${removing.title}" for ${removing.user.name} will be removed.` : ""}
        confirmLabel="Remove task"
        loading={remove.isPending}
        onConfirm={() => removing && remove.mutate(removing.id)}
      />
    </>
  );
}

function TaskDialog({ task, defaultUser, onClose }: { task: StaffTask | null; defaultUser: string; onClose: () => void }) {
  const qc = useQueryClient();
  const { data: people } = useStaffPeople();
  const [title, setTitle] = useState(task?.title ?? "");
  const [details, setDetails] = useState(task?.details ?? "");
  const [userId, setUserId] = useState(task?.userId ?? defaultUser);
  const [due, setDue] = useState(task?.due ?? "");
  const save = useMutation({
    mutationFn: () => {
      const body = { title, details, userId, due: due || null };
      return task ? api.patch(`/staff/tasks/${task.id}`, body) : api.post("/staff/tasks", body);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["staff-tasks"] });
      toast.success(task ? "Task saved" : "Task given");
      onClose();
    },
  });
  return (
    <Modal
      open
      onClose={onClose}
      title={task ? "Task" : "Give a task"}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={!title.trim() || !userId} loading={save.isPending} onClick={() => save.mutate()}>
            {task ? "Save" : "Give task"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {save.isError && <Alert tone="danger">{errorMessage(save.error)}</Alert>}
        <Field label="What" required>
          <Input value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Count the silver stock" />
        </Field>
        <Field label="Details">
          <Textarea value={details} maxLength={1000} rows={3} onChange={(e) => setDetails(e.target.value)} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="For" required>
            <SelectInput
              value={userId}
              onValueChange={setUserId}
              placeholder="Choose"
              options={onStaff(people).map((p) => ({ value: p.id, label: p.name }))}
            />
          </Field>
          <Field label="Due">
            <DatePicker value={due} onChange={setDue} />
          </Field>
        </div>
      </div>
    </Modal>
  );
}
