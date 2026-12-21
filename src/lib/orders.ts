// Labels and rules for orders, as the backend's order-rules.ts has them (it has the final say). The Orders app
// (store_apps/apps/orders/src/lib/rules.ts) carries the same.
import type { ItemStage, OrderCategory, OrderStage, OrderType } from "@/lib/types";

export const DELIVERY_DAYS = 30;

/**
 * Vendor due date from the delivery date (change request, Dec 2026; same as vendorDueFor in the backend):
 * no delivery date → booked + 30, so due booked + 15; delivery a month (30 days) or more after booking → due 15 days
 * before delivery; sooner → due 5 days before. Never before booking.
 */
export const VENDOR_LEAD_DAYS = 15;
export const VENDOR_LEAD_DAYS_SHORT = 5;

export function vendorDueFor(bookedOn: string, promisedDate: string | null) {
  const delivery = promisedDate || addDays(bookedOn, DELIVERY_DAYS);
  const days = Math.round((Date.parse(`${delivery}T00:00:00Z`) - Date.parse(`${bookedOn}T00:00:00Z`)) / 86_400_000);
  const due = addDays(delivery, -(days >= DELIVERY_DAYS ? VENDOR_LEAD_DAYS : VENDOR_LEAD_DAYS_SHORT));
  return due < bookedOn ? bookedOn : due;
}

/** The rule in words, for hints beside the vendor due date. */
export const VENDOR_DUE_HINT = `${VENDOR_LEAD_DAYS} days before delivery (${VENDOR_LEAD_DAYS_SHORT} if delivery is under a month after booking)`;
export const HOLD_DEFAULT_DAYS = 30;
export const HOLD_MAX_DAYS = 90;

export const ORDER_TYPES: { key: OrderType; label: string; hint: string }[] = [
  { key: "CUSTOM", label: "Custom", hint: "Made to order by a vendor" },
  { key: "RESERVED", label: "Reserved", hint: "A stock piece held for the customer" },
  { key: "ADVANCE", label: "Advance", hint: "Money only, no design yet" },
];

export const TYPE_LABEL: Record<OrderType, string> = {
  CUSTOM: "Custom",
  RESERVED: "Reserved",
  ADVANCE: "Advance",
};

export const STAGE_LABEL: Record<OrderStage, string> = {
  BOOKED: "Booked",
  SOME_SENT: "Some items sent",
  SENT_TO_VENDOR: "Sent to vendor",
  SOME_MAKING: "Some items making",
  IN_MAKING: "In making",
  SOME_RECEIVED: "Some items received",
  RECEIVED_QC: "Received (QC)",
  CUSTOMER_INFORMED: "Customer informed",
  DELIVERED: "Delivered",
  RESERVED: "Reserved",
  PICKED_UP: "Picked up",
  RELEASED: "Released to stock",
  ADVANCE_RECEIVED: "Advance received",
  CONVERTED: "Direct sale",
  CANCELLED: "Cancelled",
};

export const ITEM_STAGE_LABEL: Record<ItemStage, string> = {
  BOOKED: "No vendor yet",
  SENT_TO_VENDOR: "Sent to vendor",
  IN_MAKING: "In making",
  RECEIVED_QC: "Received (QC)",
  CANCELLED: "Cancelled",
};

export const CATEGORY_LABEL: Record<OrderCategory, string> = { GOLD: "Gold", SILVER: "Silver", OTHERS: "Others" };

/** Item categories on the form (the backend works out the order's category from the first item). */
export const ITEM_CATEGORIES = ["22K", "24K", "18K", "925 Silver", "Silver", "Diamond", "Other"];
export const DEFAULT_ITEM_CATEGORY = "22K";

/** The main path of each type, for the progress bar. */
export const STAGE_FLOW: Record<OrderType, { key: OrderStage; short: string }[]> = {
  CUSTOM: [
    { key: "BOOKED", short: "Booked" },
    { key: "SENT_TO_VENDOR", short: "Sent" },
    { key: "IN_MAKING", short: "Making" },
    { key: "RECEIVED_QC", short: "Received" },
    { key: "CUSTOMER_INFORMED", short: "Informed" },
    { key: "DELIVERED", short: "Delivered" },
  ],
  RESERVED: [
    { key: "RESERVED", short: "Reserved" },
    { key: "PICKED_UP", short: "Picked up" },
  ],
  ADVANCE: [
    { key: "ADVANCE_RECEIVED", short: "Advance" },
    { key: "CONVERTED", short: "Sold" },
  ],
};
/** "Some items …" stages sit half-way after this main stage on the progress bar. */
export const PARTIAL_AFTER: Partial<Record<OrderStage, OrderStage>> = {
  SOME_SENT: "BOOKED",
  SOME_MAKING: "SENT_TO_VENDOR",
  SOME_RECEIVED: "IN_MAKING",
};

export const VENDOR_PHASE: OrderStage[] = [
  "BOOKED",
  "SOME_SENT",
  "SENT_TO_VENDOR",
  "SOME_MAKING",
  "IN_MAKING",
  "SOME_RECEIVED",
  "RECEIVED_QC",
];
export const BILLED_STAGES: OrderStage[] = ["DELIVERED", "PICKED_UP", "CONVERTED"];
export const CLOSED_STAGES: OrderStage[] = [...BILLED_STAGES, "RELEASED", "CANCELLED"];

/** Stages an order may be moved to by hand (cancel and re-open are separate, managers only). */
export function manualMoves(type: OrderType, from: OrderStage): OrderStage[] {
  if (type === "CUSTOM") {
    if (from === "RECEIVED_QC") return ["CUSTOMER_INFORMED"];
    if (from === "CUSTOMER_INFORMED") return ["DELIVERED", "RECEIVED_QC"];
    if (from === "DELIVERED") return ["CUSTOMER_INFORMED"];
    return [];
  }
  if (type === "RESERVED") {
    if (from === "RESERVED") return ["PICKED_UP", "RELEASED"];
    if (from === "PICKED_UP" || from === "RELEASED") return ["RESERVED"];
    return [];
  }
  if (from === "ADVANCE_RECEIVED") return ["CONVERTED"];
  if (from === "CONVERTED") return ["ADVANCE_RECEIVED"];
  return [];
}

const ITEM_FLOW: ItemStage[] = ["BOOKED", "SENT_TO_VENDOR", "IN_MAKING", "RECEIVED_QC"];
export const nextItemStage = (s: ItemStage) => {
  const i = ITEM_FLOW.indexOf(s);
  return i >= 0 && i < ITEM_FLOW.length - 1 ? ITEM_FLOW[i + 1] : null;
};
export const prevItemStage = (s: ItemStage) => {
  const i = ITEM_FLOW.indexOf(s);
  return i > 0 ? ITEM_FLOW[i - 1] : null;
};

export const isItemOverdue = (it: { stage: ItemStage; vendorDueDate: string | null }, today: string) =>
  (it.stage === "SENT_TO_VENDOR" || it.stage === "IN_MAKING") && !!it.vendorDueDate && it.vendorDueDate < today;

/** "#GS/264" for a one-item order, "#GS/264 · item 2" when it has several. */
export const itemRef = (orderNo: string, itemCount: number, itemNo: number) => `#${orderNo}${itemCount > 1 ? ` · item ${itemNo}` : ""}`;

/** YYYY-MM-DD plus some days. */
export function addDays(ymd: string, days: number) {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** A typed phone number as its 10 digits (drops +91 or a leading 0). */
export function cleanPhone(v: string) {
  const d = v.replace(/\D/g, "");
  if (d.length === 12 && d.startsWith("91")) return d.slice(2);
  if (d.length === 11 && d.startsWith("0")) return d.slice(1);
  return d;
}

export type StageTone = "neutral" | "success" | "danger" | "warning" | "info";

export function stageTone(stage: OrderStage): StageTone {
  if (stage === "CANCELLED") return "danger";
  if (CLOSED_STAGES.includes(stage)) return "neutral";
  if (stage === "RECEIVED_QC" || stage === "CUSTOMER_INFORMED") return "success";
  // Part of the order has moved on: outlined.
  if (stage.startsWith("SOME_")) return "warning";
  return "info";
}

/** Today in the store's time zone, as YYYY-MM-DD. */
export const storeToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());

/** A YYYY-MM-DD date as "12 Dec 2026". */
export const day = (ymd: string | null | undefined) =>
  ymd
    ? new Date(`${ymd}T00:00:00Z`).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" })
    : "—";

/** The Orders app, where staff book and progress orders on the shop's phones. Vendor links open its /v/ page. */
export const ORDERS_APP_URL = process.env.NEXT_PUBLIC_ORDERS_APP_URL ?? "http://localhost:3010";

/** The Vendors app: vendor ledger, bills and documents. */
export const VENDORS_APP_URL = process.env.NEXT_PUBLIC_VENDORS_APP_URL ?? "http://localhost:3020";

/** The Staff app: one's own day on a store phone, and the attendance kiosk on the entrance tablet. */
export const STAFF_APP_URL = process.env.NEXT_PUBLIC_STAFF_APP_URL ?? "http://localhost:3030";

/** Store apps a device can be set up for (each app on a phone is set up separately). */
export const STORE_APPS = [
  { key: "orders", label: "Orders", url: ORDERS_APP_URL },
  { key: "vendors", label: "Vendors", url: VENDORS_APP_URL },
  { key: "staff", label: "Staff", url: STAFF_APP_URL },
] as const;
