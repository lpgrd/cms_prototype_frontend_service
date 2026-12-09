"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, MoreHorizontal, Plus, QrCode, Smartphone } from "lucide-react";
import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button as ShadcnButton } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import {
  Alert,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  Empty,
  ErrorState,
  Field,
  HIDE_BELOW,
  Input,
  Modal,
  SelectInput,
  Table,
  TableSkeleton,
  Td,
  Th,
} from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { storeDateTime } from "@/lib/format";
import { STORE_APPS } from "@/lib/orders";
import type { StoreDevice } from "@/lib/types";
import { cn } from "@/lib/utils";
import { TabIntro } from "../_components/team-tabs";

/**
 * The shop's own phones and tablets. Any of them can open any store app (or be the attendance kiosk); registering only
 * says it is the shop's. Staff open the apps on them with their PIN, so a PIN alone is useless on any other phone. A device is set up by scanning a QR made here; switching it off or "forgetting" it
 * (lost or replaced phone) ends whatever is open on it.
 */
export default function DevicesPage() {
  const qc = useQueryClient();
  const [adding, setAdding] = useState(false);
  const [setupFor, setSetupFor] = useState<StoreDevice | null>(null);
  const [renameFor, setRenameFor] = useState<StoreDevice | null>(null);
  const [forgetFor, setForgetFor] = useState<StoreDevice | null>(null);
  const [removeFor, setRemoveFor] = useState<StoreDevice | null>(null);
  const { data, isLoading, error } = useQuery({
    queryKey: ["store-devices"],
    queryFn: () => api.get<StoreDevice[]>("/store-devices"),
    refetchInterval: 30_000,
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ["store-devices"] });

  const toggle = useMutation({
    mutationFn: (d: StoreDevice) => api.patch(`/store-devices/${d.id}`, { isActive: !d.isActive }),
    onSuccess: (_, d) => (refresh(), toast.success(d.isActive ? `${d.name} is switched off` : `${d.name} is switched on`)),
    onError: (e) => toast.error(errorMessage(e)),
  });
  const forget = useMutation({
    mutationFn: (d: StoreDevice) => api.post(`/store-devices/${d.id}/forget`),
    onSuccess: (_, d) => (refresh(), setForgetFor(null), toast.success(`${d.name} is forgotten. Set it up again to use it.`)),
  });
  const remove = useMutation({
    mutationFn: (d: StoreDevice) => api.delete(`/store-devices/${d.id}`),
    onSuccess: (_, d) => (refresh(), setRemoveFor(null), toast.success(`${d.name} is removed`)),
  });

  return (
    <>
      <TabIntro
        actions={
          <Button icon={<Plus className="size-4" aria-hidden />} onClick={() => setAdding(true)}>
            Add device
          </Button>
        }
      >
        The shop&apos;s phones and tablets. Any of them can open any store app or be the attendance kiosk; staff open the apps with their
        PIN, and a PIN does nothing on any other phone.
      </TabIntro>
      <Card padded={false}>
        {isLoading ? (
          <TableSkeleton rows={3} columns={4} />
        ) : error ? (
          <div className="p-4">
            <ErrorState error={error} />
          </div>
        ) : !data?.length ? (
          <Empty
            icon={Smartphone}
            title="No devices yet"
            description="Add each phone kept at the counter, then scan its setup QR on that phone."
            action={
              <Button variant="secondary" onClick={() => setAdding(true)}>
                Add device
              </Button>
            }
          />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Device</Th>
                <Th className={HIDE_BELOW.sm}>Set up</Th>
                <Th className={HIDE_BELOW.md}>In use now</Th>
                <Th className={HIDE_BELOW.lg}>Last PIN</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {data.map((d) => {
                return (
                  <tr key={d.id} className={cn(!d.isActive && "text-muted-foreground")}>
                    <Td>
                      <div className="flex items-center gap-2 font-medium">
                        <Smartphone className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                        {d.name}
                        {!d.isActive && <Badge tone="danger">Off</Badge>}
                      </div>
                    </Td>
                    <Td className={HIDE_BELOW.sm}>
                      {d.setUp ? `${d.setUp} app${d.setUp > 1 ? "s" : ""}` : <span className="text-muted-foreground">Not yet</span>}
                    </Td>
                    <Td className={HIDE_BELOW.md}>
                      {d.inUse.length ? (
                        d.inUse.map((s) => `${s.name} (${s.app})`).join(", ")
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </Td>
                    <Td className={cn(HIDE_BELOW.lg, "whitespace-nowrap text-muted-foreground")}>
                      {d.lastSeenAt ? storeDateTime(d.lastSeenAt) : "—"}
                    </Td>
                    <Td className="text-right whitespace-nowrap">
                      {d.isActive && (
                        <Button
                          variant="secondary"
                          size="sm"
                          icon={<QrCode className="size-4" aria-hidden />}
                          onClick={() => setSetupFor(d)}
                        >
                          Set up
                        </Button>
                      )}
                      <DropdownMenu>
                        <DropdownMenuTrigger
                          render={<ShadcnButton variant="ghost" size="icon-sm" aria-label={`Actions for ${d.name}`} className="ml-1" />}
                        >
                          <MoreHorizontal />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onClick={() => setRenameFor(d)}>Rename…</DropdownMenuItem>
                          <DropdownMenuItem onClick={() => toggle.mutate(d)}>{d.isActive ? "Switch off" : "Switch on"}</DropdownMenuItem>
                          {d.setUp > 0 && <DropdownMenuItem onClick={() => setForgetFor(d)}>Forget (lost or replaced)…</DropdownMenuItem>}
                          <DropdownMenuItem variant="destructive" onClick={() => setRemoveFor(d)}>
                            Remove…
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </Card>

      {adding && (
        <DeviceDialog
          onClose={() => setAdding(false)}
          onSaved={(d) => {
            refresh();
            setAdding(false);
            setSetupFor(d);
          }}
        />
      )}
      {renameFor && <DeviceDialog device={renameFor} onClose={() => setRenameFor(null)} onSaved={() => (refresh(), setRenameFor(null))} />}
      {setupFor && <SetupDialog device={setupFor} onClose={() => (setSetupFor(null), refresh())} />}
      <ConfirmDialog
        open={!!forgetFor}
        onClose={() => setForgetFor(null)}
        title={`Forget ${forgetFor?.name ?? "this device"}?`}
        description="Every app on it is signed out and stops working there until it is set up again with a new QR. Use this when a phone is lost or replaced."
        confirmLabel="Forget device"
        loading={forget.isPending}
        onConfirm={() => forgetFor && forget.mutate(forgetFor)}
      />
      <ConfirmDialog
        open={!!removeFor}
        onClose={() => setRemoveFor(null)}
        title={`Remove ${removeFor?.name ?? "this device"}?`}
        description="It is signed out and taken off this list. Orders and history recorded on it are kept."
        confirmLabel="Remove"
        loading={remove.isPending}
        onConfirm={() => removeFor && remove.mutate(removeFor)}
      />
    </>
  );
}

function DeviceDialog({ device, onClose, onSaved }: { device?: StoreDevice; onClose: () => void; onSaved: (d: StoreDevice) => void }) {
  const [name, setName] = useState(device?.name ?? "");
  const save = useMutation({
    mutationFn: () =>
      device ? api.patch<StoreDevice>(`/store-devices/${device.id}`, { name }) : api.post<StoreDevice>("/store-devices", { name }),
    onSuccess: (d) => (toast.success(device ? "Device renamed" : `${d.name} added. Scan the QR on it to set it up.`), onSaved(d)),
  });
  return (
    <Modal
      open
      onClose={onClose}
      title={device ? `Rename ${device.name}` : "Add a device"}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={save.isPending} disabled={!name.trim()} onClick={() => save.mutate()}>
            {device ? "Save" : "Add device"}
          </Button>
        </>
      }
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) save.mutate();
        }}
      >
        {save.isError && <Alert tone="danger">{errorMessage(save.error)}</Alert>}
        <Field label="Name" required hint="As the staff know it, e.g. Counter 1 phone.">
          <Input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} autoFocus />
        </Field>
      </form>
    </Modal>
  );
}

/** The setup choices: each store app, and the Staff app as the attendance kiosk (a setting the link turns on). */
const SETUP_OPTIONS = [
  ...STORE_APPS.map((a) => ({ key: a.key, label: a.label, url: a.url, kiosk: false })),
  ...STORE_APPS.filter((a) => a.key === "staff").map((a) => ({
    key: "kiosk",
    label: "Attendance kiosk (Staff app)",
    url: a.url,
    kiosk: true,
  })),
];

/** A setup QR for one app on the device. Each new QR replaces the last; it works once, for 15 minutes. */
function SetupDialog({ device, onClose }: { device: StoreDevice; onClose: () => void }) {
  const [app, setApp] = useState<string>(SETUP_OPTIONS[0].key);
  const [now, setNow] = useState(() => Date.now());
  const option = SETUP_OPTIONS.find((a) => a.key === app)!;
  const appUrl = option.url;
  const make = useMutation({
    mutationFn: () => api.post<{ code: string; expiresAt: string }>(`/store-devices/${device.id}/setup-code`),
    onSuccess: () => setNow(Date.now()),
  });
  const [qr, setQr] = useState<string | null>(null);
  const link = make.data ? `${appUrl}/setup${option.kiosk ? "?mode=kiosk" : ""}#${make.data.code}` : null;

  // Ticks so the expiry counts down and an expired code says so.
  useEffect(() => {
    if (!make.data) return;
    const t = window.setInterval(() => setNow(Date.now()), 10_000);
    return () => window.clearInterval(t);
  }, [make.data]);
  const msLeft = make.data ? new Date(make.data.expiresAt).getTime() - now : 0;
  const expired = !!make.data && msLeft <= 0;
  const minutesLeft = Math.max(1, Math.ceil(msLeft / 60_000));

  useEffect(() => {
    if (!link) return;
    let live = true;
    QRCode.toDataURL(link, { margin: 1, width: 280 }).then((url) => live && setQr(url));
    return () => {
      live = false;
    };
  }, [link]);

  return (
    <Modal open onClose={onClose} title={`Set up ${device.name}`}>
      <div className="space-y-4">
        <Field
          label="App"
          hint={option.kiosk ? "Shows the attendance kiosk instead of the PIN pad. It can be switched back on the device." : undefined}
        >
          <SelectInput
            value={app}
            onValueChange={(v) => (setApp(v), make.reset(), setQr(null))}
            options={SETUP_OPTIONS.map((a) => ({ value: a.key, label: a.label }))}
          />
        </Field>
        {make.isError && <Alert tone="danger">{errorMessage(make.error)}</Alert>}
        {!make.data ? (
          <>
            <p className="text-sm text-muted-foreground">
              Have the device ready. The code works once, for 15 minutes, and making a new one cancels the last. Set up each app on the
              device with its own code.
            </p>
            <Button loading={make.isPending} icon={<QrCode className="size-4" aria-hidden />} onClick={() => make.mutate()}>
              Show setup code
            </Button>
          </>
        ) : (
          <div className="space-y-5">
            <div className="space-y-3 text-center">
              {qr && (
                // eslint-disable-next-line @next/next/no-img-element -- data URL, nothing to optimise
                <img
                  src={qr}
                  alt="Setup QR code"
                  className={cn("mx-auto size-56 rounded-lg border border-border", expired && "opacity-20")}
                />
              )}
              <p className="text-sm">
                Scan this with <span className="font-medium">{device.name}</span>&apos;s camera and open the link.
              </p>
            </div>

            <div className="flex items-center gap-3 text-xs text-muted-foreground">
              <span className="h-px flex-1 bg-border" />
              or type it on the device
              <span className="h-px flex-1 bg-border" />
            </div>

            <ol className="space-y-4">
              <Step n={1} title="Open the app on the device">
                <CopyRow value={appUrl} label="Address" />
              </Step>
              <Step n={2} title="Enter the setup code">
                <CopyRow value={make.data.code} label="Setup code" big />
              </Step>
              {option.kiosk && (
                <Step n={3} title="Turn on the kiosk">
                  <p className="text-sm text-muted-foreground">
                    Tap <span className="font-medium text-foreground">Use this device as the attendance kiosk</span> under the PIN pad.
                  </p>
                </Step>
              )}
            </ol>

            <div
              className={cn(
                "flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-sm",
                expired ? "border-destructive/40 bg-destructive/5 text-destructive" : "border-border bg-muted/40 text-muted-foreground",
              )}
            >
              <span>
                {expired ? "This code has expired." : `Works once. Expires in ${minutesLeft} min (${storeDateTime(make.data.expiresAt)}).`}
              </span>
              <Button variant="secondary" size="sm" loading={make.isPending} onClick={() => (setQr(null), make.mutate())}>
                New code
              </Button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="grid size-6 shrink-0 place-items-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
        {n}
      </span>
      <div className="min-w-0 flex-1 space-y-1.5">
        <p className="text-sm font-medium">{title}</p>
        {children}
      </div>
    </li>
  );
}

/** A value to read off the screen and type, with a copy button (copying needs https or localhost; typing always works). */
function CopyRow({ value, label, big }: { value: string; label: string; big?: boolean }) {
  const [copied, setCopied] = useState(false);
  const copy = () =>
    navigator.clipboard
      .writeText(value)
      .then(() => {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1500);
      })
      .catch(() => toast.error("Couldn't copy here. Select it and copy instead."));
  return (
    <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/40 py-1.5 pr-1.5 pl-3">
      <span
        aria-label={label}
        className={cn(
          "min-w-0 flex-1 font-mono break-all text-foreground select-all",
          big ? "text-xl font-semibold tracking-[0.15em] sm:text-2xl" : "text-sm",
        )}
      >
        {value}
      </span>
      <ShadcnButton variant="ghost" size="icon-sm" onClick={copy} aria-label={`Copy ${label.toLowerCase()}`}>
        {copied ? <Check className="text-primary" /> : <Copy />}
      </ShadcnButton>
    </div>
  );
}
