import type { Permission, PermissionGroup } from "@/lib/types";

/**
 * Roles are edited as a level of access per area of the store, rather than a flat list of permissions: most areas
 * pair a "see it" permission with a "change it" one, and choosing between them is one decision, not two checkboxes.
 * Extras are separate powers within an area that only make sense once the area is open.
 */

export interface AreaLevel {
  label: string;
  /** Everything this level grants (higher levels include the lower ones' keys). */
  keys: Permission[];
}

export interface Area {
  name: string;
  /** What the area is, in a few words. */
  about: string;
  levels: AreaLevel[];
  extras: { key: Permission; label: string; /** How the role list mentions it, e.g. "can cancel". */ short?: string }[];
}

const NONE: AreaLevel = { label: "No access", keys: [] };

export const AREAS: Area[] = [
  {
    name: "Sales",
    about: "Partner sales at the counter",
    levels: [NONE, { label: "View", keys: ["bills.view"] }, { label: "Record", keys: ["bills.view", "billing.create"] }],
    extras: [{ key: "bills.cancel", label: "Cancel sales", short: "can cancel" }],
  },
  {
    name: "Customers",
    about: "Profiles, contacts and purchase history",
    levels: [NONE, { label: "View", keys: ["customers.view"] }, { label: "Edit", keys: ["customers.view", "customers.edit"] }],
    extras: [
      { key: "customers.export", label: "Export a customer's data (DPDP request)", short: "can export data" },
      { key: "customers.import", label: "Import customers from a spreadsheet", short: "can import" },
    ],
  },
  {
    name: "Orders",
    about: "Custom orders, reserved pieces and advances, in the Orders app",
    levels: [
      NONE,
      { label: "View", keys: ["orders.view"] },
      { label: "Book & update", keys: ["orders.view", "orders.edit"] },
      { label: "Manage", keys: ["orders.view", "orders.edit", "orders.manage"] },
    ],
    extras: [],
  },
  {
    name: "Vendors",
    about: "Karigars and suppliers, with their bank details",
    levels: [NONE, { label: "View", keys: ["vendors.view"] }, { label: "Manage", keys: ["vendors.view", "vendors.manage"] }],
    extras: [],
  },
  {
    name: "Staff",
    about: "Attendance, the counter rota, day offs and leave, tasks (store staff use the Staff app with their PIN)",
    levels: [NONE, { label: "View", keys: ["staff.view"] }, { label: "Manage", keys: ["staff.view", "staff.manage"] }],
    extras: [{ key: "staff.approve", label: "Approve or turn down leave", short: "approves leave" }],
  },
  {
    name: "Website",
    about: "What the public website shows: today's metal rates",
    levels: [NONE, { label: "Update", keys: ["website.manage"] }],
    extras: [],
  },
  {
    name: "Video calls",
    about: "Bookings from the website",
    levels: [NONE, { label: "View", keys: ["videocalls.view"] }, { label: "Manage", keys: ["videocalls.view", "videocalls.manage"] }],
    extras: [],
  },
  {
    name: "Ad boards",
    about: "Boards recorded in the field with the mobile app",
    levels: [
      NONE,
      { label: "View", keys: ["adboards.view"] },
      { label: "Record", keys: ["adboards.view", "adboards.record"] },
      { label: "Manage", keys: ["adboards.view", "adboards.record", "adboards.manage"] },
    ],
    extras: [],
  },
  {
    name: "Campaigns",
    about: "Offers and partner QR codes",
    levels: [NONE, { label: "View", keys: ["campaigns.view"] }, { label: "Manage", keys: ["campaigns.view", "campaigns.manage"] }],
    extras: [],
  },
  {
    name: "Partners",
    about: "Partner details, points and logins",
    levels: [NONE, { label: "View", keys: ["influencers.view"] }, { label: "Manage", keys: ["influencers.view", "influencers.manage"] }],
    extras: [{ key: "points.adjust", label: "Adjust points by hand", short: "can adjust points" }],
  },
  {
    name: "Payouts",
    about: "Paying partners for their points",
    levels: [NONE, { label: "View", keys: ["payouts.view"] }, { label: "Manage", keys: ["payouts.view", "payouts.manage"] }],
    extras: [],
  },
  {
    name: "Dashboard",
    about: "The home page figures",
    levels: [NONE, { label: "Open", keys: ["dashboard.view"] }],
    extras: [
      { key: "dashboard.sales", label: "Sales figures and chart" },
      { key: "dashboard.customers", label: "Customer count" },
      { key: "dashboard.points", label: "Owed to partners" },
      { key: "dashboard.influencers", label: "Top partners" },
    ],
  },
];

/** Powers that stand on their own: shown as switches. */
export const ADMIN: { key: Permission; label: string }[] = [
  { key: "reports.view", label: "View and export reports" },
  { key: "audit.view", label: "View the audit log" },
  { key: "settings.manage", label: "Change settings" },
  { key: "users.manage", label: "Add staff, reset their access and give them store PINs" },
  { key: "store.devices", label: "Set up store phones and the entrance tablet" },
];

/** The highest level whose permissions are all held (a "manage" key alone also counts as that level). */
export function levelOf(area: Area, selected: ReadonlySet<Permission>): number {
  for (let i = area.levels.length - 1; i > 0; i--) {
    const top = area.levels[i].keys.filter((k) => !area.levels[i - 1].keys.includes(k));
    if (top.some((k) => selected.has(k))) return i;
  }
  return 0;
}

/** Sets an area to a level: its keys on, the area's higher keys off, and extras off if the area is closed. */
export function withLevel(area: Area, index: number, selected: ReadonlySet<Permission>): Set<Permission> {
  const next = new Set(selected);
  for (const l of area.levels) l.keys.forEach((k) => next.delete(k));
  area.levels[index].keys.forEach((k) => next.add(k));
  if (index === 0) area.extras.forEach((e) => next.delete(e.key));
  return next;
}

/** Permissions the API knows that this screen doesn't place in an area (e.g. added later): shown as plain switches. */
export function unplaced(catalog: PermissionGroup[]) {
  const placed = new Set<Permission>([
    ...AREAS.flatMap((a) => [...a.levels.flatMap((l) => l.keys), ...a.extras.map((e) => e.key)]),
    ...ADMIN.map((a) => a.key),
  ]);
  return catalog.flatMap((g) => g.permissions).filter((p) => !placed.has(p.key));
}

/** One line per area for the role list, e.g. "Sales: Record, can cancel". Closed areas are left out. */
export function summarise(selected: ReadonlySet<Permission>): string[] {
  const lines: string[] = [];
  for (const area of AREAS) {
    const level = levelOf(area, selected);
    if (!level) continue;
    const extras = area.extras.filter((e) => selected.has(e.key));
    const detail = area.name === "Dashboard" ? (extras.length ? `${extras.length} of ${area.extras.length} figures` : "no figures") : null;
    const more = detail ?? extras.map((e) => e.short ?? e.label).join(", ");
    lines.push(`${area.name}: ${area.levels[level].label}${more ? `, ${more}` : ""}`);
  }
  const admin = ADMIN.filter((a) => selected.has(a.key));
  if (admin.length) lines.push(admin.map((a) => a.label).join(", "));
  return lines;
}
