"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ReactNode } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { Button, ErrorState, Field, Input, MaskedInput, PageHeader, Spinner, Textarea } from "@/components/ui";
import { api, ApiError, errorMessage } from "@/lib/api";
import type { Settings } from "@/lib/types";
import { useCan } from "@/providers/auth";

export default function SettingsPage() {
  const can = useCan();
  return (
    <>
      <PageHeader
        title="Settings"
        description="How the store appears and how partner points work. People, roles and store phones are under Team."
      />
      {can("settings.manage") && <StoreSettings />}
    </>
  );
}

/** One group of settings: what it is for on the left, its fields on the right. */
function SettingsSection({
  title,
  description,
  actions,
  children,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="grid gap-5 border-t border-border py-9 lg:grid-cols-[16rem_minmax(0,1fr)] lg:gap-14">
      <div>
        <h2 className="text-base font-semibold tracking-tight">{title}</h2>
        {description && <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{description}</p>}
        {actions && <div className="mt-4">{actions}</div>}
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}

type StoreForm = Pick<
  Settings,
  "storeName" | "storeAddress" | "storePhone" | "pointValue" | "minPayoutPoints" | "pointsHoldDays" | "videoCallsPerSlot"
>;

const toForm = (s: Settings): StoreForm => ({
  storeName: s.storeName,
  storeAddress: s.storeAddress ?? "",
  storePhone: s.storePhone ?? "",
  pointValue: s.pointValue,
  minPayoutPoints: s.minPayoutPoints,
  pointsHoldDays: s.pointsHoldDays,
  videoCallsPerSlot: s.videoCallsPerSlot,
});

/** Store details, partner points and the website's booking form. Tax and billing rules live in the store's billing system. */
function StoreSettings() {
  const qc = useQueryClient();
  const { data, isLoading, error } = useQuery({ queryKey: ["settings"], queryFn: () => api.get<Settings>("/settings") });
  const {
    register,
    handleSubmit,
    reset,
    formState: { isDirty },
  } = useForm<StoreForm>({ values: data ? toForm(data) : undefined });
  const save = useMutation({
    mutationFn: (f: StoreForm) =>
      api.patch<Settings>("/settings", {
        storeName: f.storeName.trim(),
        storeAddress: f.storeAddress?.trim() || null,
        storePhone: f.storePhone?.trim() || null,
        pointValue: Number(f.pointValue),
        minPayoutPoints: Number(f.minPayoutPoints),
        pointsHoldDays: Number(f.pointsHoldDays),
        videoCallsPerSlot: Number(f.videoCallsPerSlot),
      }),
    onSuccess: (s) => {
      qc.setQueryData(["settings"], s);
      reset(toForm(s));
      toast.success("Settings saved");
    },
  });
  const err = save.error instanceof ApiError ? save.error : null;

  if (isLoading) return <Spinner rows={6} label="Loading settings…" />;
  if (error) return <ErrorState error={error} />;

  return (
    <form onSubmit={handleSubmit((f) => save.mutate(f))}>
      <SettingsSection title="Store" description="Shown to customers on a partner's offer page, when they scan the partner's QR code.">
        <div className="grid max-w-2xl gap-5 sm:grid-cols-2">
          <Field label="Store name" required error={err?.field("storeName")}>
            <Input {...register("storeName", { required: true })} />
          </Field>
          <Field label="Phone" error={err?.field("storePhone")}>
            <MaskedInput mask="phone" {...register("storePhone")} />
          </Field>
          <Field label="Address" className="sm:col-span-2" error={err?.field("storeAddress")}>
            <Textarea rows={2} {...register("storeAddress")} />
          </Field>
        </div>
      </SettingsSection>

      <SettingsSection
        title="Partner points"
        description="What a point is worth and when it can be paid out. Changes apply to new sales and payout requests."
      >
        <div className="grid max-w-2xl gap-5 sm:grid-cols-3">
          <Field label="Value of a point (₹)" error={err?.field("pointValue")}>
            <Input type="number" step="0.0001" min="0" {...register("pointValue")} />
          </Field>
          <Field label="Hold period (days)" hint="Return window before points can be paid." error={err?.field("pointsHoldDays")}>
            <Input type="number" step="1" min="0" max="365" {...register("pointsHoldDays")} />
          </Field>
          <Field label="Minimum payout (points)" error={err?.field("minPayoutPoints")}>
            <Input type="number" step="0.01" min="0" {...register("minPayoutPoints")} />
          </Field>
        </div>
      </SettingsSection>

      <SettingsSection title="Website" description="The video call booking form on the website.">
        <Field
          label="Video calls per time slot"
          className="max-w-xs"
          hint="How many customers can book the same time, e.g. one per person taking calls."
          error={err?.field("videoCallsPerSlot")}
        >
          <Input type="number" step="1" min="1" max="20" {...register("videoCallsPerSlot")} />
        </Field>
      </SettingsSection>

      {/* Only when something has changed: what is unsaved, and the two ways out. */}
      {(isDirty || save.isError) && (
        <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-10 mt-2 flex flex-wrap items-center gap-3 rounded-xl border border-border bg-background/95 px-4 py-3 shadow-sm backdrop-blur md:bottom-6">
          <span className="text-sm">
            {save.isError ? <span className="text-destructive">{errorMessage(save.error)}</span> : "You have unsaved changes."}
          </span>
          <div className="ml-auto flex gap-2">
            <Button type="button" variant="ghost" onClick={() => data && reset(toForm(data))}>
              Discard
            </Button>
            <Button type="submit" loading={save.isPending}>
              Save changes
            </Button>
          </div>
        </div>
      )}
    </form>
  );
}
