// Labels for the Staff section, as the backend's staff-rules.ts names things. The Staff app (store_apps) carries the same.
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { DayStatus, OffKind, OffStatus, OutAsks, PunchSource, SlotRole, StaffKind, StaffPerson, TaskStatus } from "@/lib/types";

export const KIND_LABEL: Record<StaffKind, string> = { REP: "Sales rep", FIELD: "Field agent", MANAGER: "Manager", OTHER: "Other" };
export const KIND_HINT: Record<StaffKind, string> = {
  REP: "Stands at a counter; placed on the counter rota by level",
  FIELD: "Out in the field most of the day; types their route",
  MANAGER: "Runs the floor; not placed at counters",
  OTHER: "Marks attendance; not on the rota (accounts, security …)",
};
export const LEVEL_LABEL: Record<number, string> = { 1: "Level 1", 2: "Level 2", 3: "Trainee" };
export const LEVEL_HINT: Record<number, string> = {
  1: "Senior: may take the diamond counter",
  2: "Can lead a counter",
  3: "Never alone at a counter",
};

export const STATUS_LABEL: Record<DayStatus, string> = {
  PRESENT: "On time",
  LATE: "Late",
  ABSENT: "Absent",
  DAY_OFF: "Day off",
  LEAVE: "Leave",
  LEAVE_PENDING: "Leave (waiting)",
  NOT_IN: "Not in yet",
  FUTURE: "—",
};
export type Tone = "neutral" | "success" | "danger" | "warning" | "info";
export const STATUS_TONE: Record<DayStatus, Tone> = {
  PRESENT: "success",
  LATE: "warning",
  ABSENT: "danger",
  DAY_OFF: "neutral",
  LEAVE: "info",
  LEAVE_PENDING: "info",
  NOT_IN: "neutral",
  FUTURE: "neutral",
};
/** Short letter for the attendance grid; the colour is never the only signal. */
export const STATUS_SHORT: Record<DayStatus, string> = {
  PRESENT: "P",
  LATE: "L",
  ABSENT: "A",
  DAY_OFF: "O",
  LEAVE: "LV",
  LEAVE_PENDING: "LV?",
  NOT_IN: "·",
  FUTURE: "",
};
/** Grid cell classes, using the theme's colours so light and dark both work. */
export const STATUS_CELL: Record<DayStatus, string> = {
  PRESENT: "bg-primary/15 text-primary",
  LATE: "bg-primary/5 text-foreground ring-1 ring-inset ring-border",
  ABSENT: "bg-destructive/15 text-destructive",
  DAY_OFF: "bg-secondary text-muted-foreground",
  LEAVE: "bg-secondary text-foreground",
  LEAVE_PENDING: "bg-secondary text-foreground italic",
  NOT_IN: "text-muted-foreground",
  FUTURE: "text-muted-foreground/50",
};

export const SOURCE_LABEL: Record<PunchSource, string> = {
  TABLET: "Tablet",
  MANUAL: "Entered by the office",
  AUTO: "Not marked, closed at closing time",
};
export const SLOT_LABEL: Record<SlotRole, string> = { FIXED: "Fixed", COVER: "Cover", SUPPORT: "Support", EXTRA: "Extra" };
export const SLOT_ROLES: SlotRole[] = ["FIXED", "COVER", "SUPPORT", "EXTRA"];
export const OFF_KIND_LABEL: Record<OffKind, string> = { DAY_OFF: "Day off", LEAVE: "Leave" };
export const OFF_STATUS_LABEL: Record<OffStatus, string> = {
  APPROVED: "Approved",
  PENDING: "Waiting for the owner",
  REJECTED: "Turned down",
};
export const OFF_STATUS_TONE: Record<OffStatus, Tone> = { APPROVED: "success", PENDING: "warning", REJECTED: "danger" };
export const LEAVE_TYPES = ["Sick", "Family function", "Emergency", "Other"];
export const ASKS_LABEL: Record<OutAsks, string> = {
  NONE: "Nothing",
  DETAILS: "A few words",
  ITEM: "Where, and a picture of the jewellery",
  ROUTE: "Their route",
};
export const TASK_STATUS_LABEL: Record<TaskStatus, string> = { TODO: "To do", DOING: "Doing", DONE: "Done" };
export const TASK_STATUS_TONE: Record<TaskStatus, Tone> = { TODO: "neutral", DOING: "info", DONE: "success" };

/** "09:41" as "9:41 am". */
export function clock(t: string | null | undefined) {
  if (!t) return "—";
  const [h0, m] = t.split(":").map(Number);
  return `${h0 % 12 || 12}:${String(m).padStart(2, "0")} ${h0 >= 12 ? "pm" : "am"}`;
}
/** Minutes as "1h 05m" or "25m". */
export function mins(n: number) {
  if (!n) return "—";
  const h = Math.floor(n / 60);
  return h ? `${h}h ${String(n % 60).padStart(2, "0")}m` : `${n}m`;
}
export const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
export const weekStart = (d: string) => addDays(d, -((new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7));
/** "Mon 8 Dec". */
export const shortDay = (d: string) =>
  new Date(`${d}T00:00:00Z`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
export const weekday = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-IN", { weekday: "short", timeZone: "UTC" });
export const firstName = (name: string) => name.split(" ")[0];
export const photoUrl = (id: string) => `/api/staff/photos/${id}`;
export const who = (p: { kind: StaffKind; level: number | null }) =>
  p.kind === "REP" && p.level ? `${KIND_LABEL.REP}, ${LEVEL_LABEL[p.level]}` : KIND_LABEL[p.kind];

/** Everyone who works in the shop with their staff profile (if any), shared by the Staff pages' person pickers. */
export function useStaffPeople() {
  return useQuery({ queryKey: ["staff-people"], queryFn: () => api.get<StaffPerson[]>("/staff/people") });
}
/** People on the staff now, for pickers. */
export const onStaff = (people: StaffPerson[] | undefined) => (people ?? []).filter((p) => p.isActive && p.profile?.isActive);
