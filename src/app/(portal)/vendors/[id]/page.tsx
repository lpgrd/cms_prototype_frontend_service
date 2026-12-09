"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, FileText, Pencil, Phone, Plus, Trash2, Upload } from "lucide-react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  Alert,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  Empty,
  ErrorState,
  Input,
  PageHeader,
  PageSkeleton,
  SelectInput,
  Stat,
  Table,
  Td,
  Th,
} from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { inr, phone, storeDateTime } from "@/lib/format";
import { BILL_STATE_LABEL, DOC_KIND_LABEL, grams, KIND_LABEL, KINDS, PAY_MODE_LABEL } from "@/lib/ledger";
import { day, storeToday } from "@/lib/orders";
import type { LedgerEntry, VendorDocKind, VendorDocMeta, VendorEntryKind, VendorLedger } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useCan } from "@/providers/auth";
import { docProblem, EntryDialog, uploadDocs } from "../_components/entry-dialog";
import { VendorDialog } from "../_components/vendor-dialog";

type Tab = "ALL" | VendorEntryKind | "DOCS";
type FormState = { kind: VendorEntryKind; existing?: LedgerEntry; preset?: { billId?: string; amount?: string } } | null;

export default function VendorPage() {
  return (
    <Suspense fallback={<PageSkeleton kind="detail" />}>
      <VendorView />
    </Suspense>
  );
}

/** One vendor: details, what is owed in money and metal, the ledger, bills and documents. */
function VendorView() {
  const { id } = useParams<{ id: string }>();
  const params = useSearchParams();
  const manage = useCan()("vendors.manage");
  const qc = useQueryClient();
  const [tab, setTab] = useState<Tab>("ALL");
  const [open, setOpen] = useState<string | null>(params.get("entry"));
  const [form, setForm] = useState<FormState>(null);
  const [editing, setEditing] = useState(false);
  const [reveal, setReveal] = useState(false);
  const [deleting, setDeleting] = useState<LedgerEntry | null>(null);
  const [deletingDoc, setDeletingDoc] = useState<VendorDocMeta | null>(null);
  const [q, setQ] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [openOnly, setOpenOnly] = useState(false);

  const { data, isLoading, error } = useQuery({
    queryKey: ["vendor-ledger", id],
    queryFn: () => api.get<VendorLedger>(`/vendors/${id}/ledger`),
  });
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["vendor-ledger", id] });
    qc.invalidateQueries({ queryKey: ["vendors"] });
    qc.invalidateQueries({ queryKey: ["vendor-bills"] });
  };
  const remove = useMutation({
    mutationFn: (e: LedgerEntry) => api.delete(`/vendors/entries/${e.id}`),
    onSuccess: (_, e) => (refresh(), setDeleting(null), setOpen(null), toast.success(`${KIND_LABEL[e.kind]} deleted`)),
    onError: (e) => toast.error(errorMessage(e)),
  });
  const removeDoc = useMutation({
    mutationFn: (d: VendorDocMeta) => api.delete(`/vendors/docs/${d.id}`),
    onSuccess: () => (refresh(), setDeletingDoc(null), toast.success("Document deleted")),
    onError: (e) => toast.error(errorMessage(e)),
  });
  const attach = useMutation({
    mutationFn: ({ files, entryId, kind }: { files: File[]; entryId?: string; kind?: VendorDocKind }) => {
      const problem = docProblem(files);
      if (problem) throw new Error(problem);
      return uploadDocs(id, files, entryId, kind);
    },
    onSuccess: (_, v) => (refresh(), toast.success(`${v.files.length} document${v.files.length > 1 ? "s" : ""} saved`)),
    onError: (e) => toast.error(errorMessage(e)),
  });

  const entries = useMemo(() => data?.entries ?? [], [data]);
  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    return entries.filter(
      (e) =>
        (!from || e.entryDate >= from) &&
        (!to || e.entryDate <= to) &&
        (!term ||
          [e.refNo, e.description, e.notes, e.category, e.summary, e.amount].some((x) => x && String(x).toLowerCase().includes(term))),
    );
  }, [entries, q, from, to]);

  if (isLoading) return <PageSkeleton kind="detail" />;
  if (error || !data) {
    return (
      <>
        <PageHeader backHref="/vendors" title="Couldn't load this vendor" />
        <ErrorState error={error} />
      </>
    );
  }

  const { vendor: v, totals: t } = data;
  const byId = Object.fromEntries(entries.map((e) => [e.id, e]));
  const docsFor = (entryId: string) => data.docs.filter((d) => d.entryId === entryId);
  const s = v.stats;
  const shown =
    tab === "ALL"
      ? filtered
      : tab === "DOCS"
        ? []
        : filtered.filter((e) => e.kind === tab && (tab !== "BILL" || !openOnly || e.bill?.state !== "PAID"));
  const tabCount = (k: Tab) =>
    k === "ALL" ? entries.length : k === "DOCS" ? data.docs.length : entries.filter((e) => e.kind === k).length;

  return (
    <>
      <PageHeader
        backHref="/vendors"
        title={
          <span className="flex flex-wrap items-center gap-3">
            {v.name}
            {!v.isActive && <Badge>Inactive</Badge>}
          </span>
        }
        description={
          <span className="space-y-1">
            <span className="block">{v.speciality || "No speciality noted"}</span>
            {v.phone && (
              <span className="flex flex-wrap gap-4">
                <a className="inline-flex items-center gap-1 text-primary hover:underline" href={`tel:+91${v.phone}`}>
                  <Phone className="size-3.5" aria-hidden />
                  {phone(v.phone)}
                </a>
                <a className="text-primary hover:underline" href={`https://wa.me/91${v.phone}`} target="_blank" rel="noopener">
                  WhatsApp
                </a>
              </span>
            )}
            {(v.accountNo || v.upiId) && (
              <span className="block text-xs">
                {v.accountNo && (
                  <>
                    {[v.accountName, v.bankName].filter(Boolean).join(", ")} A/c {reveal ? v.accountNo : `••••${v.accountNo.slice(-4)}`}
                    {v.ifsc ? ` · ${v.ifsc}` : ""}
                    {v.bankBranch ? ` · ${v.bankBranch}` : ""}
                    <button type="button" className="ml-2 text-primary underline" onClick={() => setReveal((r) => !r)}>
                      {reveal ? "hide" : "show"}
                    </button>
                    {reveal && (
                      <button
                        type="button"
                        className="ml-2 text-primary underline"
                        onClick={() => navigator.clipboard?.writeText(v.accountNo!).then(() => toast.success("Account number copied"))}
                      >
                        copy
                      </button>
                    )}
                  </>
                )}
                {v.upiId && `${v.accountNo ? " · " : ""}UPI ${v.upiId}`}
              </span>
            )}
          </span>
        }
        actions={
          <>
            <a
              href={`/api/vendors/${v.id}/statement.csv`}
              download
              className={cn(
                "inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline",
                !entries.length && "pointer-events-none opacity-50",
              )}
            >
              <Download className="size-4" aria-hidden />
              Statement (Excel)
            </a>
            {manage && (
              <Button variant="secondary" icon={<Pencil className="size-4" aria-hidden />} onClick={() => setEditing(true)}>
                Edit details
              </Button>
            )}
          </>
        }
      />

      <div className="mb-10 grid grid-cols-2 gap-6 md:grid-cols-4">
        <Stat
          label="To pay"
          value={inr(t.outstanding)}
          sub={t.outstanding < 0 ? "paid in advance" : `billed ${inr(t.billed)} · paid ${inr(t.paid)}`}
          accent
        />
        <Stat
          label="Grams not fixed"
          value={grams(t.gramsUnfixed)}
          sub={
            Object.entries(data.byCategory)
              .filter(([, r]) => Math.abs(r.unfixed) > 0.0005)
              .map(([c, r]) => `${c} ${grams(r.unfixed)}`)
              .join(" · ") || "all fixed or settled"
          }
        />
        <Stat
          label="Fixed, not billed"
          value={inr(t.fixedUnbilled)}
          sub={`${t.unbilledFixes} rate fix${t.unbilledFixes === 1 ? "" : "es"}`}
        />
        <Stat
          label="Bills open"
          value={data.openBills}
          sub={data.overdueBills ? `${data.overdueBills} past pay-by date` : "none overdue"}
        />
      </div>

      <div className="mb-10 grid gap-x-12 gap-y-10 lg:grid-cols-3">
        {Object.keys(data.byCategory).length > 0 && (
          <Card title="Grams by category" padded={false} className="lg:col-span-2">
            <Table>
              <thead>
                <tr>
                  <Th>Category</Th>
                  <Th className="text-right">Bought</Th>
                  <Th className="text-right">Rate fixed</Th>
                  <Th className="text-right">Metal given</Th>
                  <Th className="text-right">Adjusted</Th>
                  <Th className="text-right">Not fixed</Th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(data.byCategory).map(([c, r]) => (
                  <tr key={c}>
                    <Td>{c}</Td>
                    <Td className="tabular text-right">{grams(r.bought)}</Td>
                    <Td className="tabular text-right">{grams(r.fixed)}</Td>
                    <Td className="tabular text-right">{grams(r.given)}</Td>
                    <Td className="tabular text-right">{r.adjusted ? grams(r.adjusted, true) : "—"}</Td>
                    <Td className="tabular text-right font-semibold">{grams(r.unfixed)}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </Card>
        )}
        <Card title="Custom orders">
          <dl className="grid grid-cols-2 gap-4 text-sm">
            <div>
              <dt className="text-xs text-muted-foreground">With them now</dt>
              <dd className="text-lg font-semibold">{s.atVendor}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Overdue</dt>
              <dd className={cn("text-lg font-semibold", s.overdue > 0 && "text-destructive")}>{s.overdue}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">On time</dt>
              <dd className="text-lg font-semibold">
                {s.receivedTotal ? `${Math.round((s.receivedOnTime / s.receivedTotal) * 100)}%` : "—"}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Avg. days late</dt>
              <dd className="text-lg font-semibold">{s.avgDaysLate ?? "—"}</dd>
            </div>
          </dl>
          <Link href={`/orders?vendorId=${v.id}`} className="mt-3 inline-block text-sm font-medium text-primary hover:underline">
            Their open orders
          </Link>
        </Card>
      </div>

      {manage && (
        <div className="mb-6 flex flex-wrap gap-2">
          {KINDS.map((k) => (
            <Button
              key={k}
              size="sm"
              variant={k === "ADJUSTMENT" ? "ghost" : "secondary"}
              icon={<Plus className="size-4" aria-hidden />}
              onClick={() => setForm({ kind: k })}
            >
              {KIND_LABEL[k]}
            </Button>
          ))}
        </div>
      )}

      <nav aria-label="Ledger" className="mb-4 flex gap-1 overflow-x-auto border-b border-border">
        {(["ALL", "BILL", "PAYMENT", "PURCHASE", "RATE_FIX", "METAL_GIVEN", "ADJUSTMENT", "DOCS"] as Tab[]).map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={tab === k}
            onClick={() => setTab(k)}
            className={cn(
              "-mb-px shrink-0 border-b-2 px-3 py-2 text-sm font-medium whitespace-nowrap transition-colors",
              tab === k ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {k === "ALL" ? "All activity" : k === "DOCS" ? "Documents" : KIND_LABEL[k]}{" "}
            <span className="text-xs text-muted-foreground">{tabCount(k)}</span>
          </button>
        ))}
      </nav>

      {tab !== "DOCS" ? (
        <>
          <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center">
            <Input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Bill no., ref no., item, note or amount"
              aria-label="Search the ledger"
              className="sm:max-w-xs"
            />
            <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From" className="sm:w-40" />
            <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label="To" className="sm:w-40" />
            {tab === "BILL" && (
              <SelectInput
                className="sm:w-44"
                aria-label="Bills"
                value={openOnly ? "open" : "all"}
                onValueChange={(x) => setOpenOnly(x === "open")}
                options={[
                  { value: "all", label: "All bills" },
                  { value: "open", label: "Not fully paid" },
                ]}
              />
            )}
          </div>
          {!shown.length ? (
            <Empty
              title={entries.length ? "Nothing matches" : "No entries yet"}
              description={
                entries.length
                  ? undefined
                  : "Record what you bought (grams), when the rate was fixed, the bill and each payment. Attach bill copies and receipts to each."
              }
            />
          ) : (
            <ul className="divide-y divide-border border-y border-border">
              {shown.map((e) => {
                const isOpen = open === e.id;
                const docs = docsFor(e.id);
                const bill = e.billId ? byId[e.billId] : null;
                const onBill = e.kind === "BILL" ? entries.filter((x) => x.billId === e.id) : [];
                const money = e.amount !== null && e.kind !== "PURCHASE" ? Number(e.amount) : null;
                return (
                  <li key={e.id} className={cn(isOpen && "bg-accent/30")}>
                    <button
                      type="button"
                      className="flex w-full items-start gap-3 px-2 py-3 text-left"
                      onClick={() => setOpen(isOpen ? null : e.id)}
                      aria-expanded={isOpen}
                    >
                      <Badge tone={e.kind === "PAYMENT" ? "success" : e.kind === "BILL" ? "gold" : "neutral"}>{KIND_LABEL[e.kind]}</Badge>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm">{e.summary || "—"}</span>
                        <span className="block text-xs text-muted-foreground">
                          {day(e.entryDate)}
                          {bill ? ` · on bill ${bill.refNo ? `#${bill.refNo}` : day(bill.entryDate)}` : ""}
                          {e.kind === "PAYMENT" && !e.billId ? " · on account" : ""}
                          {e.docCount ? ` · ${e.docCount} document${e.docCount > 1 ? "s" : ""}` : ""}
                          {e.kind === "BILL" && e.dueDate ? ` · pay by ${day(e.dueDate)}` : ""}
                        </span>
                      </span>
                      <span className="shrink-0 text-right">
                        {money !== null && (
                          <span className={cn("tabular block text-sm font-semibold", e.kind === "PAYMENT" && "text-primary")}>
                            {e.kind === "PAYMENT" ? "−" : e.kind === "ADJUSTMENT" && money < 0 ? "−" : ""}
                            {inr(Math.abs(money))}
                          </span>
                        )}
                        {e.bill && (
                          <Badge tone={e.bill.state === "PAID" ? "success" : e.bill.state === "PART" ? "warning" : "danger"}>
                            {e.bill.state === "PART" ? `Due ${inr(e.bill.balance)}` : BILL_STATE_LABEL[e.bill.state]}
                          </Badge>
                        )}
                        {tab === "ALL" && (
                          <span className="tabular block text-[11px] text-muted-foreground">
                            owed {inr(e.balance.money)} · {grams(e.balance.grams)}
                          </span>
                        )}
                      </span>
                    </button>
                    {isOpen && (
                      <div className="space-y-3 px-2 pb-4 text-sm">
                        <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-xs sm:grid-cols-4">
                          {(
                            [
                              ["Category", e.category],
                              ["Grams", e.weightG ? grams(e.weightG, e.kind === "ADJUSTMENT") : null],
                              ["Pieces", e.pieces],
                              [
                                "Touch",
                                e.touchPct
                                  ? `${Number(e.touchPct)}% (fine ${grams((Number(e.weightG ?? 0) * Number(e.touchPct)) / 100)})`
                                  : null,
                              ],
                              ["Rate", e.rate ? `${inr(Number(e.rate))} / g` : null],
                              [e.kind === "PURCHASE" ? "Making / other" : "Amount", e.amount !== null ? inr(Number(e.amount)) : null],
                              ["Paid by", e.payMode ? PAY_MODE_LABEL[e.payMode] : null],
                              [e.kind === "BILL" ? "Bill no." : "Ref no.", e.refNo],
                              ["Entered", `${storeDateTime(e.createdAt)}${e.createdBy ? ` by ${e.createdBy.name}` : ""}`],
                            ] as [string, string | number | null][]
                          )
                            .filter(([, val]) => val !== null && val !== "")
                            .map(([k, val]) => (
                              <div key={k}>
                                <dt className="text-muted-foreground">{k}</dt>
                                <dd>{val}</dd>
                              </div>
                            ))}
                        </dl>
                        {e.notes && <p className="whitespace-pre-wrap">{e.notes}</p>}
                        {e.bill && (
                          <div>
                            <div className="text-xs font-semibold text-muted-foreground uppercase">
                              Paid {inr(e.bill.paid)} of {inr(Number(e.amount))} · balance {inr(e.bill.balance)}
                            </div>
                            {onBill.length > 0 && (
                              <ul className="mt-1 space-y-0.5 text-xs">
                                {[...onBill]
                                  .sort((a, b) => a.entryDate.localeCompare(b.entryDate))
                                  .map((x) => (
                                    <li key={x.id}>
                                      {day(x.entryDate)} · {KIND_LABEL[x.kind]} · {x.summary}
                                    </li>
                                  ))}
                              </ul>
                            )}
                          </div>
                        )}
                        {docs.length > 0 && <DocGrid docs={docs} onDelete={manage ? setDeletingDoc : undefined} />}
                        {manage && (
                          <div className="flex flex-wrap gap-2">
                            {e.bill && e.bill.state !== "PAID" && (
                              <Button
                                size="sm"
                                onClick={() => setForm({ kind: "PAYMENT", preset: { billId: e.id, amount: e.bill!.balance.toFixed(2) } })}
                              >
                                Pay this bill
                              </Button>
                            )}
                            <FilePick label="Attach" onFiles={(files) => attach.mutate({ files, entryId: e.id })} />
                            <Button
                              size="sm"
                              variant="secondary"
                              icon={<Pencil className="size-4" aria-hidden />}
                              onClick={() => setForm({ kind: e.kind, existing: e })}
                            >
                              Edit
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              icon={<Trash2 className="size-4" aria-hidden />}
                              onClick={() => setDeleting(e)}
                            >
                              Delete
                            </Button>
                          </div>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </>
      ) : (
        <div className="space-y-4">
          {manage && <FilePick label="Upload documents" onFiles={(files) => attach.mutate({ files, kind: "OTHER" })} />}
          {attach.isPending && <Alert>Uploading…</Alert>}
          {data.docs.length ? (
            <DocGrid
              docs={data.docs}
              onDelete={manage ? setDeletingDoc : undefined}
              caption={(d) => {
                const e = d.entryId ? byId[d.entryId] : null;
                return e
                  ? `${DOC_KIND_LABEL[d.kind]} · ${KIND_LABEL[e.kind]}${e.refNo ? ` #${e.refNo}` : ""} · ${day(e.entryDate)}`
                  : `${DOC_KIND_LABEL[d.kind]} · not on an entry`;
              }}
            />
          ) : (
            <Empty icon={FileText} title="No documents yet" description="Attach bills and receipts to entries, or upload them here." />
          )}
        </div>
      )}

      {form && (
        <EntryDialog
          vendorId={v.id}
          kind={form.kind}
          existing={form.existing}
          preset={form.preset}
          entries={entries}
          onClose={() => setForm(null)}
        />
      )}
      {editing && <VendorDialog vendor={v} onClose={() => setEditing(false)} />}
      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        title={`Delete this ${deleting ? KIND_LABEL[deleting.kind].toLowerCase() : "entry"}?`}
        description={
          <>
            {deleting && `${day(deleting.entryDate)} · ${deleting.summary}. `}
            {deleting && docsFor(deleting.id).length ? "Its documents stay under Documents. " : ""}
            {deleting?.kind === "BILL" && entries.some((x) => x.billId === deleting.id)
              ? "Payments and rate fixes on this bill are kept, no longer linked to it."
              : ""}
          </>
        }
        confirmLabel="Delete"
        loading={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting)}
      />
      <ConfirmDialog
        open={!!deletingDoc}
        onClose={() => setDeletingDoc(null)}
        title="Delete this document?"
        description={`${deletingDoc?.fileName ?? "The file"} is removed for good.`}
        confirmLabel="Delete"
        loading={removeDoc.isPending}
        onConfirm={() => deletingDoc && removeDoc.mutate(deletingDoc)}
      />
      <p className="mt-10 text-xs text-muted-foreground">As of {day(storeToday())}.</p>
    </>
  );
}

function FilePick({ label, onFiles }: { label: string; onFiles: (files: File[]) => void }) {
  return (
    <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-border px-3 text-sm font-medium hover:bg-accent">
      <Upload className="size-4" aria-hidden />
      {label}
      <input
        type="file"
        multiple
        accept="image/jpeg,image/png,image/webp,application/pdf"
        className="sr-only"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (files.length) onFiles(files);
        }}
      />
    </label>
  );
}

/** Thumbnails for photos, an icon for PDFs; each opens the file. */
function DocGrid({
  docs,
  onDelete,
  caption,
}: {
  docs: VendorDocMeta[];
  onDelete?: (d: VendorDocMeta) => void;
  caption?: (d: VendorDocMeta) => string;
}) {
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
      {docs.map((d) => (
        <li key={d.id} className="group relative">
          <a href={`/api/vendors/docs/${d.id}`} target="_blank" rel="noopener" className="block">
            {d.contentType.startsWith("image/") ? (
              // eslint-disable-next-line @next/next/no-img-element -- authenticated API image
              <img
                src={`/api/vendors/docs/${d.id}`}
                alt={d.fileName ?? "Document"}
                loading="lazy"
                className="aspect-square w-full rounded-md border border-border object-cover"
              />
            ) : (
              <span className="flex aspect-square w-full flex-col items-center justify-center gap-1 rounded-md border border-border bg-muted text-muted-foreground">
                <FileText className="size-8" aria-hidden />
                <span className="text-xs">PDF</span>
              </span>
            )}
          </a>
          <div className="mt-1 truncate text-xs" title={d.fileName ?? undefined}>
            {caption ? caption(d) : (d.fileName ?? DOC_KIND_LABEL[d.kind])}
          </div>
          {onDelete && (
            <button
              type="button"
              onClick={() => onDelete(d)}
              aria-label={`Delete ${d.fileName ?? "document"}`}
              className="absolute top-1 right-1 rounded bg-background/90 p-1 opacity-0 shadow-sm transition-opacity group-hover:opacity-100 focus:opacity-100"
            >
              <Trash2 className="size-3.5 text-destructive" />
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}
