"use client";

import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { Me } from "@/lib/types";
import { getBoard, isWaiting, listBoards, LocalBoard, onBoardsChanged } from "./db";
import { useOnline } from "./device";
import { getSyncStatus, onSyncStatus, syncNow, SyncStatus } from "./sync";

/** The signed-in person, remembered on the device so the field screens open with no signal. */
const ME_KEY = "gj-field-me";

type FieldMe = Pick<Me, "id" | "name" | "email" | "isSuperadmin" | "permissions">;

interface FieldState extends SyncStatus {
  me: FieldMe | null;
  /** The device's boards (null while first loading). */
  boards: LocalBoard[] | null;
  pending: number;
  online: boolean;
  sync(): void;
  can(permission: string): boolean;
}

const FieldContext = createContext<FieldState | null>(null);

/** Retry while records are waiting, in case a connection comes back without the browser announcing it. */
const RETRY_MS = 2 * 60 * 1000;

export function FieldProvider({ children }: { children: ReactNode }) {
  const online = useOnline();
  const [me, setMe] = useState<FieldMe | null>(null);
  const [boards, setBoards] = useState<LocalBoard[] | null>(null);
  const [status, setStatus] = useState<SyncStatus>(getSyncStatus);

  // Who is signed in: from the server when there is a signal, else as last seen on this device.
  useEffect(() => {
    try {
      const saved = localStorage.getItem(ME_KEY);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reading the device's saved copy once on mount
      if (saved) setMe(JSON.parse(saved) as FieldMe);
    } catch {
      // Storage blocked; the server answer below still applies.
    }
    fetch("/api/auth/me", { credentials: "same-origin" })
      .then(async (res) => {
        if (!res.ok) return;
        const m = (await res.json()) as Me;
        const slim: FieldMe = { id: m.id, name: m.name, email: m.email, isSuperadmin: m.isSuperadmin, permissions: m.permissions };
        setMe(slim);
        try {
          localStorage.setItem(ME_KEY, JSON.stringify(slim));
        } catch {
          // Not remembered; fine while online.
        }
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    let alive = true;
    const load = () =>
      listBoards().then((b) => {
        if (alive) setBoards(b);
      });
    void load();
    const off = onBoardsChanged(() => void load());
    return () => {
      alive = false;
      off();
    };
  }, []);

  useEffect(() => onSyncStatus(setStatus), []);

  const pending = useMemo(() => (boards ?? []).filter(isWaiting).length, [boards]);
  const sync = useCallback(() => void syncNow().catch(() => undefined), []);

  // On opening, when the signal returns, and when the tab comes back into view.
  useEffect(() => {
    if (online) void syncNow().catch(() => undefined);
  }, [online]);
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") void syncNow().catch(() => undefined);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);
  // A new recording: try straight away; anything waiting: keep trying.
  useEffect(() => {
    if (!pending) return;
    if (online) void syncNow().catch(() => undefined);
    const timer = setInterval(() => void syncNow().catch(() => undefined), RETRY_MS);
    return () => clearInterval(timer);
  }, [pending, online]);

  const can = useCallback((p: string) => !!me && (me.isSuperadmin || (me.permissions as string[]).includes(p)), [me]);

  const value = useMemo(() => ({ ...status, me, boards, pending, online, sync, can }), [status, me, boards, pending, online, sync, can]);
  return <FieldContext.Provider value={value}>{children}</FieldContext.Provider>;
}

export function useField() {
  const ctx = useContext(FieldContext);
  if (!ctx) throw new Error("useField must be used inside FieldProvider");
  return ctx;
}

export function useBoard(localId: string | null) {
  const [board, setBoard] = useState<LocalBoard | null | undefined>(undefined);
  useEffect(() => {
    if (!localId) return;
    let alive = true;
    const load = () =>
      getBoard(localId).then((b) => {
        if (alive) setBoard(b);
      });
    void load();
    const off = onBoardsChanged(() => void load());
    return () => {
      alive = false;
      off();
    };
  }, [localId]);
  return board;
}

/** Signs out on the server and forgets the device's copy of who was signed in. Boards waiting to upload stay. */
export async function signOut() {
  await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" }).catch(() => undefined);
  try {
    localStorage.removeItem(ME_KEY);
  } catch {
    // Nothing remembered.
  }
  // Full navigation on purpose: drops everything held in memory from the ended session (as lib/api.ts does).
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  window.location.href = "/login?next=/field";
}
