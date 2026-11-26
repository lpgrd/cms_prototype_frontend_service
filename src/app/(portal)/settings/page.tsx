"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { MoreHorizontal, UserPlus, UserX } from "lucide-react";
import { Button as ShadcnButton } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import Link from "next/link";
import { ReactNode, useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import {
  Alert,
  Badge,
  Button,
  Checkbox,
  ConfirmDialog,
  ErrorState,
  Field,
  FormSelect,
  HIDE_BELOW,
  Input,
  MaskedInput,
  Modal,
  PageHeader,
  PasswordInput,
  RequiredNote,
  SelectInput,
  Spinner,
  Table,
  TableSkeleton,
  Td,
  Textarea,
  Th,
} from "@/components/ui";
import { api, ApiError, errorMessage } from "@/lib/api";
import { cn } from "@/lib/utils";
import { date } from "@/lib/format";
import type { Role, Settings, User } from "@/lib/types";
import { useCan, useMe } from "@/providers/auth";

export default function SettingsPage() {
  const can = useCan();
  return (
    <>
      <PageHeader title="Settings" description="How the store appears, how partner points work, and who can sign in." />
      {can("settings.manage") && <StoreSettings />}
      {can("users.manage") && <PeopleSection />}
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

/**
 * Roles the current user may hand out, mirroring the API: superadmins any; everyone else only roles whose
 * permissions they hold themselves (never Superadmin).
 */
function useAssignableRoles() {
  const { data: me } = useMe();
  const { data } = useQuery({ queryKey: ["roles"], queryFn: () => api.get<Role[]>("/roles") });
  if (me?.isSuperadmin) return data ?? [];
  const mine = new Set(me?.permissions ?? []);
  return (data ?? []).filter((r) => !r.isSuperadmin && r.permissions.every((p) => mine.has(p)));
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

function PeopleSection() {
  const qc = useQueryClient();
  const { data: me } = useMe();
  const [open, setOpen] = useState(false);
  const [resetFor, setResetFor] = useState<User | null>(null);
  const [roleFor, setRoleFor] = useState<User | null>(null);
  const { data, isLoading, error } = useQuery({ queryKey: ["users"], queryFn: () => api.get<User[]>("/users") });
  const [disableFor, setDisableFor] = useState<User | null>(null);
  const toggle = useMutation({
    mutationFn: (u: User) => api.patch(`/users/${u.id}`, { isActive: !u.isActive }),
    onSuccess: (_, u) => {
      qc.invalidateQueries({ queryKey: ["users"] });
      setDisableFor(null);
      toast.success(u.isActive ? `${u.name} can no longer sign in` : `${u.name} can sign in again`);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  return (
    <SettingsSection
      title="People with access"
      description={
        <>
          Staff logins. What each role can do is set under{" "}
          <Link href="/roles" className="text-foreground underline-offset-4 hover:underline">
            Roles &amp; access
          </Link>
          .
        </>
      }
      actions={
        <Button variant="secondary" icon={<UserPlus className="size-4" />} onClick={() => setOpen(true)}>
          Add staff
        </Button>
      }
    >
      {isLoading ? (
        <TableSkeleton rows={3} columns={4} />
      ) : error ? (
        <ErrorState error={error} />
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>Name</Th>
              <Th className={HIDE_BELOW.sm}>Role</Th>
              <Th className={HIDE_BELOW.md}>2FA</Th>
              <Th className={HIDE_BELOW.lg}>Last sign-in</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {data?.map((u) => (
              <tr key={u.id}>
                <Td>
                  <div className="font-medium">{u.name}</div>
                  <div className="max-w-56 truncate text-xs text-muted-foreground">{u.email}</div>
                  <div className="mt-1 flex flex-wrap gap-1 sm:hidden">
                    {u.accountType === "PARTNER" ? <span>Partner</span> : <span>{u.role?.name}</span>}
                    {!u.isActive && <Badge tone="danger">Disabled</Badge>}
                  </div>
                </Td>
                <Td className={HIDE_BELOW.sm}>{u.accountType === "PARTNER" ? <span>Partner</span> : <span>{u.role?.name}</span>}</Td>
                <Td className={cn(HIDE_BELOW.md, !u.totpEnabled && "text-muted-foreground")}>{u.totpEnabled ? "On" : "Off"}</Td>
                <Td className={cn(HIDE_BELOW.lg, "text-muted-foreground")}>{date(u.lastLoginAt)}</Td>
                <Td className="text-right">
                  {u.id !== me?.id && (!u.role?.isSuperadmin || me?.isSuperadmin) && (
                    <DropdownMenu>
                      <DropdownMenuTrigger render={<ShadcnButton variant="ghost" size="icon-sm" aria-label={`Actions for ${u.name}`} />}>
                        <MoreHorizontal />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        {u.accountType === "INTERNAL" && <DropdownMenuItem onClick={() => setRoleFor(u)}>Change role…</DropdownMenuItem>}
                        <DropdownMenuItem onClick={() => setResetFor(u)}>Reset access…</DropdownMenuItem>
                        {u.isActive ? (
                          <DropdownMenuItem variant="destructive" onClick={() => setDisableFor(u)}>
                            Disable login…
                          </DropdownMenuItem>
                        ) : (
                          <DropdownMenuItem onClick={() => toggle.mutate(u)}>Enable login</DropdownMenuItem>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  )}
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      <AddUserDialog open={open} onClose={() => setOpen(false)} />
      {resetFor && <ResetAccessDialog user={resetFor} onClose={() => setResetFor(null)} />}
      {roleFor && <ChangeRoleDialog user={roleFor} onClose={() => setRoleFor(null)} />}
      <ConfirmDialog
        open={!!disableFor}
        onClose={() => setDisableFor(null)}
        title={`Disable ${disableFor?.name ?? "this user"}'s login?`}
        description="They're signed out straight away and can't sign in until you enable the login again. Their history is kept."
        confirmLabel="Disable login"
        icon={<UserX className="size-4" />}
        loading={toggle.isPending}
        onConfirm={() => disableFor && toggle.mutate(disableFor)}
      />
    </SettingsSection>
  );
}

function AddUserDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const roles = useAssignableRoles();
  const { register, handleSubmit, reset, control, setValue } = useForm({
    defaultValues: { name: "", email: "", password: "", roleId: "" },
  });
  const create = useMutation({
    mutationFn: (v: { name: string; email: string; password: string; roleId: string }) => api.post("/users", v),
    onSuccess: () => (
      qc.invalidateQueries({ queryKey: ["users"] }),
      qc.invalidateQueries({ queryKey: ["roles"] }),
      reset(),
      onClose(),
      toast.success("User added")
    ),
  });
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add a user"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={create.isPending} onClick={handleSubmit((v) => create.mutate(v))}>
            Add user
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {create.isError && <Alert tone="danger">{errorMessage(create.error)}</Alert>}
        <Field label="Name" required>
          <Input {...register("name", { required: true })} />
        </Field>
        <Field label="Email" required>
          <Input type="email" {...register("email", { required: true })} />
        </Field>
        <Field label="Temporary password" required hint="At least 8 characters. Share it with them directly.">
          <PasswordInput
            autoComplete="new-password"
            {...register("password", { required: true })}
            onGenerate={(p) => setValue("password", p)}
          />
        </Field>
        <Field label="Role" required hint="What they can do is set per role under Roles & access.">
          <FormSelect
            control={control}
            name="roleId"
            placeholder="Choose a role"
            options={roles.map((r) => ({ value: r.id, label: r.name }))}
          />
        </Field>
        <RequiredNote />
      </div>
    </Modal>
  );
}

function ChangeRoleDialog({ user, onClose }: { user: User; onClose: () => void }) {
  const qc = useQueryClient();
  const roles = useAssignableRoles();
  const [roleId, setRoleId] = useState(user.roleId ?? "");
  const save = useMutation({
    mutationFn: () => api.patch(`/users/${user.id}`, { roleId }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["users"] });
      qc.invalidateQueries({ queryKey: ["roles"] });
      onClose();
      toast.success(`${user.name}'s role is updated. It applies immediately.`);
    },
  });
  return (
    <Modal
      open
      onClose={onClose}
      title={`Change role for ${user.name}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={save.isPending} disabled={!roleId || roleId === user.roleId} onClick={() => save.mutate()}>
            Save
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {save.isError && <Alert tone="danger">{errorMessage(save.error)}</Alert>}
        <Field label="Role" required>
          <SelectInput value={roleId} onValueChange={setRoleId} options={roles.map((r) => ({ value: r.id, label: r.name }))} />
        </Field>
      </div>
    </Modal>
  );
}

/** Owner resets a user's password and/or clears their 2FA (lost phone). Both sign the user out everywhere. */
function ResetAccessDialog({ user, onClose }: { user: User; onClose: () => void }) {
  const qc = useQueryClient();
  const [password, setPassword] = useState("");
  const [clear2fa, setClear2fa] = useState(false);
  const save = useMutation({
    mutationFn: () => api.patch(`/users/${user.id}`, { ...(password ? { password } : {}), ...(clear2fa ? { resetTwoFactor: true } : {}) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["users"] });
      onClose();
      toast.success(`Access reset for ${user.name}`);
    },
  });
  const valid = (password.length >= 8 || (!password && clear2fa)) && (password || clear2fa);

  return (
    <Modal
      open
      onClose={onClose}
      title={`Reset access for ${user.name}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={save.isPending} disabled={!valid} onClick={() => save.mutate()}>
            Reset
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {save.isError && <Alert tone="danger">{errorMessage(save.error)}</Alert>}
        <Field label="New temporary password" hint="Leave empty to keep the current password. At least 8 characters.">
          <PasswordInput
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            onGenerate={setPassword}
          />
        </Field>
        {user.totpEnabled && (
          <Checkbox label="Turn off their two-step verification (lost phone)" checked={clear2fa} onCheckedChange={setClear2fa} />
        )}
        <p className="text-xs text-muted-foreground">They will be signed out of every device. Share the new password with them directly.</p>
      </div>
    </Modal>
  );
}
