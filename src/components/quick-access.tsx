"use client";

import { CalendarDays, ClipboardPlus, Settings2, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
import { Button, Checkbox, Modal } from "@/components/ui";
import { canSee, NAV, NAV_GROUPS, type NavGroup, type NavItem } from "@/components/layout/nav";
import type { Me } from "@/lib/types";

/**
 * Quick access: a row of shortcuts at the top of the dashboard that each person picks for themselves (Customise).
 * Attendance is there until they change it. The choice is kept in this browser, per person.
 */

interface Shortcut {
  href: string;
  label: string;
  icon: LucideIcon;
  group: NavGroup;
}

/** Pages that are not in the sidebar on their own but are worth one tap. Same permissions as their section. */
const EXTRA: (Shortcut & { anyOf: NavItem["anyOf"] })[] = [
  { group: "Operations", href: "/staff/attendance", label: "Attendance", icon: CalendarDays, anyOf: ["staff.view"] },
  { group: "Operations", href: "/orders/new", label: "New order", icon: ClipboardPlus, anyOf: ["orders.edit"] },
];

const DEFAULT = ["/staff/attendance"];

/** Every page this person may open, in sidebar order, with the extras placed in their section. */
function catalogue(me: Me): Shortcut[] {
  const listed = NAV.filter((n) => !n.hidden && !n.partner && n.href !== "/dashboard" && canSee(me, n));
  const extras = EXTRA.filter((e) => canSee(me, { ...e }));
  return NAV_GROUPS.flatMap((g) => [...extras.filter((e) => e.group === g), ...listed.filter((n) => n.group === g)]).map(
    ({ href, label, icon, group }) => ({ href, label, icon, group }),
  );
}

const keyFor = (userId: string) => `gj.quick-access.${userId}`;
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  window.addEventListener("storage", fn);
  return () => {
    listeners.delete(fn);
    window.removeEventListener("storage", fn);
  };
};

/** The person's chosen paths (null until they customise: the default applies). */
function useChosen(userId: string) {
  const raw = useSyncExternalStore(
    subscribe,
    () => localStorage.getItem(keyFor(userId)),
    () => null,
  );
  const chosen = useMemo<string[] | null>(() => {
    try {
      const v = raw ? JSON.parse(raw) : null;
      return Array.isArray(v) ? v.filter((x) => typeof x === "string") : null;
    } catch {
      return null;
    }
  }, [raw]);
  const save = useCallback(
    (paths: string[]) => {
      localStorage.setItem(keyFor(userId), JSON.stringify(paths));
      listeners.forEach((l) => l());
    },
    [userId],
  );
  return [chosen, save] as const;
}

export function QuickAccess({ me }: { me: Me }) {
  const all = useMemo(() => catalogue(me), [me]);
  const [chosen, save] = useChosen(me.id);
  const [editing, setEditing] = useState(false);
  const picked = chosen ?? DEFAULT;
  // In the order picked; pages this person can no longer open drop out.
  const shortcuts = picked.map((p) => all.find((s) => s.href === p)).filter((s): s is Shortcut => !!s);

  return (
    <section aria-label="Quick access" className="mb-8">
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">Quick access</span>
        {shortcuts.map(({ href, label, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            className="inline-flex h-9 items-center gap-2 rounded-full border border-border bg-background px-4 text-sm font-medium shadow-xs transition-colors hover:border-primary/40 hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
          >
            <Icon className="size-4 text-primary" aria-hidden />
            {label}
          </Link>
        ))}
        {!shortcuts.length && <span className="text-sm text-muted-foreground">No shortcuts yet.</span>}
        <Button variant="ghost" size="sm" icon={<Settings2 className="size-4" aria-hidden />} onClick={() => setEditing(true)}>
          Customise
        </Button>
      </div>
      {editing && (
        <CustomiseDialog
          all={all}
          picked={picked.filter((p) => all.some((s) => s.href === p))}
          onClose={() => setEditing(false)}
          onSave={(paths) => {
            save(paths);
            setEditing(false);
          }}
        />
      )}
    </section>
  );
}

function CustomiseDialog({
  all,
  picked,
  onClose,
  onSave,
}: {
  all: Shortcut[];
  picked: string[];
  onClose: () => void;
  onSave: (paths: string[]) => void;
}) {
  const [sel, setSel] = useState(picked);
  const toggle = (href: string, on: boolean) => setSel((s) => (on ? [...s, href] : s.filter((x) => x !== href)));
  const groups = NAV_GROUPS.map((g) => [g, all.filter((s) => s.group === g)] as const).filter(([, items]) => items.length);

  return (
    <Modal
      open
      onClose={onClose}
      title="Quick access"
      wide
      footer={
        <>
          <Button variant="ghost" className="mr-auto" onClick={() => setSel(DEFAULT.filter((d) => all.some((s) => s.href === d)))}>
            Reset to default
          </Button>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => onSave(sel)}>Save</Button>
        </>
      }
    >
      <p className="mb-5 text-sm text-muted-foreground">
        Pick the pages you open most. They show on your dashboard in the order you tick them. Saved on this device.
      </p>
      <div className="grid gap-6 sm:grid-cols-2">
        {groups.map(([group, items]) => (
          <fieldset key={group} className="space-y-2.5">
            <legend className="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">{group}</legend>
            {items.map((s) => (
              <Checkbox key={s.href} label={s.label} checked={sel.includes(s.href)} onCheckedChange={(on) => toggle(s.href, on)} />
            ))}
          </fieldset>
        ))}
      </div>
    </Modal>
  );
}
