"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ChevronLeft, ChevronRight, Pencil, Send, Sparkles, Wand2 } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { toast } from "sonner";
import { Alert, Badge, Button, Card, Empty, ErrorState, PageSkeleton, SelectInput, Spinner } from "@/components/ui";
import { TabIntro } from "@/components/section-tabs";
import { api, errorMessage } from "@/lib/api";
import { storeToday } from "@/lib/orders";
import { addDays, firstName, LEVEL_LABEL, OFF_KIND_LABEL, shortDay, SLOT_LABEL, useStaffPeople, weekStart } from "@/lib/staff";
import type { Rota, RotaDay } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useCan } from "@/providers/auth";
import { SlotsDialog } from "./slots-dialog";

export default function RotaPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <RotaWeek />
    </Suspense>
  );
}

/** The week's counter plan: a fixed rep per counter for the week, then each day filled, checked and published. */
function RotaWeek() {
  const params = useSearchParams();
  const router = useRouter();
  const manage = useCan()("staff.manage");
  const ws = weekStart(params.get("week") ?? storeToday());
  const go = (d: string) => router.replace(`/staff/rota?week=${d}`);
  const { data, isLoading, isFetching, error } = useQuery({
    queryKey: ["staff-rota", ws],
    queryFn: () => api.get<Rota>("/staff/rota", { week: ws }),
    placeholderData: keepPreviousData,
  });
  const { data: people } = useStaffPeople();
  const names = new Map((people ?? []).map((p) => [p.id, p.name]));
  const [editing, setEditing] = useState<string | null>(null);
  const thisWeek = weekStart(storeToday());

  return (
    <>
      <TabIntro
        actions={
          <div className="flex items-center gap-1">
            <Button variant="secondary" size="sm" aria-label="Previous week" onClick={() => go(addDays(ws, -7))}>
              <ChevronLeft className="size-4" aria-hidden />
            </Button>
            <Button variant="secondary" size="sm" disabled={ws === thisWeek} onClick={() => go(thisWeek)}>
              This week
            </Button>
            <Button variant="secondary" size="sm" aria-label="Next week" onClick={() => go(addDays(ws, 7))}>
              <ChevronRight className="size-4" aria-hidden />
            </Button>
          </div>
        }
      >
        <span className="font-medium text-foreground">Week of {shortDay(ws)}</span>. Each counter gets a fixed rep for the week; each day
        then fills in cover for fixed reps who are off and rotates the rest. Staff see a day in the Staff app once it is published.
      </TabIntro>
      {isLoading ? (
        <Spinner />
      ) : error || !data ? (
        <ErrorState error={error} />
      ) : !data.counters.length ? (
        <Empty title="No counters yet" description="Add the shop's counters on the Setup tab first." />
      ) : (
        <div className={cn("space-y-10", isFetching && "opacity-60 transition-opacity")} aria-busy={isFetching}>
          <FixedCard rota={data} manage={manage} key={`${ws}:${JSON.stringify(data.fixed)}`} />
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {data.days.map((d) => (
              <DayCard key={d.day} rota={data} d={d} names={names} manage={manage} onEdit={() => setEditing(d.day)} />
            ))}
          </div>
        </div>
      )}
      {editing && data && <SlotsDialog rota={data} day={editing} names={names} onClose={() => setEditing(null)} />}
    </>
  );
}

function FixedCard({ rota, manage }: { rota: Rota; manage: boolean }) {
  const qc = useQueryClient();
  const [fixed, setFixed] = useState<Record<string, string>>(rota.fixed);
  const suggest = useMutation({
    mutationFn: () => api.get<Record<string, string>>(`/staff/rota/${rota.weekStart}/suggest`),
    onSuccess: (s) => setFixed(s),
    onError: (e) => toast.error(errorMessage(e)),
  });
  const save = useMutation({
    mutationFn: () =>
      api.put<Rota>(`/staff/rota/${rota.weekStart}/fixed`, { fixed: Object.fromEntries(Object.entries(fixed).filter(([, v]) => v)) }),
    onSuccess: (r) => {
      qc.setQueryData(["staff-rota", rota.weekStart], r);
      toast.success("Fixed counters saved");
    },
  });
  const changed =
    JSON.stringify(
      Object.entries(fixed)
        .filter(([, v]) => v)
        .sort(),
    ) !== JSON.stringify(Object.entries(rota.fixed).sort());
  const leads = rota.reps.filter((r) => r.level !== null && r.level <= 2);

  return (
    <Card
      title="Fixed for the week"
      actions={
        manage && (
          <div className="flex gap-2">
            <Button
              variant="secondary"
              size="sm"
              icon={<Sparkles className="size-4" aria-hidden />}
              loading={suggest.isPending}
              onClick={() => suggest.mutate()}
            >
              Suggest
            </Button>
            <Button size="sm" disabled={!changed} loading={save.isPending} onClick={() => save.mutate()}>
              Save
            </Button>
          </div>
        )
      }
    >
      {save.isError && (
        <div className="mb-3">
          <Alert tone="danger">{errorMessage(save.error)}</Alert>
        </div>
      )}
      <p className="mb-4 text-sm text-muted-foreground">
        Level 1 or 2 reps only; a Level 1 only counter needs a Level 1 rep. Suggest picks someone who wasn&apos;t there last week and
        spreads the counters fairly.
      </p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {rota.counters.map((c) => {
          const options = leads.filter((r) => !c.l1Only || r.level === 1);
          return (
            <div key={c.id} className="flex items-center gap-3">
              <div className="w-28 shrink-0 text-sm">
                <div className="font-medium">{c.name}</div>
                <div className="text-xs text-muted-foreground">
                  needs {c.need}
                  {c.l1Only ? " · Level 1" : ""}
                </div>
              </div>
              <SelectInput
                className="flex-1"
                aria-label={`Fixed at ${c.name}`}
                disabled={!manage}
                value={fixed[c.id] ?? ""}
                onValueChange={(v) => setFixed((f) => ({ ...f, [c.id]: v }))}
                options={[
                  { value: "", label: "No one fixed" },
                  ...options.map((r) => ({ value: r.id, label: `${r.name} (${LEVEL_LABEL[r.level!]})` })),
                ]}
              />
            </div>
          );
        })}
      </div>
    </Card>
  );
}

function DayCard(props: { rota: Rota; d: RotaDay; names: Map<string, string>; manage: boolean; onEdit: () => void }) {
  const { rota, d, names, manage, onEdit } = props;
  const qc = useQueryClient();
  const today = storeToday();
  const refresh = (day: RotaDay) =>
    qc.setQueryData<Rota>(["staff-rota", rota.weekStart], (r) =>
      r ? { ...r, days: r.days.map((x) => (x.day === day.day ? day : x)) } : r,
    );
  const fill = useMutation({
    mutationFn: () => api.post<RotaDay>(`/staff/rota/${d.day}/auto-fill`),
    onSuccess: refresh,
    onError: (e) => toast.error(errorMessage(e)),
  });
  const publish = useMutation({
    mutationFn: (published: boolean) => api.post<RotaDay>(`/staff/rota/${d.day}/publish`, { published }),
    onSuccess: (day) => {
      refresh(day);
      qc.invalidateQueries({ queryKey: ["staff-today"] });
      toast.success(day.published ? `${shortDay(d.day)} published: staff can see it` : `${shortDay(d.day)} taken back`);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const name = (id: string) => firstName(names.get(id) ?? rota.reps.find((r) => r.id === id)?.name ?? "Someone");
  const past = d.day < today;

  return (
    <section className={cn("flex flex-col rounded-xl border border-border bg-card p-4", d.day === today && "ring-2 ring-primary/40")}>
      <header className="mb-3 flex items-center justify-between gap-2">
        <h3 className="font-semibold">{shortDay(d.day)}</h3>
        {d.published ? (
          <Badge tone="success">Published</Badge>
        ) : d.planned ? (
          <Badge tone="warning">Draft</Badge>
        ) : (
          <Badge>Not planned</Badge>
        )}
      </header>
      {d.planned ? (
        <dl className="space-y-2 text-sm">
          {rota.counters.map((c) => {
            const list = d.slots[c.id] ?? [];
            return (
              <div key={c.id} className="flex gap-2">
                <dt className="w-20 shrink-0 text-muted-foreground">{c.name}</dt>
                <dd className="min-w-0 flex-1">
                  {list.length ? (
                    list.map((s, i) => (
                      <span key={s.userId}>
                        {i > 0 && ", "}
                        {name(s.userId)}
                        {s.role !== "SUPPORT" && (
                          <span className="text-xs text-muted-foreground"> ({SLOT_LABEL[s.role].toLowerCase()})</span>
                        )}
                      </span>
                    ))
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </dd>
              </div>
            );
          })}
        </dl>
      ) : (
        <p className="text-sm text-muted-foreground">{past ? "Wasn't planned." : "Auto fill to plan it, then check and publish."}</p>
      )}
      {d.off.length > 0 && (
        <p className="mt-3 text-xs text-muted-foreground">
          Off:{" "}
          {d.off
            .map(
              (o) =>
                `${name(o.userId)} (${o.kind === "LEAVE" && o.status === "PENDING" ? "leave, waiting" : OFF_KIND_LABEL[o.kind].toLowerCase()})`,
            )
            .join(", ")}
        </p>
      )}
      {d.warnings.length > 0 && (
        <ul className="mt-3 space-y-1 text-xs text-destructive">
          {d.warnings.map((w) => (
            <li key={w} className="flex gap-1.5">
              <AlertTriangle className="mt-0.5 size-3 shrink-0" aria-hidden />
              {w}
            </li>
          ))}
        </ul>
      )}
      {manage && !past && (
        <div className="mt-auto flex flex-wrap gap-2 pt-4">
          <Button
            variant="secondary"
            size="sm"
            icon={<Wand2 className="size-4" aria-hidden />}
            loading={fill.isPending}
            onClick={() => fill.mutate()}
          >
            Auto fill
          </Button>
          <Button variant="secondary" size="sm" icon={<Pencil className="size-4" aria-hidden />} onClick={onEdit}>
            Edit
          </Button>
          {d.planned && (
            <Button
              variant={d.published ? "ghost" : "primary"}
              size="sm"
              icon={d.published ? undefined : <Send className="size-4" aria-hidden />}
              loading={publish.isPending}
              onClick={() => publish.mutate(!d.published)}
            >
              {d.published ? "Take back" : "Publish"}
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
