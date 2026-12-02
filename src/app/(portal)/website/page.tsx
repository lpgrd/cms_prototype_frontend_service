"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Send } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Alert, Button, Card, Empty, ErrorState, Field, Input, PageHeader, Spinner, Table, Td, Th } from "@/components/ui";
import { api, ApiError, errorMessage } from "@/lib/api";
import { inr, storeDateTime } from "@/lib/format";
import type { MetalRates } from "@/lib/types";

type Rates = Pick<MetalRates, "gold22" | "gold24" | "silver">;
type Key = keyof Rates;

const METALS: { key: Key; label: string; hint: string }[] = [
  { key: "gold22", label: "22K gold (916)", hint: "Jewellery gold" },
  { key: "gold24", label: "24K gold (999)", hint: "Coins and bars" },
  { key: "silver", label: "Silver", hint: "Per gram" },
];

/** A change this large is usually a typo (an extra or missing digit), so the page asks before publishing it. */
const BIG_CHANGE = 0.1;

const SITE_URL = process.env.NEXT_PUBLIC_WEBSITE_URL ?? "https://gayatrijewellers.com";

/**
 * Admin for the public website. For now: today's metal rates, shown in the website's header and its chat. Each update
 * is published at once (the website picks it up within a minute), kept in the history below and in the audit log.
 */
export default function WebsitePage() {
  const qc = useQueryClient();
  const { data, isLoading, error } = useQuery({
    queryKey: ["website", "metal-rates"],
    queryFn: () => api.get<{ current: MetalRates | null; history: MetalRates[] }>("/website/metal-rates"),
  });

  return (
    <>
      <PageHeader
        title="Website"
        description="What the public website shows. Changes appear on the site within a minute."
        actions={
          <a
            href={SITE_URL}
            target="_blank"
            rel="noopener"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
          >
            Open the website
            <ExternalLink className="size-3.5" aria-hidden />
          </a>
        }
      />
      {isLoading ? (
        <Spinner />
      ) : error ? (
        <ErrorState error={error} />
      ) : (
        <div className="space-y-10">
          {/* Keyed on the current rate, so the form starts from it again after each publish. */}
          <RatesForm
            key={data?.current?.id ?? "none"}
            current={data?.current ?? null}
            onSaved={() => qc.invalidateQueries({ queryKey: ["website"] })}
          />
          <Card title="Rate history" padded={false}>
            {data?.history.length ? (
              <Table>
                <thead>
                  <tr>
                    <Th>Published</Th>
                    <Th className="text-right">22K</Th>
                    <Th className="text-right">24K</Th>
                    <Th className="text-right">Silver</Th>
                    <Th>By</Th>
                  </tr>
                </thead>
                <tbody>
                  {data.history.map((r, i) => (
                    <tr key={r.id}>
                      <Td>
                        {storeDateTime(r.createdAt)}
                        {i === 0 && <span className="ml-2 text-xs font-medium text-primary">On the website</span>}
                      </Td>
                      <Td className="tabular text-right">{inr(r.gold22)}</Td>
                      <Td className="tabular text-right">{inr(r.gold24)}</Td>
                      <Td className="tabular text-right">{inr(r.silver)}</Td>
                      <Td>{r.updatedBy?.name ?? "—"}</Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            ) : (
              <Empty
                title="No rates published yet"
                description="Publish today's rates above; the website shows them in its header and chat."
              />
            )}
          </Card>
        </div>
      )}
    </>
  );
}

function RatesForm({ current, onSaved }: { current: MetalRates | null; onSaved: () => void }) {
  const [values, setValues] = useState<Record<Key, string>>({
    gold22: current ? String(current.gold22) : "",
    gold24: current ? String(current.gold24) : "",
    silver: current ? String(current.silver) : "",
  });
  const [confirmBig, setConfirmBig] = useState(false);

  const parsed = Object.fromEntries(METALS.map(({ key }) => [key, Number(values[key])])) as Rates;
  const fieldError = (key: Key): string | undefined => {
    const raw = values[key].trim();
    if (!raw) return undefined;
    const n = Number(raw);
    if (!Number.isFinite(n) || n <= 0) return "Enter the rate in rupees per gram";
    if (!/^\d+(\.\d{1,2})?$/.test(raw)) return "Use at most 2 decimal places";
    return undefined;
  };
  const complete = METALS.every(({ key }) => values[key].trim() && !fieldError(key));
  const swapped = complete && parsed.gold22 >= parsed.gold24;
  const unchanged = !!current && METALS.every(({ key }) => parsed[key] === current[key]);
  const bigChanges = current
    ? METALS.filter(({ key }) => Math.abs(parsed[key] - current[key]) / current[key] > BIG_CHANGE).map((m) => m.label)
    : [];

  const publish = useMutation({
    mutationFn: () => api.post<MetalRates>("/website/metal-rates", parsed),
    onSuccess: () => {
      setConfirmBig(false);
      toast.success("Rates published on the website");
      onSaved();
    },
  });

  const submit = () => {
    if (bigChanges.length && !confirmBig) {
      setConfirmBig(true);
      return;
    }
    publish.mutate();
  };

  return (
    <Card
      boxed
      title="Today's metal rates"
      actions={
        current && (
          <span className="text-sm text-muted-foreground">
            Last published {storeDateTime(current.createdAt)}
            {current.updatedBy ? ` by ${current.updatedBy.name}` : ""}
          </span>
        )
      }
    >
      <form
        className="space-y-5"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <p className="text-sm text-muted-foreground">
          Rupees per gram, as shown in the website&apos;s &quot;Today&apos;s rate&quot; bar and in its chat.
        </p>
        <div className="grid gap-4 sm:grid-cols-3">
          {METALS.map(({ key, label, hint }) => (
            <Field key={key} label={label} required error={fieldError(key)} hint={current ? `Now ${inr(current[key])} · ${hint}` : hint}>
              <div className="relative">
                <span className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-sm text-muted-foreground">₹</span>
                <Input
                  inputMode="decimal"
                  value={values[key]}
                  onChange={(e) => {
                    setValues((v) => ({ ...v, [key]: e.target.value.replace(/[^\d.]/g, "") }));
                    setConfirmBig(false);
                  }}
                  className="tabular pl-6"
                  aria-label={`${label}, rupees per gram`}
                />
              </div>
            </Field>
          ))}
        </div>

        {swapped && <Alert tone="danger">22K gold must cost less than 24K gold. Check the two gold rates were not swapped.</Alert>}
        {confirmBig && (
          <Alert tone="warning">
            {bigChanges.join(" and ")} changed by more than {BIG_CHANGE * 100}% from the rate on the website. Check for a missing or extra
            digit, then publish again to confirm.
          </Alert>
        )}
        {publish.isError && (
          <Alert tone="danger">{publish.error instanceof ApiError ? publish.error.message : errorMessage(publish.error)}</Alert>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" icon={<Send aria-hidden />} loading={publish.isPending} disabled={!complete || swapped || unchanged}>
            {confirmBig ? "Publish anyway" : "Publish rates"}
          </Button>
          {unchanged && <span className="text-sm text-muted-foreground">These are the rates on the website now.</span>}
        </div>
      </form>
    </Card>
  );
}
