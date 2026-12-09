"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, UserPlus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import {
  Alert,
  Badge,
  Button,
  Card,
  Checkbox,
  Empty,
  ErrorState,
  Field,
  HIDE_BELOW,
  Input,
  Modal,
  SelectInput,
  Spinner,
  Table,
  Td,
  Th,
} from "@/components/ui";
import { TabIntro } from "@/components/section-tabs";
import { ProfileDialog } from "../_components/profile-dialog";
import { api, ApiError, errorMessage } from "@/lib/api";
import { day as fmtDay } from "@/lib/orders";
import { ASKS_LABEL, clock, useStaffPeople, who } from "@/lib/staff";
import type { OutAsks, OutReason, StaffCounter, StaffPerson, StaffSettings } from "@/lib/types";
import { cn } from "@/lib/utils";

/** Who is on the staff and how they fit the rota, the shop's hours, its counters and the reasons for stepping out. */
export default function StaffSetupPage() {
  const {
    data: settings,
    isLoading,
    error,
  } = useQuery({ queryKey: ["staff-settings"], queryFn: () => api.get<StaffSettings>("/staff/settings") });
  return (
    <div className="space-y-12">
      <PeopleCard />
      {isLoading ? (
        <Spinner />
      ) : error || !settings ? (
        <ErrorState error={error} />
      ) : (
        <>
          <HoursCard settings={settings} key={`${settings.openTime}-${settings.closeTime}`} />
          <CountersCard counters={settings.counters} />
          <ReasonsCard reasons={settings.reasons} />
        </>
      )}
    </div>
  );
}

// ---- People ----

function PeopleCard() {
  const { data, isLoading, error } = useStaffPeople();
  const [editing, setEditing] = useState<StaffPerson | null>(null);
  const staff = (data ?? []).filter((p) => p.profile);

  return (
    <section>
      <TabIntro
        actions={
          <Link
            href="/team/store-staff"
            className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground hover:bg-primary/90"
          >
            <UserPlus className="size-4" aria-hidden />
            Add store staff
          </Link>
        }
      >
        The store staff: they mark attendance with their PIN at the entrance tablet and use the store apps. Add them and give them PINs on{" "}
        <Link href="/team/store-staff" className="text-primary underline-offset-2 hover:underline">
          Team → Store staff
        </Link>
        ; here you set how each fits the rota.
      </TabIntro>
      <Card title="People on the staff" padded={false}>
        {isLoading ? (
          <Spinner />
        ) : error ? (
          <div className="p-4">
            <ErrorState error={error} />
          </div>
        ) : !staff.length ? (
          <Empty icon={UserPlus} title="No store staff yet" description="Add the people who work in the shop on Team → Store staff." />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Person</Th>
                <Th className={HIDE_BELOW.md}>Joined</Th>
                <Th className="text-right">Saved day offs</Th>
              </tr>
            </thead>
            <tbody>
              {staff.map((p) => {
                const left = !p.profile!.isActive || !p.isActive;
                return (
                  <tr key={p.id} className={cn("hover:bg-accent/50", left && "text-muted-foreground")}>
                    <Td>
                      <button type="button" className="text-left font-medium hover:underline" onClick={() => setEditing(p)}>
                        {p.name}
                      </button>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                        {who(p.profile!)}
                        {left && <Badge>Left</Badge>}
                        {!p.hasPin && !left && (
                          <Link href="/team/store-staff" className="font-medium text-destructive hover:underline">
                            No PIN yet
                          </Link>
                        )}
                      </div>
                    </Td>
                    <Td className={cn(HIDE_BELOW.md, "text-sm whitespace-nowrap")}>week of {fmtDay(p.profile!.joinWeek)}</Td>
                    <Td className="tabular text-right">{left ? "—" : p.profile!.savedDayOffs}</Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </Card>
      {editing && <ProfileDialog person={editing} onClose={() => setEditing(null)} />}
    </section>
  );
}

// ---- Shop hours ----

function HoursCard({ settings }: { settings: StaffSettings }) {
  const qc = useQueryClient();
  const [openTime, setOpen] = useState(settings.openTime);
  const [closeTime, setClose] = useState(settings.closeTime);
  const save = useMutation({
    mutationFn: () => api.put("/staff/settings/hours", { openTime, closeTime }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["staff-settings"] });
      toast.success("Shop hours saved");
    },
  });
  return (
    <Card title="Shop hours">
      <p className="mb-4 text-sm text-muted-foreground">
        Arriving after opening counts as late. If someone forgets to mark leaving, the day is closed at closing time (now{" "}
        {clock(settings.openTime)} to {clock(settings.closeTime)}).
      </p>
      {save.isError && (
        <div className="mb-3">
          <Alert tone="danger">{errorMessage(save.error)}</Alert>
        </div>
      )}
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Opens">
          <Input type="time" value={openTime} onChange={(e) => setOpen(e.target.value)} className="w-36" />
        </Field>
        <Field label="Closes">
          <Input type="time" value={closeTime} onChange={(e) => setClose(e.target.value)} className="w-36" />
        </Field>
        <Button
          variant="secondary"
          disabled={!openTime || !closeTime || (openTime === settings.openTime && closeTime === settings.closeTime)}
          loading={save.isPending}
          onClick={() => save.mutate()}
        >
          Save hours
        </Button>
      </div>
    </Card>
  );
}

// ---- Counters ----

function CountersCard({ counters }: { counters: StaffCounter[] }) {
  const [editing, setEditing] = useState<StaffCounter | "new" | null>(null);
  return (
    <Card
      title="Counters"
      padded={false}
      actions={
        <Button variant="secondary" size="sm" icon={<Plus className="size-4" aria-hidden />} onClick={() => setEditing("new")}>
          Add counter
        </Button>
      }
    >
      {!counters.length ? (
        <Empty title="No counters yet" description="Add each counter reps stand at, with how many it needs on a normal day." />
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>Counter</Th>
              <Th className="text-right">Reps needed</Th>
              <Th className={HIDE_BELOW.sm}>Who</Th>
            </tr>
          </thead>
          <tbody>
            {counters.map((c) => (
              <tr key={c.id} className={cn("hover:bg-accent/50", !c.isActive && "text-muted-foreground")}>
                <Td>
                  <button type="button" className="flex items-center gap-2 font-medium hover:underline" onClick={() => setEditing(c)}>
                    {c.name} <span className="text-xs font-normal text-muted-foreground">{c.short}</span>
                    {!c.isActive && <Badge>Not in use</Badge>}
                  </button>
                </Td>
                <Td className="tabular text-right">{c.need}</Td>
                <Td className={cn(HIDE_BELOW.sm, "text-sm text-muted-foreground")}>{c.l1Only ? "Level 1 reps only" : "Any rep"}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      {editing && (
        <CounterDialog counter={editing === "new" ? null : editing} nextSort={counters.length + 1} onClose={() => setEditing(null)} />
      )}
    </Card>
  );
}

function CounterDialog({ counter, nextSort, onClose }: { counter: StaffCounter | null; nextSort: number; onClose: () => void }) {
  const qc = useQueryClient();
  const [name, setName] = useState(counter?.name ?? "");
  const [short, setShort] = useState(counter?.short ?? "");
  const [need, setNeed] = useState(String(counter?.need ?? 2));
  const [sort, setSort] = useState(String(counter?.sort ?? nextSort));
  const [l1Only, setL1] = useState(counter?.l1Only ?? false);
  const [active, setActive] = useState(counter?.isActive ?? true);
  const save = useMutation({
    mutationFn: () => {
      const body = {
        name,
        short: short || name.slice(0, 3).toUpperCase(),
        need: Number(need),
        sort: Number(sort) || 0,
        l1Only,
        isActive: active,
      };
      return counter ? api.put(`/staff/counters/${counter.id}`, body) : api.post("/staff/counters", body);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["staff-settings"] });
      qc.invalidateQueries({ queryKey: ["staff-rota"] });
      toast.success("Counter saved");
      onClose();
    },
  });
  const err = save.error instanceof ApiError ? save.error : null;
  return (
    <Modal
      open
      onClose={onClose}
      title={counter ? counter.name : "Add a counter"}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={!name.trim() || !(Number(need) >= 1)} loading={save.isPending} onClick={() => save.mutate()}>
            Save
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {save.isError && <Alert tone="danger">{errorMessage(save.error)}</Alert>}
        <div className="grid gap-4 sm:grid-cols-[1fr_8rem]">
          <Field label="Name" required error={err?.field("name")}>
            <Input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="e.g. Chain" />
          </Field>
          <Field label="Short" hint="Up to 6 letters" error={err?.field("short")}>
            <Input value={short} maxLength={6} onChange={(e) => setShort(e.target.value.toUpperCase())} />
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Reps needed" required error={err?.field("need")}>
            <Input type="number" min={1} max={20} value={need} onChange={(e) => setNeed(e.target.value)} />
          </Field>
          <Field label="Order" hint="Smaller comes first">
            <Input type="number" min={0} value={sort} onChange={(e) => setSort(e.target.value)} />
          </Field>
        </div>
        <Checkbox label="Level 1 reps only (e.g. diamonds)" checked={l1Only} onCheckedChange={setL1} />
        {counter && <Checkbox label="In use" checked={active} onCheckedChange={setActive} />}
      </div>
    </Modal>
  );
}

// ---- Going-out reasons ----

function ReasonsCard({ reasons }: { reasons: OutReason[] }) {
  const [editing, setEditing] = useState<OutReason | "new" | null>(null);
  return (
    <Card
      title="Reasons for stepping out"
      padded={false}
      actions={
        <Button variant="secondary" size="sm" icon={<Plus className="size-4" aria-hidden />} onClick={() => setEditing("new")}>
          Add reason
        </Button>
      }
    >
      <p className="px-0 pt-4 pb-2 text-sm text-muted-foreground">
        The entrance tablet shows these as buttons when someone steps out. Polishing and repair trips ask for a picture of the jewellery,
        which then shows as outside until it is brought back.
      </p>
      {!reasons.length ? (
        <Empty title="No reasons yet" />
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>Reason</Th>
              <Th className={HIDE_BELOW.sm}>Tablet asks</Th>
              <Th className="text-right">Counts as</Th>
            </tr>
          </thead>
          <tbody>
            {reasons.map((r) => (
              <tr key={r.id} className={cn("hover:bg-accent/50", !r.isActive && "text-muted-foreground")}>
                <Td>
                  <button type="button" className="flex items-center gap-2 font-medium hover:underline" onClick={() => setEditing(r)}>
                    <span aria-hidden>{r.icon}</span> {r.name}
                    {!r.isActive && <Badge>Not in use</Badge>}
                  </button>
                </Td>
                <Td className={cn(HIDE_BELOW.sm, "text-sm text-muted-foreground")}>
                  {ASKS_LABEL[r.asks]}
                  {r.asks !== "NONE" && <div className="text-xs">“{r.question}”</div>}
                </Td>
                <Td className="text-right text-sm">{r.work ? "Shop work" : "Personal"}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      {editing && (
        <ReasonDialog reason={editing === "new" ? null : editing} nextSort={reasons.length + 1} onClose={() => setEditing(null)} />
      )}
    </Card>
  );
}

function ReasonDialog({ reason, nextSort, onClose }: { reason: OutReason | null; nextSort: number; onClose: () => void }) {
  const qc = useQueryClient();
  const [name, setName] = useState(reason?.name ?? "");
  const [icon, setIcon] = useState(reason?.icon ?? "📍");
  const [asks, setAsks] = useState<OutAsks>(reason?.asks ?? "NONE");
  const [question, setQuestion] = useState(reason?.question ?? "Where are you going?");
  const [work, setWork] = useState(reason?.work ?? true);
  const [sort, setSort] = useState(String(reason?.sort ?? nextSort));
  const [active, setActive] = useState(reason?.isActive ?? true);
  const save = useMutation({
    mutationFn: () => {
      const body = {
        name,
        icon: icon || "📍",
        asks,
        question: question || "Where are you going?",
        work,
        sort: Number(sort) || 0,
        isActive: active,
      };
      return reason ? api.put(`/staff/out-reasons/${reason.id}`, body) : api.post("/staff/out-reasons", body);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["staff-settings"] });
      toast.success("Reason saved");
      onClose();
    },
  });
  const err = save.error instanceof ApiError ? save.error : null;
  return (
    <Modal
      open
      onClose={onClose}
      title={reason ? reason.name : "Add a reason"}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={!name.trim()} loading={save.isPending} onClick={() => save.mutate()}>
            Save
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {save.isError && <Alert tone="danger">{errorMessage(save.error)}</Alert>}
        <div className="grid gap-4 sm:grid-cols-[5rem_1fr]">
          <Field label="Icon" error={err?.field("icon")}>
            <Input value={icon} maxLength={8} onChange={(e) => setIcon(e.target.value)} />
          </Field>
          <Field label="Name" required error={err?.field("name")}>
            <Input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="e.g. Bank" />
          </Field>
        </div>
        <Field
          label="The tablet asks"
          hint={asks === "ITEM" ? "Also counts the piece as outside until it's marked brought back." : undefined}
        >
          <SelectInput
            value={asks}
            onValueChange={(v) => setAsks(v as OutAsks)}
            options={(Object.keys(ASKS_LABEL) as OutAsks[]).map((a) => ({ value: a, label: ASKS_LABEL[a] }))}
          />
        </Field>
        {asks !== "NONE" && (
          <Field label="Question" error={err?.field("question")}>
            <Input value={question} maxLength={120} onChange={(e) => setQuestion(e.target.value)} />
          </Field>
        )}
        <Field label="Order" hint="Smaller comes first">
          <Input type="number" min={0} value={sort} onChange={(e) => setSort(e.target.value)} className="w-28" />
        </Field>
        <Checkbox label="Shop work (untick for personal, e.g. tea)" checked={work} onCheckedChange={setWork} />
        {reason && <Checkbox label="In use" checked={active} onCheckedChange={setActive} />}
      </div>
    </Modal>
  );
}
