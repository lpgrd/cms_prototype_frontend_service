"use client";

import { useQuery } from "@tanstack/react-query";
import {
  ClipboardList,
  CornerDownLeft,
  Hammer,
  LogOut,
  Monitor,
  Moon,
  Plus,
  Search,
  Sun,
  UserRound,
  Users,
  type LucideIcon,
} from "lucide-react";
import { useTheme } from "next-themes";
import { useRouter } from "next/navigation";
import { useCallback, useDeferredValue, useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { api } from "@/lib/api";
import { phone } from "@/lib/format";
import { STAGE_LABEL } from "@/lib/orders";
import type { Customer, OrderRow, Paginated, Vendor } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useCan, useLogout, useMe } from "@/providers/auth";
import { canSee, NAV } from "./nav";

interface Command {
  id: string;
  group: string;
  label: string;
  hint?: string;
  icon: LucideIcon;
  /** Extra words it is found by. */
  keywords?: string;
  run: () => void;
}

/** Every typed word appears in the text (any order, any case). */
const matches = (text: string, q: string) => {
  const t = text.toLowerCase();
  return q
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((w) => t.includes(w));
};

/** Waits for typing to pause before searching the server. */
function useDebounced<T>(value: T, ms: number) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = window.setTimeout(() => setV(value), ms);
    return () => window.clearTimeout(t);
  }, [value, ms]);
  return v;
}

const isMac = () => typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

/** The header button that opens the palette; ⌘K / Ctrl+K opens it from anywhere in the portal. */
export function CommandPalette() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex size-8 items-center justify-center gap-2 rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground sm:w-60 sm:justify-start sm:border sm:border-border sm:bg-muted/40 sm:px-2.5 lg:w-72"
        aria-label="Search and go to (Command K)"
      >
        <Search className="size-4 shrink-0" aria-hidden />
        <span className="hidden text-sm sm:inline">Search…</span>
        <Kbd className="ml-auto hidden sm:inline-flex">{isMac() ? "⌘" : "Ctrl"} K</Kbd>
      </button>
      {open && <Palette onClose={() => setOpen(false)} />}
    </>
  );
}

function Kbd({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <kbd
      className={cn(
        "inline-flex h-5 items-center rounded border border-border bg-muted px-1.5 font-sans text-[11px] font-medium text-muted-foreground",
        className,
      )}
    >
      {children}
    </kbd>
  );
}

function Palette({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const { data: me } = useMe();
  const can = useCan();
  const logout = useLogout();
  const { setTheme } = useTheme();
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const listId = useId();
  const listRef = useRef<HTMLDivElement>(null);
  const term = q.trim();
  const searchTerm = useDebounced(term, 250);

  const go = useCallback(
    (href: string) => {
      onClose();
      router.push(href);
    },
    [onClose, router],
  );

  // Pages and actions: always there, filtered as you type.
  const fixed = useMemo<Command[]>(() => {
    if (!me) return [];
    const pages: Command[] = NAV.filter((n) => canSee(me, n) && n.href !== "/orders/new").map((n) => ({
      id: `page:${n.href}`,
      group: "Go to",
      label: n.label,
      hint: n.group,
      icon: n.icon,
      run: () => go(n.href),
    }));
    const actions: Command[] = [];
    if (can("orders.edit"))
      actions.push({
        id: "act:new-order",
        group: "Actions",
        label: "New order",
        icon: Plus,
        keywords: "book create order",
        run: () => go("/orders/new"),
      });
    actions.push(
      {
        id: "act:account",
        group: "Actions",
        label: "My account",
        icon: UserRound,
        keywords: "profile password two-factor",
        run: () => go("/account"),
      },
      {
        id: "act:light",
        group: "Actions",
        label: "Light theme",
        icon: Sun,
        keywords: "theme appearance",
        run: () => (setTheme("light"), onClose()),
      },
      {
        id: "act:dark",
        group: "Actions",
        label: "Dark theme",
        icon: Moon,
        keywords: "theme appearance",
        run: () => (setTheme("dark"), onClose()),
      },
      {
        id: "act:system",
        group: "Actions",
        label: "System theme",
        icon: Monitor,
        keywords: "theme appearance",
        run: () => (setTheme("system"), onClose()),
      },
      { id: "act:logout", group: "Actions", label: "Sign out", icon: LogOut, keywords: "log out logout", run: () => (onClose(), logout()) },
    );
    return [...actions, ...pages];
  }, [me, can, go, setTheme, onClose, logout]);

  // Records, searched on the server once something is typed.
  const orders = useQuery({
    queryKey: ["palette", "orders", searchTerm],
    queryFn: () => api.get<Paginated<OrderRow>>("/orders", { q: searchTerm, view: "all", stage: "all", limit: 5 }),
    enabled: can("orders.view") && searchTerm.length >= 2,
    staleTime: 30_000,
  });
  // Customer searches are logged (personal data), so wait for three characters.
  const customers = useQuery({
    queryKey: ["palette", "customers", searchTerm],
    queryFn: () => api.get<Paginated<Customer>>("/customers", { search: searchTerm, limit: 5 }),
    enabled: can("customers.view") && searchTerm.length >= 3,
    staleTime: 30_000,
  });
  // A short list: fetched once, filtered here.
  const vendors = useQuery({
    queryKey: ["palette", "vendors"],
    queryFn: () => api.get<Vendor[]>("/vendors"),
    enabled: can("vendors.view") && term.length >= 2,
    staleTime: 60_000,
  });

  const commands = useMemo<Command[]>(() => {
    const own = term ? fixed.filter((c) => matches(`${c.label} ${c.hint ?? ""} ${c.keywords ?? ""}`, term)) : fixed;
    const records: Command[] = [];
    if (term.length >= 2 && searchTerm === term) {
      for (const o of orders.data?.items ?? [])
        records.push({
          id: `order:${o.id}`,
          group: "Orders",
          label: `#${o.magnaOrderNo}${o.customer.name ? ` · ${o.customer.name}` : ""}`,
          hint: STAGE_LABEL[o.stage],
          icon: ClipboardList,
          run: () => go(`/orders/${o.id}`),
        });
      for (const c of customers.data?.items ?? [])
        records.push({
          id: `customer:${c.id}`,
          group: "Customers",
          label: c.name,
          hint: phone(c.mobile),
          icon: Users,
          run: () => go(`/customers/${c.id}`),
        });
    }
    if (term.length >= 2)
      for (const v of (vendors.data ?? []).filter((v) => matches(`${v.name} ${v.speciality ?? ""} ${v.phone ?? ""}`, term)).slice(0, 5))
        records.push({
          id: `vendor:${v.id}`,
          group: "Vendors",
          label: v.name,
          hint: v.speciality ?? undefined,
          icon: Hammer,
          run: () => go(`/vendors/${v.id}`),
        });
    // Typing finds records first; with nothing typed, actions and pages.
    return term ? [...records, ...own] : own;
  }, [fixed, term, searchTerm, orders.data, customers.data, vendors.data, go]);

  const shown = useDeferredValue(commands);
  const current = Math.min(active, Math.max(shown.length - 1, 0));
  const searching = term.length >= 2 && (searchTerm !== term || orders.isFetching || customers.isFetching || vendors.isFetching);

  // Keep the highlighted row in view.
  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${current}"]`)?.scrollIntoView({ block: "nearest" });
  }, [current]);

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((current + 1) % Math.max(shown.length, 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((current - 1 + shown.length) % Math.max(shown.length, 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      shown[current]?.run();
    } else if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    }
  };

  let lastGroup = "";
  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-foreground/30 p-3 pt-[12vh] backdrop-blur-[2px] motion-safe:animate-in motion-safe:duration-150 motion-safe:fade-in-0"
      onMouseDown={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Search and go to"
        className="flex max-h-[70vh] w-full max-w-xl flex-col overflow-hidden rounded-xl border border-border bg-popover text-popover-foreground shadow-2xl motion-safe:animate-in motion-safe:duration-150 motion-safe:zoom-in-95"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 border-b border-border px-4">
          <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          <input
            autoFocus
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setActive(0);
            }}
            onKeyDown={onKey}
            placeholder="Search orders, customers, vendors, pages…"
            className="h-12 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-activedescendant={shown[current] ? `${listId}-${current}` : undefined}
            autoComplete="off"
            spellCheck={false}
          />
          {searching && (
            <span
              className="size-3.5 shrink-0 animate-spin rounded-full border-2 border-muted-foreground/30 border-t-muted-foreground"
              aria-label="Searching"
            />
          )}
          <Kbd className="shrink-0">Esc</Kbd>
        </div>

        <div ref={listRef} id={listId} role="listbox" aria-label="Results" className="min-h-0 flex-1 overflow-y-auto p-2">
          {shown.length === 0 ? (
            <p className="px-3 py-8 text-center text-sm text-muted-foreground">
              {searching ? "Searching…" : `Nothing found for “${term}”.`}
            </p>
          ) : (
            shown.map((c, i) => {
              const heading = c.group !== lastGroup ? c.group : null;
              lastGroup = c.group;
              const Icon = c.icon;
              return (
                <div key={c.id}>
                  {heading && <div className="px-3 pt-3 pb-1 text-xs font-medium text-muted-foreground first:pt-1">{heading}</div>}
                  <div
                    id={`${listId}-${i}`}
                    data-index={i}
                    role="option"
                    aria-selected={i === current}
                    onMouseMove={() => i !== current && setActive(i)}
                    onClick={() => c.run()}
                    className={cn(
                      "flex cursor-pointer items-center gap-3 rounded-md px-3 py-2 text-sm",
                      i === current ? "bg-accent text-accent-foreground" : "text-foreground",
                    )}
                  >
                    <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                    <span className="min-w-0 flex-1 truncate">{c.label}</span>
                    {c.hint && <span className="shrink-0 text-xs text-muted-foreground">{c.hint}</span>}
                    {i === current && <CornerDownLeft className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />}
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="flex items-center gap-4 border-t border-border px-4 py-2 text-xs text-muted-foreground max-sm:hidden">
          <span className="flex items-center gap-1">
            <Kbd>↑</Kbd>
            <Kbd>↓</Kbd> move
          </span>
          <span className="flex items-center gap-1">
            <Kbd>↵</Kbd> open
          </span>
          <span className="flex items-center gap-1">
            <Kbd>Esc</Kbd> close
          </span>
          <span className="ml-auto">Type an order no., a name or a phone number</span>
        </div>
      </div>
    </div>,
    document.body,
  );
}
