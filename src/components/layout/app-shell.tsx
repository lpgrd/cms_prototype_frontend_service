"use client";

import { ChevronRight, Loader2, Menu } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ReactNode } from "react";
import { AppSidebar } from "@/components/app-sidebar";
import { ModeToggle } from "@/components/mode-toggle";
import { Empty } from "@/components/ui";
import { SidebarInset, SidebarProvider, SidebarTrigger, useSidebar } from "@/components/ui/sidebar";
import type { Me } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useMe } from "@/providers/auth";
import { ActivityBar } from "./activity-bar";
import { CommandPalette } from "./command-palette";
import { NavigationHistoryProvider } from "./back-button";
import { canAccess, highlightedNavFor, listedNav, navItemFor } from "./nav";

/** Portal frame: sidebar on larger screens; on phones a slim top bar and a bottom tab bar for the counter. */
export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { data: me, isLoading } = useMe();

  if (isLoading || !me) return <StartingUp />;

  return (
    <NavigationHistoryProvider>
      <SidebarProvider>
        <AppSidebar user={me} />
        {/* min-w-0 lets the page shrink beside the sidebar; wide tables scroll inside themselves instead. */}
        <SidebarInset className="min-w-0">
          <header className="no-print sticky top-0 z-10 flex h-14 shrink-0 items-center gap-2 border-b border-border bg-background/90 px-3 backdrop-blur sm:px-4">
            {/* Larger screens: sidebar toggle and where you are. Phones: the name (the menu is in the tab bar). */}
            <SidebarTrigger className="max-md:hidden" />
            <span aria-hidden className="mx-1 h-5 w-px bg-border max-md:hidden" />
            <Where pathname={pathname} />
            <Link href="/" className="truncate font-display text-lg font-semibold tracking-tight md:hidden">
              Gayatri Jewellers
            </Link>
            <div className="ml-auto flex items-center gap-1.5">
              <CommandPalette />
              <ModeToggle compact />
            </div>
            <ActivityBar />
          </header>
          <div className="mx-auto w-full max-w-6xl px-4 pt-6 pb-24 sm:px-6 md:pb-12 lg:px-10 lg:pt-10">
            {canAccess(me, pathname) ? (
              children
            ) : navItemFor(pathname)?.off ? (
              <Empty title="Not in use" description="Itemised billing is switched off. Partner sales are recorded under Partner sale." />
            ) : (
              <Empty title="Not available" description="Your role does not have access to this page." />
            )}
          </div>
        </SidebarInset>
        <TabBar user={me} pathname={pathname} />
      </SidebarProvider>
    </NavigationHistoryProvider>
  );
}

/**
 * Phones only: the first four places this person can go after the overview (for counter staff: Partner sale, Sales,
 * Customers, Video calls), plus More, which opens the full menu.
 */
function TabBar({ user, pathname }: { user: Me; pathname: string }) {
  const { setOpenMobile } = useSidebar();
  const current = highlightedNavFor(pathname)?.href;
  const tabs = listedNav(user)
    .filter((n) => n.group !== "Overview")
    .slice(0, 4);
  return (
    <nav
      aria-label="Main"
      className="no-print fixed inset-x-0 bottom-0 z-20 grid border-t border-border bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
      style={{ gridTemplateColumns: `repeat(${tabs.length + 1}, minmax(0, 1fr))` }}
    >
      {tabs.map(({ href, label, icon: Icon }) => (
        <Link
          key={href}
          href={href}
          aria-current={current === href ? "page" : undefined}
          className={cn(
            "flex flex-col items-center gap-1 px-1 pt-2.5 pb-2 text-[11px] font-medium",
            current === href ? "text-primary" : "text-muted-foreground",
          )}
        >
          <Icon className="size-5" strokeWidth={current === href ? 2.25 : 1.75} aria-hidden />
          <span className="truncate">{label}</span>
        </Link>
      ))}
      <button
        type="button"
        onClick={() => setOpenMobile(true)}
        className="flex flex-col items-center gap-1 px-1 pt-2.5 pb-2 text-[11px] font-medium text-muted-foreground"
      >
        <Menu className="size-5" strokeWidth={1.75} aria-hidden />
        More
      </button>
    </nav>
  );
}

/** The section and page you are on, e.g. "Operations / Orders" (larger screens). */
function Where({ pathname }: { pathname: string }) {
  const item = highlightedNavFor(pathname);
  if (!item) return null;
  const Icon = item.icon;
  return (
    <nav aria-label="You are here" className="flex min-w-0 items-center gap-1.5 text-sm max-md:hidden">
      <span className="text-muted-foreground">{item.group}</span>
      <ChevronRight className="size-3.5 shrink-0 text-muted-foreground/60" aria-hidden />
      <Link href={item.href} className="flex min-w-0 items-center gap-1.5 font-medium hover:text-primary">
        <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        <span className="truncate">{item.label}</span>
      </Link>
    </nav>
  );
}

/** Shown once, while the signed-in user is loaded. */
function StartingUp() {
  return (
    <div role="status" className="flex min-h-svh flex-col items-center justify-center gap-3 text-muted-foreground">
      <span className="font-display text-2xl font-semibold text-foreground">Gayatri Jewellers</span>
      <span className="inline-flex items-center gap-2 text-sm">
        <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden /> Opening…
      </span>
    </div>
  );
}
