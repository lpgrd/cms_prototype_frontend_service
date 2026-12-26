import { ApiError } from "@/lib/api";
import type { Balances, BookKind, BookPhoto, Direction, Metal, Vendor } from "@/lib/types";

type Tone = "neutral" | "gold" | "success" | "danger" | "warning" | "info";

/**
 * The vendor book (backend: modules/vendors/book-rules.ts; the store Vendors app has the same file). Gold and silver are kept in fine grams (999 counts as
 * 100% pure), diamond in carats, money in rupees. + = we owe the vendor, − = the vendor owes us.
 */

export const BOOK_KINDS: { key: BookKind; label: string; tone: Tone; hint: string }[] = [
  { key: "IN", label: "Received", tone: "warning", hint: "Came from the vendor: balances go up" },
  { key: "OUT", label: "Given", tone: "success", hint: "Went to the vendor: balances go down" },
  { key: "CONVERT", label: "Convert", tone: "info", hint: "Turn a balance into money at a rate, or money into metal" },
  { key: "ADJUST", label: "Adjust", tone: "neutral", hint: "Type what a balance should be: opening balance, corrections" },
];
export const kindDef = (k: BookKind) => BOOK_KINDS.find((x) => x.key === k)!;

export interface MetalDef {
  key: Metal;
  label: string;
  /** Gold and silver are entered as weight × touch; diamond as carats. */
  touch: boolean;
  unit: "g" | "ct";
  /** Quick touches offered besides 999 (as the vendor's "also show at"). */
  quick: number[];
  rateUnit: string;
}
export const METALS: MetalDef[] = [
  { key: "gold", label: "Gold", touch: true, unit: "g", quick: [92, 91.6, 92.5], rateUnit: "fine gram" },
  { key: "silver", label: "Silver", touch: true, unit: "g", quick: [92.5, 80, 70], rateUnit: "fine gram" },
  { key: "diamond", label: "Diamond", touch: false, unit: "ct", quick: [], rateUnit: "carat" },
];
export const metalDef = (m: Metal) => METALS.find((x) => x.key === m)!;
export const KEYS = ["gold", "silver", "diamond", "money"] as const;
export const ZERO: Balances = { gold: 0, silver: 0, diamond: 0, money: 0 };

/** Below this a balance counts as settled. */
export const eps = (k: keyof Balances) => (k === "money" ? 0.005 : 0.0005);
export const r2 = (v: number) => Math.round(v * 100) / 100;

/**
 * A touch as typed, as a percentage (what the book stores: 999 = 100). Shops write touch both ways: as a
 * percentage (92, 91.6) and in parts per thousand (916, 925, 750). A number over 100 is read as parts per thousand,
 * so 916 → 91.6; 999 (and 1000) is pure, 100. Null when it isn't a number or is over 1000.
 */
export function parseTouch(s: string): number | null {
  const t = s.trim();
  if (!t) return null;
  const n = Number(t);
  if (!Number.isFinite(n) || n <= 0 || n > 1000) return null;
  if (n <= 100) return n;
  return n >= 999 ? 100 : r2(n / 10);
}
export const r3 = (v: number) => Math.round(v * 1000) / 1000;

/** Metals shown for a vendor: what it deals in, plus any that still has a balance. */
export function vendorMetals(v: Pick<Vendor, "bookMetals">, bal?: Partial<Balances>) {
  const on = new Set<Metal>(v.bookMetals?.length ? v.bookMetals : ["gold"]);
  return METALS.filter((m) => on.has(m.key) || Math.abs(bal?.[m.key] ?? 0) > eps(m.key));
}
/** The touch a vendor's gold / silver balance is also shown at, if any. */
export const vendorTouch = (v: Pick<Vendor, "goldTouch" | "silverTouch">, m: Metal) =>
  m === "gold" ? v.goldTouch : m === "silver" ? v.silverTouch : null;

// ---- Words and numbers ----

const fixed = (d: number) => new Intl.NumberFormat("en-IN", { minimumFractionDigits: d, maximumFractionDigits: d });
const f3 = fixed(3);
const rupee0 = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
const rupee2 = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** "18.050 g" (no sign). */
export const grams = (v: number) => `${f3.format(Math.abs(v))} g`;
/** "₹4,500" or "₹4,500.50" (no sign). */
export const rs = (v: number) => (Math.abs(v % 1) > 0.004 ? rupee2 : rupee0).format(Math.abs(v));
/** A balance or quantity in its unit, no sign. */
export const qty = (k: keyof Balances, v: number) => (k === "money" ? rs(v) : k === "diamond" ? `${f3.format(Math.abs(v))} ct` : grams(v));
/** "+18.050 g" / "−₹4,500". */
export const signed = (k: keyof Balances, v: number) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${qty(k, v)}`;
export const touchLabel = (t: number) => (Number(t) === 100 ? "999" : String(Number(t)));
/** Fine grams seen at a touch: 9.2 g fine = 10 g @92. */
export const atTouch = (fine: number, touch: number) => (fine * 100) / touch;

/** Who owes whom for a balance. */
export function owes(k: keyof Balances, v: number): { who: string; short: string; tone: "owe" | "owed" | "settled" } {
  if (v > eps(k)) return { who: "We owe", short: "we owe", tone: "owe" };
  if (v < -eps(k)) return { who: "Vendor owes us", short: "owes us", tone: "owed" };
  return { who: "Settled", short: "settled", tone: "settled" };
}
export const toneClass = { owe: "text-foreground", owed: "text-success", settled: "text-muted-foreground" } as const;

// ---- What an entry will do (the same sums as the backend's workOut, for the "after this entry" preview) ----

export interface Draft {
  kind: BookKind;
  gold: { weight: number | null; touch: number | null; inBook: boolean };
  silver: { weight: number | null; touch: number | null; inBook: boolean };
  diamond: { ct: number | null; inBook: boolean };
  amount: number | null;
  moneyIn: boolean;
  convert: {
    metal: Metal;
    direction: Direction;
    quantity: number | null;
    rate: number | null;
    amount: number | null;
    side?: number | null;
  };
  /** ADJUST: what each balance should be (signed). */
  set: Balances;
}

export const fineOf = (weight: number | null, touch: number | null) => (weight && touch ? r3((weight * touch) / 100) : null);

/** The things an IN / OUT entry carries (in the order of the form). */
export function inOutThings(d: Draft, metals: MetalDef[]) {
  const out: { key: keyof Balances; qty: number; inBook: boolean }[] = [];
  for (const m of metals) {
    if (m.key === "diamond") {
      if (d.diamond.ct) out.push({ key: "diamond", qty: d.diamond.ct, inBook: d.diamond.inBook });
    } else {
      const fine = fineOf(d[m.key].weight, d[m.key].touch);
      if (fine) out.push({ key: m.key, qty: fine, inBook: d[m.key].inBook });
    }
  }
  if (d.amount) out.push({ key: "money", qty: d.amount, inBook: d.moneyIn });
  return out;
}

/** The change an entry makes to each balance, given the balances without it. */
export function effectOf(d: Draft, base: Balances, metals: MetalDef[]): Balances {
  const e = { ...ZERO };
  if (d.kind === "IN" || d.kind === "OUT") {
    const sign = d.kind === "IN" ? 1 : -1;
    const things = inOutThings(d, metals);
    for (const t of things) if (things.length === 1 || t.inBook) e[t.key] = sign * t.qty;
  } else if (d.kind === "CONVERT") {
    const c = d.convert;
    const amount = c.amount ?? (c.quantity && c.rate ? r2(c.quantity * c.rate) : 0);
    const toMoney = c.direction === "TO_MONEY";
    const side = c.side ?? ((toMoney ? base[c.metal] : base.money) < 0 ? -1 : 1);
    e[c.metal] = (toMoney ? -side : side) * (c.quantity ?? 0);
    e.money = (toMoney ? side : -side) * amount;
  } else {
    for (const k of KEYS) e[k] = (k === "money" ? r2 : r3)(d.set[k] - base[k]);
  }
  return e;
}

export const plus = (a: Balances, b: Balances): Balances => ({
  gold: r3(a.gold + b.gold),
  silver: r3(a.silver + b.silver),
  diamond: r3(a.diamond + b.diamond),
  money: r2(a.money + b.money),
});
export const minus = (a: Balances, b: Balances): Balances =>
  plus(a, { gold: -b.gold, silver: -b.silver, diamond: -b.diamond, money: -b.money });

// ---- Files ----

const MAX_BYTES = 10 * 1024 * 1024;
const TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
export const isPdf = (f: { type?: string; contentType?: string; name?: string }) =>
  f.type === "application/pdf" || f.contentType === "application/pdf" || !!f.name?.toLowerCase().endsWith(".pdf");

/** A receipt photo or PDF as the API serves it (the portal's session cookie goes with it). */
export const docUrl = (id: string) => `/api/vendors/docs/${id}`;

/** Uploads a receipt photo or PDF; the entry's save attaches it. */
export async function uploadReceipt(vendorId: string, f: File): Promise<BookPhoto> {
  if (!TYPES.includes(f.type)) throw new Error(`${f.name}: only photos (JPEG, PNG, WebP) and PDFs`);
  if (f.size > MAX_BYTES) throw new Error(`${f.name} is larger than 10 MB`);
  const res = await fetch(`/api/vendors/${vendorId}/docs?${new URLSearchParams({ fileName: f.name.slice(0, 200) })}`, {
    method: "POST",
    credentials: "same-origin",
    headers: { "content-type": f.type },
    body: f,
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({})))?.error ?? {};
    throw new ApiError(res.status, err.code ?? "ERROR", `${f.name}: ${err.message ?? "upload failed"}`);
  }
  return res.json();
}
