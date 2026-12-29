"use client";

import {
  Badge,
  Button,
  Card,
  Checkbox,
  ConfirmDialog,
  Empty,
  ErrorState,
  Field,
  Input,
  Modal,
  PageHeader,
  PageSkeleton,
} from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { phone as fmtPhone, storeDateTime as fmtDateTime } from "@/lib/format";
import { day as fmtDate } from "@/lib/orders";
import { cn } from "@/lib/utils";
import { useCan } from "@/providers/auth";
import { VendorPieces } from "../_components/vendor-pieces";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BookOpen,
  ChevronDown,
  Copy,
  Download,
  Eye,
  EyeOff,
  ImageOff,
  MessageCircle,
  Paperclip,
  Pencil,
  Phone,
  Plus,
  Power,
  RotateCcw,
  Search,
  Ban,
} from "lucide-react";
import { useParams } from "next/navigation";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { BookEntryDialog } from "../_components/book-entry-dialog";
import { ReceiptGrid } from "../_components/receipts";
import { VendorDialog } from "../_components/vendor-dialog";
import {
  atTouch,
  eps,
  grams,
  kindDef,
  metalDef,
  owes,
  qty,
  signed,
  toneClass,
  touchLabel,
  vendorMetals,
  vendorTouch,
} from "@/lib/vendor-book";
import type { Balances, BookKind, BookRow, Vendor, VendorBook } from "@/lib/types";

export default function VendorPageRoute() {
  return <VendorPage />;
}

/** One vendor: its balances, its book (every entry with the balances after it and its receipts), and its details. */
function VendorPage() {
  const { id } = useParams<{ id: string }>();
  const qc = useQueryClient();
  const can = useCan();
  const manager = can("vendors.manage");
  // Change request (Dec 2026): reassigning and recalling pieces is an order change too.
  const canMove = manager || can("orders.edit");

  const { data, error, isLoading } = useQuery({ queryKey: ["vendor-book", id], queryFn: () => api.get<VendorBook>(`/vendors/${id}/book`) });
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["vendor-book", id] });
    qc.invalidateQueries({ queryKey: ["vendors"] });
  };

  const [q, setQ] = useState("");
  const [billsOnly, setBillsOnly] = useState(false);
  const [showVoided, setShowVoided] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [form, setForm] = useState<{ existing?: BookRow; kind?: BookKind } | null>(null);
  const [editingVendor, setEditingVendor] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [voiding, setVoiding] = useState<BookRow | null>(null);
  const [reason, setReason] = useState("");

  const active = useMutation({
    mutationFn: (isActive: boolean) => api.patch<Vendor>(`/vendors/${id}`, { isActive }),
    onSuccess: (v) => {
      toast.success(v.isActive ? `${v.name} is active again` : `${v.name} marked inactive`);
      setToggling(false);
      refresh();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const voidIt = useMutation({
    mutationFn: ({ e, reason }: { e: BookRow; reason: string }) => api.post(`/vendors/book/${e.id}/void`, { reason }),
    onSuccess: () => {
      toast.success("Entry voided. It no longer counts in the balances.");
      setVoiding(null);
      refresh();
    },
  });
  const restore = useMutation({
    mutationFn: (e: BookRow) => api.post(`/vendors/book/${e.id}/restore`),
    onSuccess: () => {
      toast.success("Entry brought back");
      refresh();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const entries = data?.entries;
  const voidedCount = (entries ?? []).filter((e) => e.voidedAt).length;
  const shown = useMemo(() => {
    const term = q.trim().toLowerCase();
    return (entries ?? []).filter(
      (e) =>
        (showVoided || !e.voidedAt) &&
        (!billsOnly || e.isBill) &&
        (!term || [e.summary, e.billNo, e.note, kindDef(e.kind).label].some((s) => s?.toLowerCase().includes(term))),
    );
  }, [entries, q, billsOnly, showVoided]);

  if (isLoading) return <PageSkeleton kind="detail" stats={2} />;
  if (error || !data) return <ErrorState error={error} />;

  const { vendor: v, balance } = data;
  const metals = vendorMetals(v, balance);
  const keys: (keyof Balances)[] = [...metals.map((m) => m.key), "money"];
  const onTime = v.stats.receivedTotal ? Math.round((v.stats.receivedOnTime / v.stats.receivedTotal) * 100) : null;
  const filtered = !!(q || billsOnly);
  const touches = (["gold", "silver"] as const)
    .filter((m) => vendorTouch(v, m))
    .map((m) => `${m} also shown at ${touchLabel(vendorTouch(v, m)!)}`);
  const canAdd = manager && v.isActive;

  return (
    <>
      <PageHeader
        backHref="/"
        title={
          <span className="inline-flex flex-wrap items-center gap-3">
            {v.name}
            {!v.isActive && <Badge>Inactive</Badge>}
          </span>
        }
        description={
          <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
            {v.speciality && <span>{v.speciality}</span>}
            {v.phone && (
              <>
                <a href={`tel:+91${v.phone}`} className="inline-flex items-center gap-1 font-medium text-foreground hover:underline">
                  <Phone className="size-3.5" aria-hidden /> {fmtPhone(v.phone)}
                </a>
                <a
                  href={`https://wa.me/91${v.phone}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-foreground hover:underline"
                >
                  <MessageCircle className="size-3.5" aria-hidden /> WhatsApp
                </a>
              </>
            )}
          </span>
        }
        actions={
          <>
            {data.entries.length > 0 && (
              <a href={`/api/vendors/${v.id}/book.csv`} download>
                <Button variant="ghost" icon={<Download className="size-4" aria-hidden />}>
                  Excel
                </Button>
              </a>
            )}
            {manager && (
              <Button variant="secondary" icon={<Pencil aria-hidden />} onClick={() => setEditingVendor(true)}>
                Edit
              </Button>
            )}
            {canAdd && (
              <Button icon={<Plus aria-hidden />} onClick={() => setForm({})}>
                New entry
              </Button>
            )}
          </>
        }
      />

      <div className="space-y-12">
        <div className="space-y-4">
          <div className={cn("grid grid-cols-2 gap-x-6 gap-y-6", keys.length > 2 && "lg:grid-cols-4")}>
            {keys.map((k) => {
              const n = balance[k];
              const o = owes(k, n);
              const vt = k === "gold" || k === "silver" ? vendorTouch(v, k) : null;
              return (
                <div key={k} className="min-w-0 border-l border-border pl-4">
                  <div className="text-sm text-muted-foreground">
                    {k === "money" ? "Money" : metalDef(k).label} · {o.who.toLowerCase()}
                  </div>
                  <div
                    className={cn(
                      "tabular mt-1 font-display text-[1.9rem] leading-none font-semibold tracking-tight sm:text-[2.25rem]",
                      toneClass[o.tone],
                    )}
                  >
                    {qty(k, n)}
                    {(k === "gold" || k === "silver") && (
                      <span className="ml-1 font-sans text-xs font-normal text-muted-foreground">999</span>
                    )}
                  </div>
                  {vt && Math.abs(n) > eps(k) ? (
                    <div className={cn("tabular mt-1.5 text-sm font-medium", toneClass[o.tone])}>
                      {grams(atTouch(n, vt))} @{touchLabel(vt)}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
          <p className="text-xs text-muted-foreground">
            Deals in {v.bookMetals.join(", ")}
            {touches.length ? ` · ${touches.join(", ")}` : ""}.{" "}
            {manager && (
              <button
                type="button"
                className="font-medium text-foreground underline-offset-2 hover:underline"
                onClick={() => setEditingVendor(true)}
              >
                Change
              </button>
            )}
          </p>
        </div>

        <section className="min-w-0">
          <div className="flex flex-wrap items-center gap-3 pb-4">
            <h2 className="mr-auto font-heading text-lg font-semibold">Book</h2>
            <div className="relative min-w-0 flex-1 basis-full sm:max-w-72 sm:basis-auto">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Bill no., note, amount…"
                className="pl-9"
                type="search"
                aria-label="Search the book"
              />
            </div>
            <Checkbox label="Bills only" checked={billsOnly} onCheckedChange={setBillsOnly} />
            {voidedCount > 0 && <Checkbox label={`Show voided (${voidedCount})`} checked={showVoided} onCheckedChange={setShowVoided} />}
          </div>

          {shown.length === 0 ? (
            <Empty
              icon={BookOpen}
              title={data.entries.length ? "Nothing matches" : "No entries yet"}
              description={
                data.entries.length
                  ? filtered
                    ? "Try another word, or untick Bills only."
                    : "Every entry is voided. Tick Show voided to see them."
                  : "Start with Adjust to bring over the balance from the old book, then add each receipt as it comes."
              }
              action={
                canAdd && !data.entries.length ? (
                  <div className="flex flex-wrap justify-center gap-2">
                    <Button variant="secondary" onClick={() => setForm({ kind: "ADJUST" })}>
                      Opening balance
                    </Button>
                    <Button icon={<Plus aria-hidden />} onClick={() => setForm({})}>
                      New entry
                    </Button>
                  </div>
                ) : undefined
              }
            />
          ) : (
            <ul className="divide-y divide-border/70 border-y border-border/70">
              {shown.map((e) => (
                <EntryRow
                  key={e.id}
                  e={e}
                  keys={keys}
                  open={open === e.id}
                  onToggle={() => setOpen(open === e.id ? null : e.id)}
                  manager={manager}
                  onEdit={() => setForm({ existing: e })}
                  onVoid={() => {
                    setReason("");
                    voidIt.reset();
                    setVoiding(e);
                  }}
                  onRestore={() => restore.mutate(e)}
                  restoring={restore.isPending && restore.variables?.id === e.id}
                />
              ))}
            </ul>
          )}
        </section>

        <div className="grid gap-12 lg:grid-cols-2">
          <BankDetails v={v} />
          <div className="space-y-12">
            <Card title="Orders with this vendor">
              <dl className="grid grid-cols-3 gap-4 text-sm">
                <div>
                  <dt className="text-xs text-muted-foreground">With them now</dt>
                  <dd className="tabular mt-0.5 text-lg font-semibold">{v.stats.atVendor}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Late</dt>
                  <dd className={cn("tabular mt-0.5 text-lg font-semibold", v.stats.overdue > 0 && "text-destructive")}>
                    {v.stats.overdue}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">On time</dt>
                  <dd className="tabular mt-0.5 text-lg font-semibold">
                    {onTime === null ? "—" : `${onTime}%`}
                    <span className="block text-xs font-normal text-muted-foreground">
                      of {v.stats.receivedTotal} received{v.stats.avgDaysLate ? `, ${v.stats.avgDaysLate} d late avg.` : ""}
                    </span>
                  </dd>
                </div>
              </dl>
            </Card>
            <VendorPieces vendorId={v.id} vendorName={v.name} canMove={canMove} />
            {v.notes && (
              <Card title="Notes">
                <p className="text-sm whitespace-pre-wrap">{v.notes}</p>
              </Card>
            )}
          </div>
        </div>

        {manager && (
          <div className="flex justify-end">
            <Button variant={v.isActive ? "ghost" : "secondary"} icon={<Power aria-hidden />} onClick={() => setToggling(true)}>
              {v.isActive ? "Mark inactive" : "Make active again"}
            </Button>
          </div>
        )}
      </div>

      {form && (
        <BookEntryDialog
          vendor={v}
          balance={balance}
          existing={form.existing}
          initialKind={form.kind}
          onClose={() => setForm(null)}
          onSaved={refresh}
        />
      )}
      {editingVendor && <VendorDialog vendor={v} onClose={() => setEditingVendor(false)} />}
      <Modal
        open={!!voiding}
        onClose={() => setVoiding(null)}
        title="Void this entry?"
        footer={
          <>
            <Button variant="secondary" onClick={() => setVoiding(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              loading={voidIt.isPending}
              disabled={!reason.trim()}
              onClick={() => voiding && voidIt.mutate({ e: voiding, reason: reason.trim() })}
            >
              Void entry
            </Button>
          </>
        }
      >
        {voiding && (
          <form
            className="space-y-4"
            onSubmit={(ev) => {
              ev.preventDefault();
              if (reason.trim()) voidIt.mutate({ e: voiding, reason: reason.trim() });
            }}
          >
            <p className="text-sm text-muted-foreground">
              {kindDef(voiding.kind).label} of {fmtDate(voiding.entryDate)}: {voiding.summary}. It stays in the book, crossed out, and no
              longer counts in the balances. It can be brought back.
            </p>
            <Field label="Why?" required error={voidIt.error instanceof Error ? voidIt.error.message : undefined}>
              <Input
                value={reason}
                maxLength={300}
                autoFocus
                placeholder="e.g. Entered twice"
                onChange={(ev) => setReason(ev.target.value)}
              />
            </Field>
          </form>
        )}
      </Modal>
      <ConfirmDialog
        open={toggling}
        onClose={() => setToggling(false)}
        title={v.isActive ? `Mark ${v.name} inactive?` : `Make ${v.name} active again?`}
        description={
          v.isActive
            ? "They leave the vendors list and can't be picked for new orders. Their book stays, and they can be made active again."
            : "They come back on the vendors list and can be picked for orders."
        }
        confirmLabel={v.isActive ? "Mark inactive" : "Make active"}
        loading={active.isPending}
        onConfirm={() => active.mutate(!v.isActive)}
      />
    </>
  );
}

/** One line of the book; opens to show its note, receipts and what can be done with it. */
function EntryRow({
  e,
  keys,
  open,
  onToggle,
  manager,
  onEdit,
  onVoid,
  onRestore,
  restoring,
}: {
  e: BookRow;
  keys: (keyof Balances)[];
  open: boolean;
  onToggle: () => void;
  manager: boolean;
  onEdit: () => void;
  onVoid: () => void;
  onRestore: () => void;
  restoring: boolean;
}) {
  const def = kindDef(e.kind);
  const voided = !!e.voidedAt;
  const effect: Balances = { gold: e.goldEffect, silver: e.silverEffect, diamond: e.diamondEffect, money: e.moneyEffect };
  const moved = (["gold", "silver", "diamond", "money"] as const).filter((k) => Math.abs(effect[k]) >= eps(k));
  const many = keys.length > 2;

  return (
    <li className={cn(voided && "opacity-60")}>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full items-start gap-3 py-3 text-left transition-colors hover:bg-muted/40 sm:px-2"
      >
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={def.tone}>{def.label}</Badge>
            <span className="text-xs text-muted-foreground">{fmtDate(e.entryDate)}</span>
            {e.isBill && <Badge tone="gold">Bill {e.billNo}</Badge>}
            {voided && <Badge tone="danger">Voided</Badge>}
            {e.photos.length ? (
              <span className="inline-flex items-center gap-0.5 text-xs text-muted-foreground">
                <Paperclip className="size-3" aria-hidden />
                {e.photos.length}
              </span>
            ) : (
              <span className="inline-flex items-center gap-0.5 text-xs text-destructive">
                <ImageOff className="size-3" aria-hidden />
                No photo
              </span>
            )}
          </div>
          <div className={cn("mt-1 text-sm break-words text-foreground", voided && "line-through")}>{e.summary}</div>
          {voided && <div className="mt-0.5 text-xs text-muted-foreground">Voided: {e.voidReason}</div>}
        </div>
        <div className="shrink-0 text-right">
          {!voided &&
            moved.map((k) => (
              <div
                key={k}
                className={cn("tabular text-sm leading-tight font-semibold", effect[k] < 0 ? "text-success" : "text-foreground")}
              >
                {signed(k, effect[k])}
                {many && k !== "money" ? <span className="text-xs font-normal"> {k}</span> : null}
              </div>
            ))}
          <div className="tabular mt-0.5 text-[11px] leading-snug text-muted-foreground">
            bal{" "}
            {keys
              .map((k) => `${many && k !== "money" ? `${k} ` : ""}${qty(k, e.after[k])}${e.after[k] < -eps(k) ? " theirs" : ""}`)
              .join(" · ")}
          </div>
        </div>
        <ChevronDown className={cn("mt-1 size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} aria-hidden />
      </button>

      {open && (
        <div className="space-y-4 pb-4 sm:px-2">
          {e.note && <p className="text-sm whitespace-pre-wrap">{e.note}</p>}
          <ReceiptGrid photos={e.photos} />
          <p className="text-xs text-muted-foreground">
            Entered {fmtDateTime(e.createdAt)}
            {e.createdBy ? ` by ${e.createdBy.name}` : ""}
            {voided ? ` · voided ${fmtDateTime(e.voidedAt)}${e.voidedBy ? ` by ${e.voidedBy.name}` : ""}` : ""}
          </p>
          {manager && (
            <div className="flex flex-wrap gap-2">
              {voided ? (
                <Button size="sm" variant="secondary" icon={<RotateCcw aria-hidden />} loading={restoring} onClick={onRestore}>
                  Bring back
                </Button>
              ) : (
                <>
                  <Button size="sm" variant="secondary" icon={<Pencil aria-hidden />} onClick={onEdit}>
                    Edit
                  </Button>
                  <Button size="sm" variant="ghost" className="text-destructive" icon={<Ban aria-hidden />} onClick={onVoid}>
                    Void
                  </Button>
                </>
              )}
            </div>
          )}
        </div>
      )}
    </li>
  );
}

function CopyBtn({ label, text }: { label: string; text: string }) {
  const copy = () =>
    navigator.clipboard.writeText(text).then(
      () => toast.success(`${label} copied`),
      () => toast.error("Could not copy"),
    );
  return (
    <button type="button" onClick={copy} className="text-muted-foreground hover:text-foreground" aria-label={`Copy ${label}`}>
      <Copy className="size-3.5" aria-hidden />
    </button>
  );
}

/** Bank and UPI details: the account number is hidden until asked for, and each can be copied. */
function BankDetails({ v }: { v: Vendor }) {
  const [show, setShow] = useState(false);
  const any = v.accountNo || v.ifsc || v.upiId || v.bankName || v.accountName;
  return (
    <Card
      title="Payment details"
      actions={
        v.accountNo ? (
          <Button size="sm" variant="ghost" icon={show ? <EyeOff aria-hidden /> : <Eye aria-hidden />} onClick={() => setShow((s) => !s)}>
            {show ? "Hide" : "Show"}
          </Button>
        ) : undefined
      }
    >
      {!any ? (
        <p className="text-sm text-muted-foreground">No bank or UPI details saved.</p>
      ) : (
        <dl className="grid grid-cols-1 gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
          {v.accountName && (
            <div>
              <dt className="text-xs text-muted-foreground">Account holder</dt>
              <dd className="mt-0.5">{v.accountName}</dd>
            </div>
          )}
          {v.accountNo && (
            <div>
              <dt className="text-xs text-muted-foreground">Account number</dt>
              <dd className="mt-0.5 flex items-center gap-2 font-mono">
                {show ? v.accountNo : `•••• ${v.accountNo.slice(-4)}`}
                <CopyBtn label="Account number" text={v.accountNo} />
              </dd>
            </div>
          )}
          {v.ifsc && (
            <div>
              <dt className="text-xs text-muted-foreground">IFSC</dt>
              <dd className="mt-0.5 flex items-center gap-2 font-mono">
                {v.ifsc}
                <CopyBtn label="IFSC" text={v.ifsc} />
              </dd>
            </div>
          )}
          {v.upiId && (
            <div>
              <dt className="text-xs text-muted-foreground">UPI</dt>
              <dd className="mt-0.5 flex items-center gap-2">
                {v.upiId}
                <CopyBtn label="UPI id" text={v.upiId} />
              </dd>
            </div>
          )}
          {(v.bankName || v.bankBranch) && (
            <div className="sm:col-span-2">
              <dt className="text-xs text-muted-foreground">Bank</dt>
              <dd className="mt-0.5">{[v.bankName, v.bankBranch].filter(Boolean).join(", ")}</dd>
            </div>
          )}
        </dl>
      )}
    </Card>
  );
}
