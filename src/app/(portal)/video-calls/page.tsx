"use client";

import { CalendarDays, List } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { PageHeader } from "@/components/ui";
import { cn } from "@/lib/utils";
import { useCan } from "@/providers/auth";
import type { VideoCallBooking } from "@/lib/types";
import { CalendarView } from "./calendar-view";
import { ListView } from "./list-view";
import { ActionDialog, BookingDetails, type Action } from "./shared";

type View = "calendar" | "list";

export default function VideoCallsPage() {
  const manage = useCan()("videocalls.manage");
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const view: View = params.get("view") === "list" ? "list" : "calendar";
  const [open, setOpen] = useState<VideoCallBooking | null>(null);
  const [action, setAction] = useState<Action>(null);

  // Each view keeps its own URL state (week vs filters), so switching starts the other view fresh.
  const setView = (v: View) => router.replace(v === "list" ? `${pathname}?view=list` : pathname, { scroll: false });

  return (
    <>
      <PageHeader
        title="Video calls"
        description="Calls booked on the website. Confirm each one on WhatsApp, then mark it done."
        actions={
          <div className="inline-flex rounded-md border border-border p-0.5" role="group" aria-label="View">
            {(
              [
                ["calendar", "Calendar", CalendarDays],
                ["list", "List", List],
              ] as const
            ).map(([v, label, Icon]) => (
              <button
                key={v}
                type="button"
                aria-pressed={view === v}
                onClick={() => setView(v)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-sm font-medium transition-colors",
                  view === v ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Icon className="size-4" aria-hidden />
                {label}
              </button>
            ))}
          </div>
        }
      />

      {view === "calendar" ? (
        <CalendarView onOpen={setOpen} />
      ) : (
        <ListView manage={manage} onAction={(booking, kind) => setAction({ booking, kind })} />
      )}

      {open && (
        <BookingDetails
          booking={open}
          manage={manage}
          onClose={() => setOpen(null)}
          onAction={(kind) => {
            setAction({ booking: open, kind });
            setOpen(null);
          }}
        />
      )}
      {action && <ActionDialog action={action} onClose={() => setAction(null)} />}
    </>
  );
}
