"use client";

import { Badge, Button, Card, Checkbox, Empty, ErrorState, Input, PageHeader, PageSkeleton, SelectInput, Stat } from "@/components/ui";
import { api } from "@/lib/api";
import { day as fmtDate } from "@/lib/orders";
import { cn } from "@/lib/utils";
import { useCan } from "@/providers/auth";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, Hammer, Plus, Search } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { VendorDialog } from "./_components/vendor-dialog";
import { atTouch, eps, grams, KEYS, metalDef, owes, qty, toneClass, touchLabel, vendorMetals, vendorTouch } from "@/lib/vendor-book";
import type { Balances, VendorRow } from "@/lib/types";

export default function VendorsPage() {
  return (
    <Suspense fallback={<PageSkeleton stats={2} />}>
      <VendorsList />
    </Suspense>
  );
}

type Sort = "name" | "recent" | keyof Balances;

/** Every vendor with its book balances: gold, silver, diamond and money, we owe or they owe. */
function VendorsList() {
  const params = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const manager = useCan()("vendors.manage");
  const inactive = params.get("inactive") === "1";
  const withBalance = params.get("balance") === "1";
  const sort = (params.get("sort") as Sort | null) ?? "name";
  const [adding, setAdding] = useState(false);

  const set = (patch: Record<string, string | undefined>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    router.replace(`${path}?${next.toString()}`, { scroll: false });
  };

  const [q, setQ] = useState(params.get("q") ?? "");
  useEffect(() => {
    const t = window.setTimeout(() => {
      if ((params.get("q") ?? "") !== q.trim()) set({ q: q.trim() || undefined });
    }, 350);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const { data, error, isLoading } = useQuery({ queryKey: ["vendors"], queryFn: () => api.get<VendorRow[]>("/vendors") });

  const term = (params.get("q") ?? "").toLowerCase();
  const digits = term.replace(/\D/g, "");
  const hasBalance = (v: VendorRow) => KEYS.some((k) => Math.abs(v.balance[k]) > eps(k));
  const rows = useMemo(
    () =>
      (data ?? [])
        .filter((v) => inactive || v.isActive)
        .filter((v) => !withBalance || hasBalance(v))
        .filter(
          (v) =>
            !term ||
            v.name.toLowerCase().includes(term) ||
            (v.speciality ?? "").toLowerCase().includes(term) ||
            (digits.length >= 3 && (v.phone ?? "").includes(digits)),
        )
        .sort((a, b) => {
          if (sort === "recent")
            return (b.balance.lastEntry ?? "").localeCompare(a.balance.lastEntry ?? "") || a.name.localeCompare(b.name);
          if (sort !== "name") return b.balance[sort] - a.balance[sort] || a.name.localeCompare(b.name);
          return a.name.localeCompare(b.name);
        }),
    [data, inactive, withBalance, term, digits, sort],
  );

  if (isLoading) return <PageSkeleton stats={2} />;
  if (error || !data) return <ErrorState error={error} />;

  const active = data.filter((v) => v.isActive);
  const hiddenInactive = data.length - active.length;
  // Gold and money always; silver and diamond once any vendor deals in them or has a balance.
  const keys = KEYS.filter(
    (k) => k === "gold" || k === "money" || data.some((v) => v.bookMetals.includes(k as never) || Math.abs(v.balance[k]) > eps(k)),
  );
  const totals = keys.map((k) => ({
    k,
    we: data.reduce((s, v) => s + Math.max(0, v.balance[k]), 0),
    they: data.reduce((s, v) => s + Math.max(0, -v.balance[k]), 0),
  }));

  return (
    <>
      <PageHeader
        title="Vendors"
        description={`${active.length} active vendor${active.length === 1 ? "" : "s"}${hiddenInactive ? `, ${hiddenInactive} inactive` : ""}.`}
        actions={
          manager && (
            <Button icon={<Plus aria-hidden />} onClick={() => setAdding(true)}>
              Add vendor
            </Button>
          )
        }
      />

      <div className={cn("mb-10 grid grid-cols-2 gap-x-6 gap-y-6", keys.length > 2 && "sm:grid-cols-4")}>
        {totals.map((t) => (
          <Stat
            key={t.k}
            label={`${t.k === "money" ? "Money" : metalDef(t.k).label} we owe${t.k === "gold" || t.k === "silver" ? " (999)" : ""}`}
            value={<span className="tabular">{qty(t.k, t.we)}</span>}
            sub={t.they > eps(t.k) ? <span className="text-success">Vendors owe us {qty(t.k, t.they)}</span> : undefined}
          />
        ))}
      </div>

      <Card padded={false}>
        <div className="flex flex-wrap items-center gap-3 pb-4">
          <div className="relative min-w-0 flex-1 basis-full sm:min-w-64 sm:basis-auto">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Name, speciality, phone…"
              className="pl-9"
              type="search"
              aria-label="Search vendors"
            />
          </div>
          <SelectInput
            className="w-auto min-w-44"
            aria-label="Sort"
            value={sort}
            onValueChange={(s) => set({ sort: s === "name" ? undefined : s })}
            options={[
              { value: "name", label: "Sort: name" },
              ...keys.map((k) => ({ value: k, label: `Most ${k === "money" ? "money" : k} we owe` })),
              { value: "recent", label: "Latest entry first" },
            ]}
          />
          <Checkbox label="Only with balance" checked={withBalance} onCheckedChange={(on) => set({ balance: on ? "1" : undefined })} />
          {hiddenInactive > 0 && (
            <Checkbox label="Show inactive" checked={inactive} onCheckedChange={(on) => set({ inactive: on ? "1" : undefined })} />
          )}
        </div>

        {rows.length === 0 ? (
          <Empty
            icon={Hammer}
            title={data.length === 0 ? "No vendors yet" : "No vendors found"}
            description={
              data.length === 0
                ? "Add the karigars and suppliers you buy from or send work to."
                : term || withBalance
                  ? "Try fewer letters, or clear the filters."
                  : "Every vendor is marked inactive. Tick Show inactive to see them."
            }
            action={
              manager && data.length === 0 ? (
                <Button icon={<Plus aria-hidden />} onClick={() => setAdding(true)}>
                  Add vendor
                </Button>
              ) : undefined
            }
          />
        ) : (
          <ul className="divide-y divide-border/70 border-t border-border/70">
            {rows.map((v) => (
              <li key={v.id}>
                <Link href={`/vendors/${v.id}`} className="flex items-center gap-4 py-3.5 transition-colors hover:bg-muted/40 sm:px-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate font-medium text-foreground">{v.name}</span>
                      {!v.isActive && <Badge>Inactive</Badge>}
                      {v.stats.overdue > 0 && (
                        <Badge tone="warning">
                          {v.stats.overdue} order{v.stats.overdue > 1 ? "s" : ""} late
                        </Badge>
                      )}
                    </div>
                    <div className="mt-0.5 truncate text-xs text-muted-foreground">
                      {[v.speciality, v.balance.lastEntry ? `Last entry ${fmtDate(v.balance.lastEntry)}` : "No entries yet"]
                        .filter(Boolean)
                        .join(" · ")}
                    </div>
                  </div>
                  <BalanceLines v={v} />
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {adding && <VendorDialog vendor={null} onClose={() => setAdding(false)} />}
    </>
  );
}

/** The vendor's balances that aren't settled, one per line. */
function BalanceLines({ v }: { v: VendorRow }) {
  const lines = [...vendorMetals(v, v.balance).map((m) => m.key), "money" as const].filter((k) => Math.abs(v.balance[k]) > eps(k));
  if (!lines.length) return <span className="shrink-0 text-xs text-muted-foreground">Settled</span>;
  return (
    <div className="shrink-0 space-y-0.5 text-right">
      {lines.map((k) => {
        const n = v.balance[k];
        const o = owes(k, n);
        const vt = k === "gold" || k === "silver" ? vendorTouch(v, k) : null;
        return (
          <div key={k} className={cn("tabular text-sm leading-tight", toneClass[o.tone])}>
            <span className="font-semibold">{qty(k, n)}</span>
            <span className="text-xs">
              {" "}
              {k === "money" ? "" : `${k} `}
              {n < 0 ? "owes us" : ""}
            </span>
            {vt ? <span className="block text-[11px] text-muted-foreground">{`${grams(atTouch(n, vt))} @${touchLabel(vt)}`}</span> : null}
          </div>
        );
      })}
    </div>
  );
}
