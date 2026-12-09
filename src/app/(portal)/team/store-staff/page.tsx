"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { MoreHorizontal, Trash2, UserPlus, UserX } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button as ShadcnButton } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import {
  Alert,
  Badge,
  Button,
  ConfirmDialog,
  DatePicker,
  Empty,
  ErrorState,
  Field,
  HIDE_BELOW,
  Input,
  Modal,
  RequiredNote,
  SelectInput,
  Table,
  TableSkeleton,
  Td,
  Th,
} from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { date } from "@/lib/format";
import { KIND_HINT, KIND_LABEL, LEVEL_HINT, LEVEL_LABEL, who } from "@/lib/staff";
import type { StaffKind, StaffPerson, User } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useCan } from "@/providers/auth";
import { ProfileDialog } from "../../staff/_components/profile-dialog";
import { PinDialog } from "../_components/pin-dialog";
import { TabIntro } from "../_components/team-tabs";

/**
 * Shop staff who use the store apps (Orders, Vendors, Staff, the entrance tablet) with a PIN. They all have the one
 * Store staff role and never sign in to the portal; portal users are a separate list.
 */
export default function StoreStaffPage() {
  const qc = useQueryClient();
  const can = useCan();
  const [adding, setAdding] = useState(false);
  const [pinFor, setPinFor] = useState<User | null>(null);
  const [clearPinFor, setClearPinFor] = useState<User | null>(null);
  const [detailsFor, setDetailsFor] = useState<StaffPerson | null>(null);
  const [disableFor, setDisableFor] = useState<User | null>(null);
  const [deleteFor, setDeleteFor] = useState<User | null>(null);

  const users = useQuery({ queryKey: ["users"], queryFn: () => api.get<User[]>("/users") });
  const people = useQuery({
    queryKey: ["staff-people"],
    queryFn: () => api.get<StaffPerson[]>("/staff/people"),
    enabled: can("staff.view"),
  });
  const staff = (users.data ?? []).filter((u) => u.storeStaff);
  const profileOf = (id: string) => people.data?.find((p) => p.id === id);

  const done = (msg: string) => {
    qc.invalidateQueries({ queryKey: ["users"] });
    qc.invalidateQueries({ queryKey: ["staff-people"] });
    toast.success(msg);
  };
  const clearPin = useMutation({
    mutationFn: (u: User) => api.delete(`/users/${u.id}/pin`),
    onSuccess: (_, u) => {
      setClearPinFor(null);
      done(`${u.name}'s PIN is removed`);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const toggle = useMutation({
    mutationFn: (u: User) => api.patch(`/users/${u.id}`, { isActive: !u.isActive }),
    onSuccess: (_, u) => {
      setDisableFor(null);
      done(u.isActive ? `${u.name} can no longer use the store apps` : `${u.name} can use the store apps again`);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const remove = useMutation({
    mutationFn: (u: User) => api.delete(`/users/${u.id}`),
    onSuccess: (_, u) => {
      setDeleteFor(null);
      done(`${u.name} is deleted`);
    },
    // Someone with history is kept; the server says what they have on record.
    onError: (e) => {
      setDeleteFor(null);
      toast.error(errorMessage(e), { duration: 10_000 });
    },
  });

  return (
    <>
      <TabIntro
        actions={
          <Button icon={<UserPlus className="size-4" />} onClick={() => setAdding(true)}>
            Add store staff
          </Button>
        }
      >
        Shop staff who use the Orders, Vendors and Staff apps and the entrance tablet with a PIN. They all have the same access to the store
        apps; approving leave stays with the owner here in the portal. They don&apos;t sign in to the portal.
      </TabIntro>
      {users.isLoading ? (
        <TableSkeleton rows={3} columns={4} />
      ) : users.error ? (
        <ErrorState error={users.error} />
      ) : !staff.length ? (
        <Empty icon={UserPlus} title="No store staff yet" description="Add the people who work in the shop, then give each a PIN." />
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>Name</Th>
              <Th className={HIDE_BELOW.sm}>Works as</Th>
              <Th className={HIDE_BELOW.md}>PIN</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {staff.map((u) => {
              const p = profileOf(u.id);
              const left = p?.profile && !p.profile.isActive;
              return (
                <tr key={u.id} className={cn(!u.isActive && "text-muted-foreground")}>
                  <Td>
                    <div className="flex items-center gap-2 font-medium">
                      {u.name}
                      {!u.isActive && <Badge tone="danger">Disabled</Badge>}
                      {left && <Badge>Left</Badge>}
                    </div>
                    <div className="text-xs text-muted-foreground sm:hidden">{p?.profile ? who(p.profile) : ""}</div>
                    <div className="text-xs text-muted-foreground md:hidden">
                      {u.pinSetAt ? `${u.pinLength}-digit PIN` : <span className="font-medium text-foreground">No PIN yet</span>}
                    </div>
                  </Td>
                  <Td className={HIDE_BELOW.sm}>{p?.profile ? who(p.profile) : "—"}</Td>
                  <Td className={HIDE_BELOW.md}>
                    {u.pinSetAt ? (
                      <span className="text-muted-foreground">
                        {u.pinLength} digits · set {date(u.pinSetAt)}
                      </span>
                    ) : (
                      <Button size="sm" variant="secondary" onClick={() => setPinFor(u)}>
                        Give a PIN
                      </Button>
                    )}
                  </Td>
                  <Td className="text-right">
                    <DropdownMenu>
                      <DropdownMenuTrigger render={<ShadcnButton variant="ghost" size="icon-sm" aria-label={`Actions for ${u.name}`} />}>
                        <MoreHorizontal />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => setPinFor(u)}>{u.pinSetAt ? "New PIN…" : "Give a PIN…"}</DropdownMenuItem>
                        {u.pinSetAt && <DropdownMenuItem onClick={() => setClearPinFor(u)}>Remove PIN…</DropdownMenuItem>}
                        {p && can("staff.manage") && (
                          <DropdownMenuItem onClick={() => setDetailsFor(p)}>Works as, level, left…</DropdownMenuItem>
                        )}
                        {u.isActive ? (
                          <DropdownMenuItem variant="destructive" onClick={() => setDisableFor(u)}>
                            Disable…
                          </DropdownMenuItem>
                        ) : (
                          <DropdownMenuItem onClick={() => toggle.mutate(u)}>Enable</DropdownMenuItem>
                        )}
                        <DropdownMenuItem variant="destructive" onClick={() => setDeleteFor(u)}>
                          Delete…
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </Td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      )}

      {adding && (
        <AddStoreStaffDialog
          onClose={() => setAdding(false)}
          onAdded={(u) => {
            setAdding(false);
            setPinFor(u);
          }}
        />
      )}
      {pinFor && <PinDialog user={pinFor} onClose={() => setPinFor(null)} />}
      {detailsFor && <ProfileDialog person={detailsFor} onClose={() => setDetailsFor(null)} />}
      <ConfirmDialog
        open={!!clearPinFor}
        onClose={() => setClearPinFor(null)}
        title={`Remove ${clearPinFor?.name ?? "their"} PIN?`}
        description="Any store app they have open is closed, and they can't open one or mark attendance until you give them a new PIN."
        confirmLabel="Remove PIN"
        loading={clearPin.isPending}
        onConfirm={() => clearPinFor && clearPin.mutate(clearPinFor)}
      />
      <ConfirmDialog
        open={!!deleteFor}
        onClose={() => setDeleteFor(null)}
        title={`Delete ${deleteFor?.name ?? "them"}?`}
        description="For someone added by mistake: they are removed completely, with their tasks and places on the rota. Someone with attendance, leave, orders or vendor entries on record can't be deleted; disable them and mark them as left instead, so their history stays."
        confirmLabel="Delete"
        icon={<Trash2 className="size-4" />}
        loading={remove.isPending}
        onConfirm={() => deleteFor && remove.mutate(deleteFor)}
      />
      <ConfirmDialog
        open={!!disableFor}
        onClose={() => setDisableFor(null)}
        title={`Disable ${disableFor?.name ?? "them"}?`}
        description="Their PIN stops working straight away: no store apps, no attendance. Their history is kept. If they have left the shop, also mark them as left (Works as, level, left…)."
        confirmLabel="Disable"
        icon={<UserX className="size-4" />}
        loading={toggle.isPending}
        onConfirm={() => disableFor && toggle.mutate(disableFor)}
      />
    </>
  );
}

function AddStoreStaffDialog({ onClose, onAdded }: { onClose: () => void; onAdded: (u: User) => void }) {
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [kind, setKind] = useState<StaffKind>("REP");
  const [level, setLevel] = useState("3");
  const [joinedOn, setJoined] = useState("");
  const add = useMutation({
    mutationFn: () =>
      api.post<User>("/users/store-staff", {
        name: name.trim(),
        kind,
        level: kind === "REP" ? Number(level) : null,
        joinedOn: joinedOn || undefined,
      }),
    onSuccess: (u) => {
      qc.invalidateQueries({ queryKey: ["users"] });
      qc.invalidateQueries({ queryKey: ["staff-people"] });
      toast.success(`${u.name} added. Now give them a PIN.`);
      onAdded(u);
    },
  });
  return (
    <Modal
      open
      onClose={onClose}
      title="Add store staff"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={name.trim().length < 2} loading={add.isPending} onClick={() => add.mutate()}>
            Add and make a PIN
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {add.isError && <Alert tone="danger">{errorMessage(add.error)}</Alert>}
        <Field label="Name" required>
          <Input value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        </Field>
        <Field label="Works as" required hint={KIND_HINT[kind]}>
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
        <Field label="Joined" hint="Day offs are earned from that week. Leave empty for this week.">
          <DatePicker value={joinedOn} onChange={setJoined} placeholder="This week" />
        </Field>
        <p className="text-sm text-muted-foreground">They get every store app with their PIN. You make the PIN next.</p>
        <RequiredNote />
      </div>
    </Modal>
  );
}
