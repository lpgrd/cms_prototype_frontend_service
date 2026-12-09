"use client";

import { KeyRound, Store, TabletSmartphone, Users, type LucideIcon } from "lucide-react";
import { SectionTabs } from "@/components/section-tabs";
import type { Permission } from "@/lib/types";
import { useMe } from "@/providers/auth";

export const TEAM_TABS: { href: string; label: string; icon: LucideIcon; anyOf: Permission[] }[] = [
  { href: "/team", label: "Portal users", icon: Users, anyOf: ["users.manage"] },
  { href: "/team/store-staff", label: "Store staff", icon: Store, anyOf: ["users.manage"] },
  { href: "/team/roles", label: "Roles & access", icon: KeyRound, anyOf: ["users.manage"] },
  { href: "/team/devices", label: "Store devices", icon: TabletSmartphone, anyOf: ["store.devices"] },
];

/** The Team tabs this person may open. */
export function useTeamTabs() {
  const { data: me } = useMe();
  if (!me) return [];
  return TEAM_TABS.filter((t) => me.isSuperadmin || t.anyOf.some((p) => me.permissions.includes(p)));
}

export function TeamTabs() {
  return <SectionTabs tabs={useTeamTabs()} label="Team" />;
}

export { TabIntro } from "@/components/section-tabs";
