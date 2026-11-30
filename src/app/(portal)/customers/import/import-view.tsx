"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, FileSpreadsheet, Upload, Users } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { DragEvent, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Pagination } from "@/components/list-controls";
import {
  Alert,
  Button,
  Card,
  ConfirmDialog,
  DefinitionList,
  Empty,
  ErrorState,
  HIDE_BELOW,
  PageHeader,
  PageSkeleton,
  SelectInput,
  Stat,
  StatusBadge,
  Table,
  Td,
  Th,
} from "@/components/ui";
import { buttonVariants } from "@/components/ui/button";
import { api, ApiError, errorMessage } from "@/lib/api";
import { dateTime, mobile, number, plural, RELATIONSHIPS } from "@/lib/format";
import type { ConflictAction, CustomerImport, ImportConflict, ImportField, ImportListItem, Relationship } from "@/lib/types";
import { cn } from "@/lib/utils";

const FIELD_LABELS: Record<ImportField, string> = {
  name: "Customer name",
  mobile: "Phone number",
  relation: "S/O, D/O, W/O, C/O",
  address: "Address",
  city: "City",
  state: "State",
};

const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

/** Sends the file as the raw request body (the API reads .xlsx and .csv); errors come back like any API error. */
async function uploadFile(file: File): Promise<CustomerImport> {
  const res = await fetch("/api/customer-imports", {
    method: "POST",
    credentials: "same-origin",
    headers: { "content-type": file.type || "application/octet-stream", "x-file-name": encodeURIComponent(file.name) },
    body: file,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = data?.error ?? {};
    throw new ApiError(
      res.status,
      err.code ?? "ERROR",
      res.status === 413 ? "The file is too large (25 MB at most)." : (err.message ?? "Upload failed"),
    );
  }
  return data as CustomerImport;
}

/**
 * Import customers from a spreadsheet: upload, review what will happen (and decide about numbers that already belong
 * to a customer), then import in the background with a per-row report. The import in progress is kept in ?id=, so a
 * refresh or a shared link returns to it.
 */
export function ImportView() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const id = params.get("id");
  const qc = useQueryClient();

  const setId = (next: string | null) => router.replace(next ? `${pathname}?id=${next}` : pathname, { scroll: false });

  const { data, isLoading, error } = useQuery({
    queryKey: ["customer-import", id],
    queryFn: () => api.get<CustomerImport>(`/customer-imports/${id}`),
    enabled: !!id,
    refetchInterval: (q) => (q.state.data?.status === "RUNNING" ? 1000 : false),
  });

  const done = data && data.status !== "PREVIEW" && data.status !== "RUNNING";
  const startOver = () => {
    qc.invalidateQueries({ queryKey: ["customer-imports"] });
    setId(null);
  };

  return (
    <>
      <PageHeader
        backHref="/customers"
        title="Import customers"
        description="Add customers from an Excel (.xlsx) or CSV file. You'll see exactly what will happen before anything is saved."
      />
      {!id ? (
        <UploadStep onUploaded={(imp) => (qc.setQueryData(["customer-import", imp.id], imp), setId(imp.id))} />
      ) : isLoading ? (
        <PageSkeleton kind="detail" />
      ) : error || !data ? (
        <div className="space-y-4">
          <ErrorState error={error} />
          <Button variant="secondary" onClick={startOver}>
            Upload a file
          </Button>
        </div>
      ) : data.status === "PREVIEW" ? (
        <PreviewStep imp={data} onDiscarded={startOver} />
      ) : data.status === "RUNNING" ? (
        <RunningStep imp={data} />
      ) : (
        <ResultStep imp={data} onAnother={startOver} />
      )}

      {(!id || done) && <RecentImports currentId={id} />}
    </>
  );
}

/* ---------- 1. Upload ---------- */

function UploadStep({ onUploaded }: { onUploaded: (imp: CustomerImport) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const upload = useMutation({ mutationFn: uploadFile, onSuccess: onUploaded });

  const pick = (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_UPLOAD_BYTES) {
      toast.error("The file is too large (25 MB at most).");
      return;
    }
    upload.mutate(file);
  };
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    pick(e.dataTransfer.files[0]);
  };

  return (
    <div className="space-y-6">
      {upload.isError && <Alert tone="danger">{errorMessage(upload.error)}</Alert>}
      <div
        onDragOver={(e) => (e.preventDefault(), setDragging(true))}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={cn(
          "flex flex-col items-center justify-center rounded-xl border border-dashed border-border px-6 py-14 text-center transition-colors",
          dragging && "border-primary bg-primary/5",
        )}
      >
        <FileSpreadsheet className="mb-3 size-8 text-muted-foreground/70" strokeWidth={1.5} aria-hidden />
        <div className="text-base font-semibold text-foreground">Drop a spreadsheet here</div>
        <p className="mt-1 max-w-md text-sm text-muted-foreground">Excel (.xlsx) or CSV, up to 25 MB. Only the first sheet is read.</p>
        <div className="mt-5">
          <Button icon={<Upload className="size-4" />} loading={upload.isPending} onClick={() => input.current?.click()}>
            {upload.isPending ? "Checking the file…" : "Choose file"}
          </Button>
        </div>
        <input
          ref={input}
          type="file"
          accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
          className="sr-only"
          aria-label="Spreadsheet to import"
          onChange={(e) => (pick(e.target.files?.[0]), (e.target.value = ""))}
        />
      </div>

      <Card title="What the file should look like">
        <p className="text-sm text-muted-foreground">
          The first row holds the headings; each row below is one person. Headings are matched by name, so the columns can be in any order.
        </p>
        <Table>
          <thead>
            <tr>
              <Th>Column</Th>
              <Th>Example heading</Th>
              <Th className="text-right">Required</Th>
            </tr>
          </thead>
          <tbody>
            {(
              [
                ["Customer name", "Customer Name", true],
                ["Phone number", "Customer Phone Number (10-digit mobile)", true],
                ["S/O, D/O, W/O or C/O", "S/O, D/O, W/O or C/O Information", false],
                ["Address", "Customer Address", false],
                ["City", "Customer City", false],
                ["State", "Customer State", false],
              ] as const
            ).map(([label, example, required]) => (
              <tr key={label}>
                <Td className="font-medium">{label}</Td>
                <Td className="text-muted-foreground">{example}</Td>
                <Td className="text-right text-muted-foreground">{required ? "Yes" : "No"}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
        <p className="mt-3 text-sm text-muted-foreground">
          People who share a phone number are added once, as one customer, with the others recorded as their family members. Numbers that
          already belong to a customer are shown to you to decide before importing.
        </p>
      </Card>
    </div>
  );
}

/* ---------- 2. Preview and decisions ---------- */

interface Choice {
  action: ConflictAction;
  relationship: Relationship;
}

const ACTION_OPTIONS = [
  { value: "SAME_PERSON", label: "Same person: fill empty fields" },
  { value: "RELATIVE", label: "Add as family member" },
  { value: "SKIP", label: "Skip" },
];

const CONFLICTS_PER_PAGE = 25;

function PreviewStep({ imp, onDiscarded }: { imp: CustomerImport; onDiscarded: () => void }) {
  const qc = useQueryClient();
  const summary = imp.summary!;
  const conflicts = useMemo(() => imp.conflicts ?? [], [imp.conflicts]);
  const errors = imp.errors ?? [];
  const [choices, setChoices] = useState<Record<number, Choice>>(() =>
    Object.fromEntries(conflicts.map((c) => [c.row, { action: c.suggestion, relationship: "FAMILY" as Relationship }])),
  );
  const [page, setPage] = useState(1);
  const [showAllErrors, setShowAllErrors] = useState(false);
  const [discarding, setDiscarding] = useState(false);

  const choose = (row: number, patch: Partial<Choice>) => setChoices((c) => ({ ...c, [row]: { ...c[row], ...patch } }));
  const chooseAll = (which: (c: ImportConflict) => boolean, action: ConflictAction) =>
    setChoices((current) => {
      const next = { ...current };
      for (const c of conflicts) if (which(c)) next[c.row] = { ...next[c.row], action };
      return next;
    });

  const counts = useMemo(() => {
    const n = { SAME_PERSON: 0, RELATIVE: 0, SKIP: 0 };
    for (const c of conflicts) n[choices[c.row]?.action ?? c.suggestion] += 1;
    return n;
  }, [choices, conflicts]);

  const commit = useMutation({
    mutationFn: () =>
      api.post<CustomerImport>(`/customer-imports/${imp.id}/commit`, {
        // Only what differs from the suggestion; the server applies the suggestions to the rest.
        decisions: conflicts
          .map((c) => ({ c, choice: choices[c.row] }))
          .filter(
            ({ c, choice }) =>
              choice && (choice.action !== c.suggestion || (choice.action === "RELATIVE" && choice.relationship !== "FAMILY")),
          )
          .map(({ c, choice }) => ({
            row: c.row,
            action: choice.action,
            ...(choice.action === "RELATIVE" ? { relationship: choice.relationship } : {}),
          })),
      }),
    onSuccess: (next) => qc.setQueryData(["customer-import", imp.id], next),
  });

  const discard = useMutation({
    mutationFn: () => api.post(`/customer-imports/${imp.id}/discard`),
    onSuccess: () => (setDiscarding(false), toast.success("Import discarded"), onDiscarded()),
    onError: (e) => toast.error(errorMessage(e)),
  });

  const toCreate = summary.newCustomers;
  const familyTotal = summary.familyMembers + counts.RELATIVE;
  const nothingToDo = toCreate === 0 && familyTotal === 0 && counts.SAME_PERSON === 0;
  const pageItems = conflicts.slice((page - 1) * CONFLICTS_PER_PAGE, page * CONFLICTS_PER_PAGE);
  const differentName = (c: ImportConflict) => c.suggestion === "RELATIVE";
  const sameName = (c: ImportConflict) => c.suggestion === "SAME_PERSON";

  return (
    <div className="space-y-12">
      <div className="grid grid-cols-2 gap-x-4 gap-y-8 lg:grid-cols-4">
        <Stat
          label="New customers"
          value={number(summary.newCustomers)}
          accent
          sub={`From ${plural(summary.rows, "row")} in ${imp.fileName}`}
        />
        <Stat
          label="Family members"
          value={number(summary.familyMembers)}
          sub={
            summary.sharedNumbers ? `People sharing ${plural(summary.sharedNumbers, "number")} with another person in the file` : undefined
          }
        />
        <Stat label="Already in the portal" value={number(summary.conflicts)} sub={summary.conflicts ? "Decide below" : undefined} />
        <Stat
          label="Not imported"
          value={number(summary.errors + summary.duplicates)}
          sub={
            [
              summary.errors && plural(summary.errors, "row") + " with problems",
              summary.duplicates && `${plural(summary.duplicates, "repeated row")}`,
            ]
              .filter(Boolean)
              .join(", ") || undefined
          }
        />
      </div>

      <div className="grid gap-x-12 gap-y-12 lg:grid-cols-3">
        <Card title="Columns read">
          <DefinitionList
            items={(Object.keys(FIELD_LABELS) as ImportField[]).map((f) => [
              FIELD_LABELS[f],
              imp.columns[f] ? imp.columns[f] : <span className="text-muted-foreground">Not in the file</span>,
            ])}
          />
        </Card>
        <div className="lg:col-span-2">
          <Card title="First rows, as they will be saved" padded={false}>
            <Table>
              <thead>
                <tr>
                  <Th>Row</Th>
                  <Th>Customer</Th>
                  <Th className={HIDE_BELOW.md}>Relation</Th>
                  <Th className={HIDE_BELOW.sm}>Address</Th>
                </tr>
              </thead>
              <tbody>
                {(imp.sample ?? []).map((r) => (
                  <tr key={r.row}>
                    <Td className="tabular text-muted-foreground">{r.row}</Td>
                    <Td>
                      <div className="font-medium">{r.name}</div>
                      <div className="tabular text-xs text-muted-foreground">{mobile(r.mobile)}</div>
                    </Td>
                    <Td className={cn(HIDE_BELOW.md, "text-muted-foreground")}>{r.relation || "—"}</Td>
                    <Td className={cn(HIDE_BELOW.sm, "text-muted-foreground")}>
                      {[r.address, r.city, r.state].filter(Boolean).join(", ") || "—"}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </Card>
        </div>
      </div>

      {conflicts.length > 0 && (
        <Card
          title={`Numbers already in the portal (${number(conflicts.length)})`}
          padded={false}
          actions={
            <div className="flex flex-wrap gap-2">
              {conflicts.some(sameName) && (
                <SelectInput
                  className="sm:w-64"
                  aria-label="For everyone with the same name"
                  value=""
                  placeholder="Same name: set all…"
                  onValueChange={(v) => v && chooseAll(sameName, v as ConflictAction)}
                  options={[
                    { value: "", label: "Same name: set all…" },
                    { value: "SAME_PERSON", label: "Same person: fill empty fields" },
                    { value: "SKIP", label: "Skip" },
                  ]}
                />
              )}
              {conflicts.some(differentName) && (
                <SelectInput
                  className="sm:w-64"
                  aria-label="For everyone with a different name"
                  value=""
                  placeholder="Different name: set all…"
                  onValueChange={(v) => v && chooseAll(differentName, v as ConflictAction)}
                  options={[
                    { value: "", label: "Different name: set all…" },
                    { value: "RELATIVE", label: "Add as family member" },
                    { value: "SKIP", label: "Skip" },
                  ]}
                />
              )}
            </div>
          }
        >
          <div className="px-5 pb-4 text-sm text-muted-foreground">
            These phone numbers already belong to a customer. A number can belong to only one customer (it is how billing finds them), so
            the person in the file can&apos;t be added as a separate customer. Choose for each: the same person (the portal keeps its
            details and only fills what is empty), a family member recorded under that customer, or skip.
          </div>
          <Table>
            <thead>
              <tr>
                <Th>In the file</Th>
                <Th className={HIDE_BELOW.md}>Existing customer</Th>
                <Th>What to do</Th>
              </tr>
            </thead>
            <tbody>
              {pageItems.map((c) => {
                const choice = choices[c.row];
                return (
                  <tr key={c.row}>
                    <Td>
                      <div className="font-medium">{c.name}</div>
                      <div className="text-xs text-muted-foreground">
                        Row {c.row} · <span className="tabular">{mobile(c.mobile)}</span>
                      </div>
                      {(c.relation || c.city) && (
                        <div className="text-xs text-muted-foreground">{[c.relation, c.city].filter(Boolean).join(" · ")}</div>
                      )}
                      <div className="mt-1 text-xs text-muted-foreground md:hidden">
                        Existing:{" "}
                        <Link href={`/customers/${c.existing.id}`} target="_blank" className="text-foreground hover:underline">
                          {c.existing.name}
                        </Link>
                      </div>
                    </Td>
                    <Td className={HIDE_BELOW.md}>
                      <Link href={`/customers/${c.existing.id}`} target="_blank" className="font-medium hover:text-primary hover:underline">
                        {c.existing.name}
                      </Link>
                      <div className="text-xs text-muted-foreground">
                        {c.existing.matchedBy === "mobile"
                          ? "Their mobile"
                          : `One of their other numbers (mobile ${mobile(c.existing.mobile)})`}
                      </div>
                      {c.existing.city && <div className="text-xs text-muted-foreground">{c.existing.city}</div>}
                    </Td>
                    <Td>
                      <div className="flex min-w-48 flex-col gap-2">
                        <SelectInput
                          aria-label={`What to do with ${c.name}`}
                          value={choice?.action ?? c.suggestion}
                          onValueChange={(v) => choose(c.row, { action: v as ConflictAction })}
                          options={ACTION_OPTIONS}
                        />
                        {choice?.action === "RELATIVE" && (
                          <SelectInput
                            aria-label={`${c.name}'s relationship to ${c.existing.name}`}
                            value={choice.relationship}
                            onValueChange={(v) => choose(c.row, { relationship: v as Relationship })}
                            options={RELATIONSHIPS.map((r) => ({ value: r.value, label: r.label }))}
                          />
                        )}
                        {c.suggestion === "SKIP" && choice?.action === "SKIP" && (
                          <span className="text-xs text-muted-foreground">Already one of their family members</span>
                        )}
                      </div>
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
          {conflicts.length > CONFLICTS_PER_PAGE && (
            <Pagination page={page} limit={CONFLICTS_PER_PAGE} total={conflicts.length} onChange={setPage} noun="number" />
          )}
        </Card>
      )}

      {errors.length > 0 && (
        <Card title={`Rows that can't be imported (${number(errors.length)})`} padded={false}>
          <div className="px-5 pb-4 text-sm text-muted-foreground">
            These rows are left out. Fix them in the file and import it again if needed.
          </div>
          <Table>
            <thead>
              <tr>
                <Th>Row</Th>
                <Th>Name</Th>
                <Th className={HIDE_BELOW.sm}>Phone</Th>
                <Th>Problem</Th>
              </tr>
            </thead>
            <tbody>
              {(showAllErrors ? errors : errors.slice(0, 20)).map((e) => (
                <tr key={e.row}>
                  <Td className="tabular text-muted-foreground">{e.row}</Td>
                  <Td>{e.name || "—"}</Td>
                  <Td className={cn(HIDE_BELOW.sm, "tabular text-muted-foreground")}>{e.mobile || "—"}</Td>
                  <Td className="text-muted-foreground">{e.errors.join("; ")}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
          {errors.length > 20 && !showAllErrors && (
            <div className="px-5 py-3">
              <Button variant="ghost" size="sm" onClick={() => setShowAllErrors(true)}>
                Show all {number(errors.length)}
              </Button>
            </div>
          )}
        </Card>
      )}

      <div className="space-y-3 border-t border-border pt-6">
        {commit.isError && <Alert tone="danger">{errorMessage(commit.error)}</Alert>}
        <p className="text-sm text-muted-foreground">
          {nothingToDo
            ? "Nothing in this file will change the portal."
            : [
                toCreate && `${plural(toCreate, "new customer")} will be added`,
                familyTotal && `${plural(familyTotal, "family member")} recorded`,
                counts.SAME_PERSON && `${plural(counts.SAME_PERSON, "existing customer")} updated (empty fields only)`,
                counts.SKIP && `${plural(counts.SKIP, "row")} skipped`,
              ]
                .filter(Boolean)
                .join(", ") + ". Everything is saved together, or nothing is."}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button loading={commit.isPending} disabled={nothingToDo} icon={<Upload className="size-4" />} onClick={() => commit.mutate()}>
            Import
          </Button>
          <Button variant="secondary" onClick={() => setDiscarding(true)}>
            Discard
          </Button>
        </div>
      </div>

      <ConfirmDialog
        open={discarding}
        onClose={() => setDiscarding(false)}
        title="Discard this import?"
        description="Nothing from this file has been saved. You can upload it again later."
        confirmLabel="Discard"
        loading={discard.isPending}
        onConfirm={() => discard.mutate()}
      />
    </div>
  );
}

/* ---------- 3. Running ---------- */

function RunningStep({ imp }: { imp: CustomerImport }) {
  const pct = imp.total ? Math.min(100, Math.round((imp.progress / imp.total) * 100)) : 0;
  return (
    <Card title={`Importing ${imp.fileName}`}>
      <div
        className="h-2 w-full overflow-hidden rounded-full bg-muted"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        aria-label="Import progress"
      >
        <div className="h-full rounded-full bg-primary transition-[width] duration-500" style={{ width: `${pct}%` }} />
      </div>
      <p className="mt-3 text-sm text-muted-foreground">
        {number(imp.progress)} of {number(imp.total)} saved ({pct}%). You can leave this page; the import carries on.
      </p>
    </Card>
  );
}

/* ---------- 4. Result ---------- */

function ResultStep({ imp, onAnother }: { imp: CustomerImport; onAnother: () => void }) {
  if (imp.status === "FAILED" || imp.status === "DISCARDED") {
    return (
      <div className="space-y-4">
        {imp.status === "FAILED" ? (
          <Alert tone="danger">{imp.error ?? "The import failed. Nothing was saved."}</Alert>
        ) : (
          <Alert tone="info">This import was discarded; nothing from it was saved.</Alert>
        )}
        <Button icon={<Upload className="size-4" />} onClick={onAnother}>
          Upload a file
        </Button>
      </div>
    );
  }
  const r = imp.result!;
  return (
    <div className="space-y-8">
      <Alert tone="success">
        Imported {imp.fileName}
        {imp.completedAt ? ` on ${dateTime(imp.completedAt)}` : ""}.
      </Alert>
      <div className="grid grid-cols-2 gap-x-4 gap-y-8 lg:grid-cols-4">
        <Stat label="New customers" value={number(r.created)} accent />
        <Stat label="Family members" value={number(r.familyMembers)} />
        <Stat label="Existing customers updated" value={number(r.updated)} />
        <Stat
          label="Not imported"
          value={number(r.skipped + r.duplicates + r.errors)}
          sub={
            [
              r.skipped && `${number(r.skipped)} skipped`,
              r.duplicates && `${number(r.duplicates)} repeated`,
              r.errors && `${number(r.errors)} with problems`,
            ]
              .filter(Boolean)
              .join(", ") || undefined
          }
        />
      </div>
      <div className="flex flex-wrap gap-2">
        <a href={`/api/customer-imports/${imp.id}/report`} className={cn(buttonVariants({ variant: "outline" }))}>
          <Download className="size-4" aria-hidden />
          Download report
        </a>
        <Link href="/customers" className={cn(buttonVariants({ variant: "outline" }))}>
          <Users className="size-4" aria-hidden />
          Go to customers
        </Link>
        <Button variant="ghost" icon={<Upload className="size-4" />} onClick={onAnother}>
          Import another file
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">The report lists every row of the file and what happened to it.</p>
    </div>
  );
}

/* ---------- Recent imports ---------- */

function RecentImports({ currentId }: { currentId: string | null }) {
  const { data, isLoading } = useQuery({
    queryKey: ["customer-imports"],
    queryFn: () => api.get<ImportListItem[]>("/customer-imports"),
  });
  const items = (data ?? []).filter((i) => i.id !== currentId && i.status !== "DISCARDED");
  if (isLoading || !items.length) return null;

  return (
    <div className="mt-12">
      <Card title="Recent imports" padded={false}>
        {items.length === 0 ? (
          <Empty title="No imports yet" />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>File</Th>
                <Th className={HIDE_BELOW.sm}>When</Th>
                <Th className={HIDE_BELOW.md}>Result</Th>
                <Th>Status</Th>
              </tr>
            </thead>
            <tbody>
              {items.map((i) => (
                <tr key={i.id}>
                  <Td>
                    <Link href={`/customers/import?id=${i.id}`} className="font-medium hover:text-primary hover:underline">
                      {i.fileName}
                    </Link>
                    {i.status === "COMPLETED" && (
                      <div>
                        <a
                          href={`/api/customer-imports/${i.id}/report`}
                          className="text-xs text-muted-foreground hover:text-foreground hover:underline"
                        >
                          Report
                        </a>
                      </div>
                    )}
                  </Td>
                  <Td className={cn(HIDE_BELOW.sm, "whitespace-nowrap text-muted-foreground")}>{dateTime(i.completedAt ?? i.createdAt)}</Td>
                  <Td className={cn(HIDE_BELOW.md, "text-muted-foreground")}>
                    {i.result
                      ? `${number(i.result.created)} new, ${number(i.result.familyMembers)} family, ${number(i.result.updated)} updated`
                      : (i.error ?? "—")}
                  </Td>
                  <Td>
                    <StatusBadge status={i.status} />
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </div>
  );
}
