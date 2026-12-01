"use client";

import { ArrowLeft, CircleUserRound, CloudCheck, CloudOff, CloudUpload, List, LogOut, Map as MapIcon, Plus } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Alert, Button } from "@/components/ui";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";
import { LocalBoard } from "../_lib/db";
import { FieldProvider, signOut, useField } from "../_lib/state";
import { BoardDetail } from "./board-detail";
import { BoardsList } from "./boards-list";
import { BoardsMap } from "./boards-map";
import { RecordView } from "./record-view";

/**
 * The field app in the browser: the same screens as the GJ Field phone app, for people signed in to the portal.
 * Everything lives on this one page and moves between screens by the URL hash (#/map, #/record, #/board/<id>), so a
 * single cached page covers every screen offline, and the phone's back button still works.
 */
type Route = { view: "list" } | { view: "map" } | { view: "record" } | { view: "board"; id: string; saved: boolean };

function parseHash(hash: string): Route {
  const h = hash.replace(/^#\/?/, "");
  if (h === "map") return { view: "map" };
  if (h === "record") return { view: "record" };
  const board = /^board\/([^?]+)(\?saved=1)?$/.exec(h);
  if (board) return { view: "board", id: decodeURIComponent(board[1]), saved: !!board[2] };
  return { view: "list" };
}

function useHashRoute() {
  const [route, setRoute] = useState<Route>({ view: "list" });
  useEffect(() => {
    const update = () => setRoute(parseHash(window.location.hash));
    update();
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);
  const go = useCallback((hash: string, replace = false) => {
    if (replace) {
      history.replaceState(null, "", hash);
      setRoute(parseHash(hash));
    } else window.location.hash = hash;
  }, []);
  return [route, go] as const;
}

export function FieldApp() {
  return (
    <FieldProvider>
      <Shell />
    </FieldProvider>
  );
}

function Shell() {
  const [route, go] = useHashRoute();
  const { me, can, sessionEnded } = useField();
  const canRecord = can("adboards.record") || can("adboards.manage");
  const inner = route.view === "record" || route.view === "board";
  // Same breakpoint as the portal's sidebar: below it, the phone layout; above it, list and map side by side.
  const desktop = !useIsMobile();

  useRegisterServiceWorker();

  const openBoard = (id: string) => go(`#/board/${encodeURIComponent(id)}`);
  const title =
    route.view === "record"
      ? "Record ad board"
      : route.view === "board"
        ? "Ad board"
        : route.view === "map" && !desktop
          ? "Map"
          : "Ad boards";

  return (
    <div className="flex h-dvh flex-col bg-background text-foreground">
      <header className="flex h-14 shrink-0 items-center gap-1 border-b border-border px-1.5 lg:h-16 lg:gap-3 lg:px-4">
        {inner ? (
          <button
            type="button"
            aria-label="Back"
            className="grid size-11 place-items-center rounded-md hover:bg-muted"
            onClick={() => (history.length > 1 ? history.back() : go("#/", true))}
          >
            <ArrowLeft className="size-5" aria-hidden />
          </button>
        ) : (
          <AccountMenu
            name={me?.name ?? null}
            email={me?.email ?? null}
            showPortal={!!me && isPortalUser(me.permissions, me.isSuperadmin)}
          />
        )}
        <h1 className="min-w-0 flex-1 truncate text-base font-semibold lg:text-lg">
          {desktop && <span className="mr-2 text-muted-foreground">GJ Field ·</span>}
          {title}
        </h1>
        {desktop && !inner && canRecord && (
          <Button className="h-10 px-4" icon={<Plus aria-hidden />} onClick={() => go("#/record")}>
            Record board
          </Button>
        )}
        <SyncButton />
      </header>

      {sessionEnded && (
        <div className="mx-auto w-full max-w-5xl px-4 pt-3">
          <Alert tone="warning">
            Your session has ended. Keep recording; boards upload after you{" "}
            <a className="font-semibold text-primary underline" href="/login?next=/field">
              sign in again
            </a>
            . Nothing is lost.
          </Alert>
        </div>
      )}

      <main className="relative min-h-0 flex-1 overflow-y-auto">
        {!inner && desktop && <SplitView onOpen={openBoard} />}
        {route.view === "list" && !desktop && (
          <div className="mx-auto w-full max-w-3xl">
            <BoardsList onOpen={openBoard} />
          </div>
        )}
        {route.view === "map" && !desktop && <BoardsMap onOpen={openBoard} />}
        {route.view === "record" &&
          (canRecord ? (
            <RecordView onSaved={(id) => go(`#/board/${encodeURIComponent(id)}?saved=1`, true)} />
          ) : (
            <div className="mx-auto max-w-3xl p-4">
              <Alert tone="warning">Your role can view ad boards but not record them. Ask an admin for the Field staff role.</Alert>
            </div>
          ))}
        {route.view === "board" && <BoardDetail localId={route.id} justSaved={route.saved} onDeleted={() => go("#/", true)} />}

        {!inner && !desktop && canRecord && (
          <button
            type="button"
            onClick={() => go("#/record")}
            className="fixed right-4 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-[1100] inline-flex h-12 items-center gap-1.5 rounded-lg bg-primary px-5 font-semibold text-primary-foreground shadow-lg"
          >
            <Plus className="size-[18px]" aria-hidden />
            Record board
          </button>
        )}
      </main>

      {!inner && !desktop && (
        // The portal's sidebar colours: zinc-50 with a hairline, green for the current page.
        <nav
          className="grid shrink-0 grid-cols-2 border-t border-border bg-sidebar pb-[env(safe-area-inset-bottom)]"
          aria-label="Field app"
        >
          {(
            [
              ["#/", "Ad boards", List, route.view === "list"],
              ["#/map", "Map", MapIcon, route.view === "map"],
            ] as const
          ).map(([hash, label, Icon, active]) => (
            <button
              key={hash}
              type="button"
              aria-current={active ? "page" : undefined}
              onClick={() => go(hash, true)}
              className={cn(
                "flex h-14 flex-col items-center justify-center gap-0.5 text-xs font-medium",
                active ? "text-primary" : "text-muted-foreground",
              )}
            >
              <Icon className="size-5" aria-hidden />
              {label}
            </button>
          ))}
        </nav>
      )}
    </div>
  );
}

/**
 * Large screens: the list beside the map. Picking a board in the list centres it on the map and shows its card there;
 * the card's Details opens the full page.
 */
function SplitView({ onOpen }: { onOpen: (id: string) => void }) {
  const [focused, setFocused] = useState<LocalBoard | null>(null);
  return (
    <div className="grid h-full grid-cols-[minmax(360px,420px)_1fr]">
      <div className="min-h-0 overflow-y-auto border-r border-border">
        <BoardsList onOpen={onOpen} onSelect={setFocused} selectedId={focused?.localId ?? null} />
      </div>
      <div className="min-h-0">
        <BoardsMap onOpen={onOpen} focus={focused} onFocusChange={setFocused} />
      </div>
    </div>
  );
}

/** Anyone who can do more than field work also gets a way back to the full portal. */
const FIELD_PERMISSIONS = new Set(["adboards.view", "adboards.record"]);
const isPortalUser = (permissions: string[], isSuperadmin: boolean) => isSuperadmin || permissions.some((p) => !FIELD_PERMISSIONS.has(p));

function AccountMenu({ name, email, showPortal }: { name: string | null; email: string | null; showPortal: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button
        type="button"
        aria-label="Account"
        aria-expanded={open}
        className="grid size-11 place-items-center rounded-md hover:bg-muted"
        onClick={() => setOpen((o) => !o)}
      >
        <CircleUserRound className="size-6" strokeWidth={1.75} aria-hidden />
      </button>
      {open && (
        <div className="absolute top-12 left-0 z-[1200] w-64 space-y-1 rounded-xl border border-border bg-popover p-2 text-sm shadow-lg">
          <div className="px-2 py-1.5">
            <div className="font-semibold">{name ?? "Signed in"}</div>
            {email && <div className="truncate text-xs text-muted-foreground">{email}</div>}
          </div>
          {showPortal && (
            <Link href="/" className="block rounded-md px-2 py-2 hover:bg-muted">
              Open the full portal
            </Link>
          )}
          <button
            type="button"
            className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-destructive hover:bg-muted"
            onClick={() => {
              if (window.confirm("Sign out? Boards not uploaded yet stay on this device and upload after the next sign-in."))
                void signOut();
            }}
          >
            <LogOut className="size-4" aria-hidden />
            Sign out
          </button>
        </div>
      )}
    </div>
  );
}

function SyncButton() {
  const { pending, syncing, online, sync, last } = useField();
  const label = syncing ? "Syncing" : pending ? `${pending} waiting` : online ? "Synced" : "Offline";
  const Icon = pending ? CloudUpload : online ? CloudCheck : CloudOff;
  return (
    <button
      type="button"
      aria-label={`Sync: ${label}`}
      title={
        last
          ? `Last sync ${last.at.toLocaleTimeString()}: uploaded ${last.uploaded}, photos ${last.photos}, refused ${last.failed}`
          : undefined
      }
      onClick={sync}
      className={cn(
        "inline-flex h-11 items-center gap-1.5 rounded-md px-3 text-sm font-medium hover:bg-muted",
        pending || !online ? "text-muted-foreground" : "text-primary",
      )}
    >
      <Icon className={cn("size-[18px]", syncing && "animate-pulse")} aria-hidden />
      {label}
    </button>
  );
}

/** Installs the service worker that keeps /field usable with no signal (see public/field-sw.js). */
function useRegisterServiceWorker() {
  useEffect(() => {
    if (!("serviceWorker" in navigator) || process.env.NODE_ENV !== "production") return;
    navigator.serviceWorker.register("/field-sw.js", { scope: "/field" }).catch(() => undefined);
  }, []);
}
