"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ScanLine, UserCheck, X } from "lucide-react";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { CustomerMobileInput } from "@/components/customer-mobile-input";
import { QrScannerModal } from "@/components/qr-scanner";
import { Alert, Button, Field, InlineLoading, Input, PageHeader, Textarea } from "@/components/ui";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { useDebounced } from "@/hooks/use-debounced";
import { api, errorMessage } from "@/lib/api";
import { codeFromScan } from "@/lib/partner-code";
import { date, inr, partnerTypeLabel, points } from "@/lib/format";
import type { Customer, PartnerSale, SalePreview } from "@/lib/types";

interface SaleForm {
  // Empty number inputs are undefined (initially) or NaN (after clearing, via valueAsNumber).
  billAmount?: number;
  makingCharges?: number;
  code: string;
  billReference: string;
  mobile: string;
  name: string;
  notes: string;
}

// NaN, not undefined, so reset() actually empties the number fields.
const EMPTY: SaleForm = { billAmount: NaN, makingCharges: NaN, code: "", billReference: "", mobile: "", name: "", notes: "" };

const digits = (v: string) => v.replace(/\D/g, "").slice(-10);
const isMobile = (v: string) => /^[6-9]\d{9}$/.test(v);
const amount = (v: number | undefined) => (Number.isFinite(v) && (v as number) > 0 ? (v as number) : undefined);

export default function PartnerSalePage() {
  const qc = useQueryClient();
  const [scanOpen, setScanOpen] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const { register, control, handleSubmit, setValue, reset, setFocus } = useForm<SaleForm>({ defaultValues: EMPTY });
  const watched = useWatch({ control });

  const billAmount = amount(watched.billAmount);
  const makingCharges = Number.isFinite(watched.makingCharges) ? watched.makingCharges : undefined;
  const code = (watched.code ?? "").trim();
  const mobile = digits(watched.mobile ?? "");
  const mobileValid = isMobile(mobile);

  const currentInput = { code, billAmount, makingCharges, mobile: mobileValid ? mobile : undefined };
  const previewInput = useDebounced(currentInput);
  const preview = useQuery({
    queryKey: ["sale-preview", previewInput],
    queryFn: () => api.post<SalePreview>("/partner-sales/preview", { ...previewInput, billAmount: previewInput.billAmount ?? 1 }),
    enabled: !!previewInput.code,
    placeholderData: (prev) => prev,
  });
  // Typing has not settled yet, or the preview for it is on its way: what is shown may be out of date.
  const updating = !!code && (preview.isFetching || JSON.stringify(currentInput) !== JSON.stringify(previewInput));
  // The preview always needs an amount, so without one it only identifies the partner.
  const data = code ? preview.data : undefined;
  // A previous code's partner stays on screen while the next one loads; it is never shown for a different code.
  const staleCode = !!data?.offer && data.offer.code !== code.toUpperCase();
  const offer = staleCode ? null : (data?.offer ?? null);
  const amounts = billAmount && !staleCode ? (data?.amounts ?? null) : null;
  const codeError = staleCode ? null : billAmount || !data?.offer ? (data?.codeError ?? null) : null;

  const lookup = useQuery({
    queryKey: ["customer-lookup", mobile],
    queryFn: () => api.get<{ customer: Customer | null }>("/customers/lookup", { mobile }),
    enabled: mobileValid,
  });
  const existing = lookup.data?.customer ?? null;

  const record = useMutation({
    mutationFn: (values: SaleForm) =>
      api.post<PartnerSale>("/partner-sales", {
        code: values.code.trim(),
        billAmount,
        makingCharges: data?.makingChargesRequired ? makingCharges : undefined,
        mobile: mobileValid ? mobile : undefined,
        name: mobileValid && !existing ? values.name.trim() || undefined : undefined,
        billReference: values.billReference.trim() || undefined,
        notes: values.notes.trim() || undefined,
      }),
    onSuccess: (sale) => {
      toast.success(`Sale #${sale.number} recorded: ${sale.influencer?.name} earns ${points(sale.pointsAwarded)}`);
      qc.invalidateQueries({ queryKey: ["partner-sales"] });
      reset(EMPTY);
      setNotesOpen(false);
      setFocus("billAmount");
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const onSubmit = handleSubmit((values) => {
    if (!billAmount) return toast.error("Enter the bill amount");
    if (!code) return toast.error("Scan the partner's QR or type their code");
    if (codeError) return toast.error(codeError.message);
    if (data?.makingChargesRequired && makingCharges === undefined) return toast.error("Enter the making charges in this bill");
    if (values.mobile.trim() && !mobileValid) return toast.error("Enter a valid 10-digit mobile number, or leave it empty");
    if (mobileValid && lookup.isSuccess && !existing && !values.name.trim()) return toast.error("Enter the new customer's name");
    record.mutate(values);
  });

  const payable = amounts ? amounts.finalAmount : (billAmount ?? null);
  const canRecord = !!amounts && !codeError && !updating;

  return (
    <>
      <PageHeader title="Partner sale" description="Enter the bill amount, then scan the partner's QR." />
      <form id="partner-sale" onSubmit={onSubmit} className="grid gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="max-w-xl space-y-5">
          <Field label="Bill amount" required hint="The bill total before the partner discount.">
            <div className="relative">
              <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-lg text-muted-foreground">₹</span>
              <Input
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                autoFocus
                className="tabular h-12 pl-8 text-xl font-semibold"
                {...register("billAmount", { valueAsNumber: true })}
              />
            </div>
          </Field>

          <Field label="Partner code" required>
            <div className="flex gap-2">
              <Input
                placeholder="Scan the QR or type the code"
                className="h-11 font-mono uppercase placeholder:font-sans placeholder:normal-case"
                // USB scanners type the whole QR link into the field; keep just the code.
                {...register("code", { onChange: (e) => setValue("code", codeFromScan(e.target.value)) })}
              />
              {code ? (
                <Button type="button" variant="secondary" className="h-11" aria-label="Clear code" onClick={() => setValue("code", "")}>
                  <X className="size-4" />
                </Button>
              ) : (
                <Button type="button" className="h-11" icon={<ScanLine className="size-4" />} onClick={() => setScanOpen(true)}>
                  Scan
                </Button>
              )}
            </div>
          </Field>

          {data?.makingChargesRequired && (
            <Field label="Making charges" required hint="This offer is worked out on making charges: enter them from the bill.">
              <Input
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                className="tabular"
                {...register("makingCharges", { valueAsNumber: true })}
              />
            </Field>
          )}

          <Field label="Bill number" hint="From your billing system, so the two can be matched.">
            <Input placeholder="GJ/26-27/0412" {...register("billReference")} />
          </Field>

          <div className="grid gap-4 border-t border-border pt-5 sm:grid-cols-2">
            <Field label="Customer's mobile" hint="Optional. Adds the sale to their history.">
              <CustomerMobileInput field={register("mobile")} value={mobile} onPick={(m) => setValue("mobile", m, { shouldDirty: true })} />
            </Field>
            {mobileValid && lookup.isFetching && !lookup.data && (
              <div className="flex items-end pb-2.5">
                <InlineLoading>Looking up…</InlineLoading>
              </div>
            )}
            {mobileValid && lookup.isSuccess && existing && (
              <div className="flex items-end pb-2 text-sm">
                <span className="inline-flex items-center gap-2">
                  <UserCheck className="size-4 shrink-0 text-primary" aria-hidden />
                  <span className="truncate font-medium">{existing.name}</span>
                </span>
              </div>
            )}
            {mobileValid && lookup.isSuccess && !existing && (
              <Field label="Name" required hint="New customer.">
                <Input {...register("name")} />
              </Field>
            )}
          </div>

          {notesOpen ? (
            <Field label="Note">
              <Textarea rows={2} autoFocus {...register("notes")} />
            </Field>
          ) : (
            <button
              type="button"
              className="text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
              onClick={() => setNotesOpen(true)}
            >
              Add a note
            </button>
          )}
        </div>

        <aside aria-label="Sale slip" className="lg:sticky lg:top-20 lg:self-start">
          <div className="rounded-xl border border-border bg-card p-5 text-card-foreground">
            <PartnerOnSlip
              code={code}
              offer={offer}
              loading={!offer && (updating || !data)}
              error={
                !offer && code && !updating && data
                  ? (data.codeError?.message ?? (preview.isError ? errorMessage(preview.error) : "This code could not be checked"))
                  : null
              }
            />
            {codeError && offer && (
              <div className="mt-3">
                <Alert tone="danger">{codeError.message}</Alert>
              </div>
            )}

            <dl
              className={cn("tabular mt-5 space-y-1.5 border-t border-border pt-4 text-sm transition-opacity", updating && "opacity-50")}
              aria-busy={updating}
            >
              <Row label="Bill" value={inr(billAmount ?? null)} />
              <Row
                label="Partner discount"
                value={amounts ? `−${inr(amounts.discountAmount)}` : "—"}
                highlight={!!amounts?.discountAmount}
              />
            </dl>
            <div className="mt-4 border-t border-border pt-4">
              <div className="text-sm text-muted-foreground">Customer pays</div>
              <div className="mt-1 font-display text-[2.75rem] leading-none font-semibold tracking-tight" aria-live="polite">
                {inr(payable)}
              </div>
              {amounts && offer && (
                <p className="mt-2 text-xs text-muted-foreground">
                  {offer.partner.name} earns {points(amounts.pointsAwarded)}
                  {data?.pointValue ? ` (${inr(amounts.pointsAwarded * data.pointValue)})` : ""}
                </p>
              )}
            </div>
            <Button type="submit" className="mt-5 h-11 w-full max-lg:hidden" loading={record.isPending} disabled={!canRecord}>
              Record sale
            </Button>
          </div>
        </aside>
      </form>

      {/* Phones: what the customer pays and the button stay in reach above the tab bar. */}
      <div className="no-print fixed inset-x-0 bottom-[calc(3.75rem+env(safe-area-inset-bottom))] z-20 flex items-center gap-3 border-t border-border bg-background/95 px-4 py-3 backdrop-blur lg:hidden">
        <div className="min-w-0 flex-1">
          <div className="text-xs text-muted-foreground">Customer pays</div>
          <div className="truncate font-display text-2xl leading-tight font-semibold">{inr(payable)}</div>
        </div>
        <Button type="submit" form="partner-sale" className="h-11 px-6" loading={record.isPending} disabled={!canRecord}>
          Record sale
        </Button>
      </div>

      <QrScannerModal
        open={scanOpen}
        onClose={() => setScanOpen(false)}
        onScan={(text) => {
          setValue("code", codeFromScan(text), { shouldDirty: true });
          setScanOpen(false);
          toast.success("Code scanned");
        }}
      />
    </>
  );
}

/** The top of the sale slip: whose code it is and what the offer gives, or what's missing. */
function PartnerOnSlip({
  code,
  offer,
  loading,
  error,
}: {
  code: string;
  offer: NonNullable<SalePreview["offer"]> | null;
  loading: boolean;
  error: string | null;
}) {
  if (!code) return <p className="text-sm text-muted-foreground">Scan the partner&apos;s QR to apply their offer.</p>;
  if (error) return <Alert tone="danger">{error}</Alert>;
  if (loading || !offer) {
    return (
      <div role="status" className="space-y-2">
        <span className="sr-only">Checking the code…</span>
        <Skeleton className="h-5 w-44 motion-reduce:animate-none" />
        <Skeleton className="h-4 w-56 motion-reduce:animate-none" />
      </div>
    );
  }
  return (
    <div className="min-w-0">
      <div className="flex items-baseline justify-between gap-3">
        <span className="truncate text-base font-semibold">{offer.partner.name}</span>
        <span className="shrink-0 text-xs text-muted-foreground">{partnerTypeLabel(offer.partner.type)}</span>
      </div>
      <p className="mt-1 text-sm font-medium text-primary">{offer.description}</p>
      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
        {offer.campaign.name}
        {offer.campaign.endsAt && <>, until {date(offer.campaign.endsAt)}</>}
      </p>
    </div>
  );
}

function Row({ label, value, highlight }: { label: string; value: string; highlight?: boolean }) {
  return (
    <div className={highlight ? "flex justify-between font-medium text-primary" : "flex justify-between"}>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}
