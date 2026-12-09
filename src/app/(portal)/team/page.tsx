"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { MoreHorizontal, UserPlus, UserX } from "lucide-react";
import { Button as ShadcnButton } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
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
  Modal,
  PasswordInput,
  RequiredNote,
  SelectInput,
  Table,
  TableSkeleton,
  Td,
  Th,
} from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { cn } from "@/lib/utils";
import { date } from "@/lib/format";
import type { Role, User } from "@/lib/types";
import { useMe } from "@/providers/auth";
import { TabIntro, useTeamTabs } from "./_components/team-tabs";

/**
 * Portal users: people who sign in to the CMS with email and password, each with a role. Shop staff who use the store
 * apps with a PIN are a separate list (Team → Store staff).
 */
export default function PeoplePage() {
  const tabs = useTeamTabs();
  const router = useRouter();
  const canPeople = tabs.some((t) => t.href === "/team");
  // Someone who only sets up store phones lands on their tab instead.
  useEffect(() => {
    if (tabs.length && !canPeople) router.replace(tabs[0].href);
  }, [tabs, canPeople, router]);
  return canPeople ? <PeopleSection /> : null;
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

function PeopleSection() {
  const qc = useQueryClient();
  const { data: me } = useMe();
  const [open, setOpen] = useState(false);
  const [resetFor, setResetFor] = useState<User | null>(null);
  const [roleFor, setRoleFor] = useState<User | null>(null);
  const { data: all, isLoading, error } = useQuery({ queryKey: ["users"], queryFn: () => api.get<User[]>("/users") });
  const data = all?.filter((u) => !u.storeStaff);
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
    <>
      <TabIntro
        actions={
          <Button icon={<UserPlus className="size-4" />} onClick={() => setOpen(true)}>
            Add portal user
          </Button>
        }
      >
        People who sign in to this portal with email and password. What each role can do is set under{" "}
        <Link href="/team/roles" className="text-foreground underline-offset-4 hover:underline">
          Roles &amp; access
        </Link>
        . Shop staff who use the store apps with a PIN are under{" "}
        <Link href="/team/store-staff" className="text-foreground underline-offset-4 hover:underline">
          Store staff
        </Link>
        .
      </TabIntro>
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
                        {u.email && <DropdownMenuItem onClick={() => setResetFor(u)}>Reset access…</DropdownMenuItem>}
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
    </>
  );
}

function AddUserDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const roles = useAssignableRoles();
  const { register, handleSubmit, reset, control, setValue } = useForm({
    defaultValues: { name: "", email: "", password: "", roleId: "" },
  });
  const create = useMutation({
    mutationFn: (v: { name: string; email: string; password: string; roleId: string }) => api.post<User>("/users", v),
    onSuccess: (user) => {
      qc.invalidateQueries({ queryKey: ["users"] });
      qc.invalidateQueries({ queryKey: ["roles"] });
      reset();
      toast.success(`${user.name} added`);
      onClose();
    },
  });
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add a portal user"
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
        <p className="text-sm text-muted-foreground">
          Shop staff who only use the store apps with a PIN are added under{" "}
          <Link href="/team/store-staff" className="text-foreground underline-offset-4 hover:underline">
            Store staff
          </Link>{" "}
          instead.
        </p>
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
