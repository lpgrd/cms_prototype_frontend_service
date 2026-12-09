// Labels for the vendor ledger, as the backend's ledger-rules.ts names them.
import type { BillState, PayMode, VendorDocKind, VendorEntryKind } from "@/lib/types";

export const KIND_LABEL: Record<VendorEntryKind, string> = {
  PURCHASE: "Purchase",
  RATE_FIX: "Rate fixed",
  BILL: "Bill",
  PAYMENT: "Payment",
  METAL_GIVEN: "Metal given",
  ADJUSTMENT: "Adjustment",
};

export const KIND_HINT: Record<VendorEntryKind, string> = {
  PURCHASE: "Goods or grams received from the vendor",
  RATE_FIX: "Grams fixed at a rate per gram",
  BILL: "A bill raised by the vendor",
  PAYMENT: "Money paid to the vendor",
  METAL_GIVEN: "Gold or silver given instead of money",
  ADJUSTMENT: "A correction to the grams or money owed (+ or −)",
};

export const KINDS = Object.keys(KIND_LABEL) as VendorEntryKind[];

export const PAY_MODE_LABEL: Record<PayMode, string> = {
  BANK: "Bank transfer",
  UPI: "UPI",
  CASH: "Cash",
  CHEQUE: "Cheque",
  OTHER: "Other",
};

export const DOC_KIND_LABEL: Record<VendorDocKind, string> = {
  BILL: "Bill",
  RECEIPT: "Payment receipt",
  PURCHASE: "Purchase slip",
  RATE_FIX: "Rate fix slip",
  OTHER: "Other",
};

export const BILL_STATE_LABEL: Record<BillState, string> = { PAID: "Paid", PART: "Part paid", UNPAID: "Unpaid" };

export const LEDGER_CATEGORIES = ["22K", "24K", "18K", "Fine gold", "925 Silver", "Silver", "Other"];

/** "1,234.500 g" (signed with + when asked, for adjustments). */
export const grams = (v: number | string | null | undefined, signed = false) => {
  if (v === null || v === undefined || v === "") return "—";
  const n = Number(v);
  return `${signed && n > 0 ? "+" : ""}${n.toLocaleString("en-IN", { minimumFractionDigits: 3, maximumFractionDigits: 3 })} g`;
};
