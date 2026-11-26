"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Lock, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import {
  Alert,
  Badge,
  Button,
  Card,
  Checkbox,
  ConfirmDialog,
  ErrorState,
  Field,
  Input,
  Modal,
  PageHeader,
  PageSkeleton,
} from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import type { Permission, PermissionGroup, Role } from "@/lib/types";
import { cn } from "@/lib/utils";
import { ADMIN, AREAS, levelOf, summarise, unplaced, withLevel } from "./access";
import { useMe } from "@/providers/auth";

export default function RolesPage() {
  const { data: me } = useMe();
  const isSuperadmin = !!me?.isSuperadmin;
  const [editing, setEditing] = useState<Role | "new" | null>(null);

  const roles = useQuery({ queryKey: ["roles"], queryFn: () => api.get<Role[]>("/roles") });
  const catalog = useQuery({
    queryKey: ["permission-catalog"],
    queryFn: () => api.get<PermissionGroup[]>("/roles/permissions"),
    staleTime: Infinity,
  });

  if (roles.isLoading || catalog.isLoading) return <PageSkeleton />;
  if (roles.error || catalog.error || !roles.data || !catalog.data) return <ErrorState error={roles.error ?? catalog.error} />;

  return (
    <>
      <PageHeader
        title="Roles & access"
        description={
          isSuperadmin
            ? "What each role can do. Changes apply straight away to everyone with the role."
            : "What each role can do. Only a superadmin can change roles."
        }
        actions={
          isSuperadmin && (
            <Button icon={<Plus className="size-4" />} onClick={() => setEditing("new")}>
              New role
            </Button>
          )
        }
      />

      <div className="grid gap-x-10 gap-y-10 md:grid-cols-2 xl:grid-cols-3">
        {roles.data.map((role) => (
          <Card
            key={role.id}
            title={
              <span className="flex items-center gap-2">
                {role.name}
                {role.isSuperadmin ? (
                  <Badge tone="gold">
                    <Lock className="mr-1 size-3" /> Full access
                  </Badge>
                ) : role.isSystem ? (
                  <Badge>Built-in</Badge>
                ) : null}
              </span>
            }
            actions={
              <Button size="sm" variant="secondary" onClick={() => setEditing(role)}>
                {isSuperadmin && !role.isSuperadmin ? "Edit" : "View"}
              </Button>
            }
          >
            {role.description && <p className="text-sm text-muted-foreground">{role.description}</p>}
            <p className="mt-2 text-xs text-muted-foreground">
              {role.userCount ?? 0} {role.userCount === 1 ? "person" : "people"}
            </p>
            {role.isSuperadmin ? (
              <p className="mt-3 text-sm">Everything, including anything added later.</p>
            ) : (
              <ul className="mt-3 space-y-1 text-sm">
                {summarise(new Set(role.permissions)).map((line) => (
                  <li key={line}>{line}</li>
                ))}
                {role.permissions.length === 0 && <li className="text-muted-foreground">Nothing yet</li>}
              </ul>
            )}
          </Card>
        ))}
      </div>

      {editing && (
        <RoleEditor
          role={editing === "new" ? null : editing}
          roles={roles.data}
          catalog={catalog.data}
          readOnly={!isSuperadmin || (editing !== "new" && editing.isSuperadmin)}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}

function RoleEditor({
  role,
  roles,
  catalog,
  readOnly,
  onClose,
}: {
  role: Role | null;
  roles: Role[];
  catalog: PermissionGroup[];
  readOnly: boolean;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const everything = catalog.flatMap((g) => g.permissions.map((p) => p.key));
  const [name, setName] = useState(role?.name ?? "");
  const [description, setDescription] = useState(role?.description ?? "");
  const [selected, setSelected] = useState<Set<Permission>>(new Set(role?.isSuperadmin ? everything : (role?.permissions ?? [])));
  const [confirmDelete, setConfirmDelete] = useState(false);
  const done = (message: string) => {
    qc.invalidateQueries({ queryKey: ["roles"] });
    qc.invalidateQueries({ queryKey: ["auth", "me"] });
    toast.success(message);
    onClose();
  };

  const save = useMutation({
    mutationFn: () => {
      const body = { name: name.trim(), description: description.trim() || null, permissions: [...selected] };
      return role ? api.patch<Role>(`/roles/${role.id}`, body) : api.post<Role>("/roles", body);
    },
    onSuccess: () => done(role ? `${name.trim()} updated. It applies straight away.` : `${name.trim()} created`),
  });
  const remove = useMutation({
    mutationFn: () => api.delete(`/roles/${role!.id}`),
    onSuccess: () => done("Role deleted"),
  });

  const flip = (key: Permission, on: boolean) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (on) next.add(key);
      else next.delete(key);
      return next;
    });
  // A new role can start as a copy of a built-in one.
  const starters = role ? [] : roles.filter((r) => r.isSystem && !r.isSuperadmin);
  const others = unplaced(catalog);
  const title = role ? (readOnly ? role.name : `Edit ${role.name}`) : "New role";

  return (
    <Modal
      open
      onClose={onClose}
      title={title}
      wide
      footer={
        readOnly ? (
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
        ) : (
          <div className="flex w-full flex-wrap items-center gap-2">
            {role && !role.isSystem && (
              <Button variant="danger" icon={<Trash2 className="size-4" />} onClick={() => setConfirmDelete(true)}>
                Delete
              </Button>
            )}
            <span className="text-sm text-muted-foreground max-sm:hidden">
              {selected.size} of {everything.length} permissions
            </span>
            <div className="ml-auto flex gap-2">
              <Button variant="secondary" onClick={onClose}>
                Cancel
              </Button>
              <Button loading={save.isPending} disabled={name.trim().length < 2} onClick={() => save.mutate()}>
                {role ? "Save role" : "Create role"}
              </Button>
            </div>
          </div>
        )
      }
    >
      {(save.isError || remove.isError) && (
        <div className="mb-5">
          <Alert tone="danger">{errorMessage(save.error ?? remove.error)}</Alert>
        </div>
      )}

      {role?.isSuperadmin ? (
        <p className="mb-2 text-sm text-muted-foreground">
          Superadmin can do everything, including anything added later. It can&apos;t be changed.
        </p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
          <Field label="Name" required={!readOnly}>
            <Input
              value={name}
              disabled={readOnly}
              autoFocus={!role}
              onChange={(e) => setName(e.target.value)}
              placeholder="Counter staff"
            />
          </Field>
          <Field label="What it's for">
            <Input
              value={description}
              disabled={readOnly}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Records sales and looks up customers"
            />
          </Field>
        </div>
      )}

      {starters.length > 0 && (
        <div className="mt-5 flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">Start from</span>
          {starters.map((r) => (
            <Button key={r.id} size="sm" variant="secondary" onClick={() => setSelected(new Set(r.permissions))}>
              {r.name}
            </Button>
          ))}
          {selected.size > 0 && (
            <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
              Clear
            </Button>
          )}
        </div>
      )}

      <div className="mt-6 divide-y divide-border border-t border-border">
        {AREAS.map((area) => {
          const level = levelOf(area, selected);
          return (
            <div key={area.name} className="grid gap-x-6 gap-y-3 py-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
              <div>
                <div className="text-sm font-medium">{area.name}</div>
                <div className="text-xs text-muted-foreground">{area.about}</div>
              </div>
              <Segmented
                label={`${area.name} access`}
                options={area.levels.map((l) => l.label)}
                value={level}
                disabled={readOnly}
                onChange={(i) => setSelected((prev) => withLevel(area, i, prev))}
              />
              {area.extras.length > 0 && (
                <div className={cn("flex flex-wrap gap-x-6 gap-y-2 sm:col-span-2", !level && "opacity-50")}>
                  {area.extras.map((e) => (
                    <Checkbox
                      key={e.key}
                      label={e.label}
                      checked={selected.has(e.key)}
                      disabled={readOnly || !level}
                      onCheckedChange={(on) => flip(e.key, on)}
                    />
                  ))}
                </div>
              )}
            </div>
          );
        })}

        <div className="py-4">
          <div className="text-sm font-medium">Administration</div>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {[...ADMIN, ...others.map((o) => ({ key: o.key, label: o.label }))].map((a) => (
              <Checkbox
                key={a.key}
                label={a.label}
                checked={selected.has(a.key)}
                disabled={readOnly}
                onCheckedChange={(on) => flip(a.key, on)}
              />
            ))}
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title={`Delete ${role?.name}?`}
        description="A role that is still assigned can't be deleted. Move its users to another role first."
        confirmLabel="Delete role"
        icon={<Trash2 className="size-4" />}
        loading={remove.isPending}
        onConfirm={() => remove.mutate()}
      />
    </Modal>
  );
}

/** A row of mutually exclusive choices (a radio group drawn as joined buttons), with arrow-key movement. */
function Segmented({
  label,
  options,
  value,
  onChange,
  disabled,
}: {
  label: string;
  options: string[];
  value: number;
  onChange: (index: number) => void;
  disabled?: boolean;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="inline-flex w-fit rounded-lg border border-border bg-muted/40 p-0.5"
      onKeyDown={(e) => {
        if (disabled) return;
        const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
        if (!step) return;
        e.preventDefault();
        const next = (value + step + options.length) % options.length;
        onChange(next);
        (e.currentTarget.children[next] as HTMLElement | undefined)?.focus();
      }}
    >
      {options.map((o, i) => (
        <button
          key={o}
          type="button"
          role="radio"
          aria-checked={i === value}
          tabIndex={i === value ? 0 : -1}
          disabled={disabled}
          onClick={() => onChange(i)}
          className={cn(
            "rounded-md px-3 py-1.5 text-sm font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-not-allowed",
            i === value
              ? i === 0
                ? "bg-background text-foreground shadow-sm"
                : "bg-primary text-primary-foreground shadow-sm"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          {o}
        </button>
      ))}
    </div>
  );
}
