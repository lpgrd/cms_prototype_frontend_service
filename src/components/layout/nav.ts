import {
  BadgePercent,
  ClipboardList,
  IdCard,
  Hammer,
  TabletSmartphone,
  FileBarChart,
  Globe,
  Handshake,
  HandCoins,
  KeyRound,
  MapPinned,
  Smartphone,
  LayoutDashboard,
  Receipt,
  ReceiptIndianRupee,
  ScanLine,
  ScrollText,
  Settings,
  Sparkles,
  Upload,
  Users,
  UsersRound,
  Video,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { FULL_BILLING } from "@/lib/features";
import type { Me, Permission } from "@/lib/types";

/**
 * Sidebar sections, by the work they hold: the day's numbers, selling at the counter, the shop's own operations
 * (orders with the vendors who make them, and the staff), bringing customers in, and running the portal itself.
 */
export type NavGroup = "Overview" | "Sales" | "Operations" | "Marketing" | "Admin" | "Partner";

export interface NavItem {
  group: NavGroup;
  href: string;
  label: string;
  icon: LucideIcon;
  /** Visible to internal users holding any of these permissions. */
  anyOf?: Permission[];
  /** Visible only to partner logins. */
  partner?: true;
  /** Switched off for everyone (see lib/features.ts); its pages are not reachable either. */
  off?: boolean;
  /** Not listed in the navigation; only sets who may open the page (reached from a button on its section). */
  hidden?: true;
}

/**
 * In sidebar order. A hidden entry comes before the section it belongs to, so its own permission applies to its pages
 * (see canAccess: the first entry whose path a page is in wins).
 */
export const NAV: NavItem[] = [
  // Overview
  { group: "Overview", href: "/dashboard", label: "Dashboard", icon: LayoutDashboard, anyOf: ["dashboard.view"] },
  { group: "Overview", href: "/reports", label: "Reports", icon: FileBarChart, anyOf: ["reports.view"] },

  // Sales: the counter
  { group: "Sales", href: "/sales/new", label: "Partner sale", icon: HandCoins, anyOf: ["billing.create"] },
  { group: "Sales", href: "/sales", label: "Sales", icon: ReceiptIndianRupee, anyOf: ["bills.view"] },
  { group: "Sales", href: "/billing", label: "New bill", icon: ScanLine, anyOf: ["billing.create"], off: !FULL_BILLING },
  { group: "Sales", href: "/transactions", label: "Bills", icon: Receipt, anyOf: ["bills.view"], off: !FULL_BILLING },
  { group: "Sales", href: "/customers/import", label: "Import customers", icon: Upload, anyOf: ["customers.import"], hidden: true },
  { group: "Sales", href: "/customers", label: "Customers", icon: Users, anyOf: ["customers.view", "customers.edit"] },
  { group: "Sales", href: "/video-calls", label: "Video calls", icon: Video, anyOf: ["videocalls.view", "videocalls.manage"] },

  // Operations: orders, the vendors who make them, the staff
  { group: "Operations", href: "/orders/new", label: "New order", icon: ClipboardList, anyOf: ["orders.edit"], hidden: true },
  { group: "Operations", href: "/orders", label: "Orders", icon: ClipboardList, anyOf: ["orders.view"] },
  { group: "Operations", href: "/vendors", label: "Vendors", icon: Hammer, anyOf: ["vendors.view"] },
  { group: "Operations", href: "/staff/setup", label: "Staff setup", icon: IdCard, anyOf: ["staff.manage"], hidden: true },
  { group: "Operations", href: "/staff", label: "Staff", icon: IdCard, anyOf: ["staff.view"] },

  // Marketing: bringing customers in
  { group: "Marketing", href: "/campaigns", label: "Campaigns", icon: BadgePercent, anyOf: ["campaigns.view", "campaigns.manage"] },
  { group: "Marketing", href: "/partners", label: "Partners", icon: Handshake, anyOf: ["influencers.view", "influencers.manage"] },
  { group: "Marketing", href: "/payouts", label: "Payouts", icon: Wallet, anyOf: ["payouts.view", "payouts.manage"] },
  {
    group: "Marketing",
    href: "/ad-boards",
    label: "Ad boards",
    icon: MapPinned,
    anyOf: ["adboards.view", "adboards.record", "adboards.manage"],
  },
  // The field app (src/app/field): its own full-screen page, so it is only a link here, not guarded by the portal shell.
  { group: "Marketing", href: "/field", label: "Field app", icon: Smartphone, anyOf: ["adboards.record", "adboards.manage"] },
  { group: "Marketing", href: "/website", label: "Website", icon: Globe, anyOf: ["website.manage"] },

  // Admin: the portal itself
  { group: "Admin", href: "/team/store-staff", label: "Store staff", icon: UsersRound, anyOf: ["users.manage"], hidden: true },
  { group: "Admin", href: "/team/roles", label: "Roles & access", icon: KeyRound, anyOf: ["users.manage"], hidden: true },
  { group: "Admin", href: "/team/devices", label: "Store devices", icon: TabletSmartphone, anyOf: ["store.devices"], hidden: true },
  { group: "Admin", href: "/team", label: "Team", icon: UsersRound, anyOf: ["users.manage", "store.devices"] },
  { group: "Admin", href: "/audit", label: "Audit log", icon: ScrollText, anyOf: ["audit.view"] },
  { group: "Admin", href: "/settings", label: "Settings", icon: Settings, anyOf: ["settings.manage"] },

  { group: "Partner", href: "/partner", label: "My campaigns", icon: Sparkles, partner: true },
];

export const NAV_GROUPS: NavGroup[] = ["Overview", "Sales", "Operations", "Marketing", "Admin", "Partner"];

type Viewer = Pick<Me, "accountType" | "isSuperadmin" | "permissions">;

export function canSee(me: Viewer, item: NavItem) {
  if (item.off) return false;
  if (item.partner) return me.accountType === "PARTNER";
  if (me.accountType !== "INTERNAL") return false;
  return me.isSuperadmin || (item.anyOf ?? []).some((p) => me.permissions.includes(p));
}

/** Pages outside the nav (account, bill detail via list, …) follow their section's rule; unknown paths are allowed. */
export const canAccess = (me: Viewer, pathname: string) => {
  const item = navItemFor(pathname);
  return !item || canSee(me, item);
};

/** The nav entry a page belongs to: the first whose path it is in, so /sales/new is "Partner sale", not "Sales". */
export const navItemFor = (pathname: string) => NAV.find((n) => pathname === n.href || pathname.startsWith(`${n.href}/`));

export const firstAccessibleHref = (me: Viewer) => NAV.find((n) => !n.hidden && canSee(me, n))?.href ?? "/account";

/** The listed entry to highlight for a page (a hidden page highlights its section, e.g. /customers/import → Customers). */
export const highlightedNavFor = (pathname: string) =>
  NAV.find((n) => !n.hidden && (pathname === n.href || pathname.startsWith(`${n.href}/`)));

/** Entries shown in the sidebar and tab bar. */
export const listedNav = (me: Viewer) => NAV.filter((n) => !n.hidden && canSee(me, n));
