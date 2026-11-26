"use client";

import { CheckCircle2, ChevronLeft, ChevronRight } from "lucide-react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { Button, Card, ErrorState } from "@/components/ui";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import type { VideoCallBooking } from "@/lib/types";
import { fromYmd, isOpen, toYmd } from "./shared";

interface CalendarData {
  timezone: string;
  today: string;
  days: string[];
  slotTimes: string[];
  /** Open bookings each slot can hold. */
  perSlot: number;
  bookings: VideoCallBooking[];
}

const WEEK = 7;

/** Monday of the week containing `d`. */
function mondayOf(d: Date) {
  const m = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  m.setDate(m.getDate() - ((m.getDay() + 6) % 7));
  return m;
}

const shiftDays = (ymd: string, n: number) => {
  const d = fromYmd(ymd);
  d.setDate(d.getDate() + n);
  return toYmd(d);
};

/** "2:00 PM" on a date, as a local Date. */
function slotStart(ymd: string, slot: string) {
  const m = /^(\d{1,2}):(\d{2}) (AM|PM)$/.exec(slot);
  const d = fromYmd(ymd);
  if (m) d.setHours((Number(m[1]) % 12) + (m[3] === "PM" ? 12 : 0), Number(m[2]));
  return d;
}

function rangeLabel(days: string[]) {
  const a = fromYmd(days[0]);
  const b = fromYmd(days[days.length - 1]);
  const sameMonth = a.getMonth() === b.getMonth();
  const start = a.toLocaleDateString("en-IN", sameMonth ? { day: "numeric" } : { day: "numeric", month: "short" });
  return `${start} – ${b.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}`;
}

// Status is shown by shape and text as well as colour: new requests are dashed and say "New".
const cardStyle: Record<string, string> = {
  REQUESTED: "border-dashed border-primary/70 bg-background hover:bg-primary/5",
  CONFIRMED: "border-primary/30 bg-primary/10 hover:bg-primary/15",
  COMPLETED: "border-border bg-muted text-muted-foreground hover:bg-muted/70",
};
// Confirmed gets a tick rather than a word, so names keep the room in narrow cells.
const statusWord: Record<string, string> = { REQUESTED: "New", COMPLETED: "Done" };

function BookingCard({ booking, onOpen }: { booking: VideoCallBooking; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn(
        "block w-full rounded-md border px-2 py-1.5 text-left text-xs transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
        cardStyle[booking.status],
      )}
    >
      <span className="flex items-center justify-between gap-1">
        <span className="truncate font-medium text-foreground">{booking.name}</span>
        {booking.status === "CONFIRMED" ? (
          <CheckCircle2 className="size-3.5 shrink-0 text-primary" aria-label="Confirmed" />
        ) : (
          <span
            className={cn(
              "shrink-0 text-[10px] font-semibold tracking-wide uppercase",
              booking.status === "REQUESTED" ? "text-primary" : "text-muted-foreground",
            )}
          >
            {statusWord[booking.status]}
          </span>
        )}
      </span>
      <span className="mt-0.5 block truncate text-muted-foreground">{booking.interest}</span>
    </button>
  );
}

/** What goes in one day × time cell: the live booking(s), with any cancelled ones listed faintly underneath. */
function SlotCell({
  bookings,
  past,
  perSlot,
  onOpen,
}: {
  bookings: VideoCallBooking[];
  past: boolean;
  /** Open bookings the slot can hold (the videoCallsPerSlot setting). */
  perSlot: number;
  onOpen: (b: VideoCallBooking) => void;
}) {
  const live = bookings.filter((b) => b.status !== "CANCELLED");
  const cancelled = bookings.filter((b) => b.status === "CANCELLED");
  // Places left: only worth showing when a slot can take more than one call.
  const left = perSlot - live.filter(isOpen).length;
  const capacity = perSlot > 1 && live.length > 0 && !past ? (left > 0 ? `${left} more free` : "Full") : null;
  return (
    <div className="space-y-1">
      {live.map((b) => (
        <BookingCard key={b.id} booking={b} onOpen={() => onOpen(b)} />
      ))}
      {cancelled.map((b) => (
        <button
          key={b.id}
          type="button"
          onClick={() => onOpen(b)}
          className="block w-full truncate rounded px-1 text-left text-[11px] text-muted-foreground line-through decoration-muted-foreground/60 hover:text-foreground"
          title={`Cancelled: ${b.name}`}
        >
          {b.name}
        </button>
      ))}
      {capacity && (
        <span className={cn("block px-1 text-[11px]", left > 0 ? "text-muted-foreground" : "font-medium text-foreground")}>{capacity}</span>
      )}
      {!bookings.length && (
        <span className={cn("block px-1 text-xs", past ? "text-muted-foreground/40" : "text-muted-foreground/60")}>
          {past ? "—" : perSlot > 1 ? `${perSlot} free` : "Free"}
        </span>
      )}
    </div>
  );
}

export function CalendarView({ onOpen }: { onOpen: (b: VideoCallBooking) => void }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const thisWeek = toYmd(mondayOf(new Date()));
  const start = /^\d{4}-\d{2}-\d{2}$/.test(params.get("week") ?? "") ? params.get("week")! : thisWeek;

  const setWeek = (ymd: string) => {
    const next = new URLSearchParams(params);
    if (ymd === thisWeek) next.delete("week");
    else next.set("week", ymd);
    router.replace(`${pathname}${next.size ? `?${next}` : ""}`, { scroll: false });
  };

  const { data, isLoading, isFetching, error } = useQuery({
    queryKey: ["video-calls", "calendar", start],
    queryFn: () => api.get<CalendarData>("/video-calls/calendar", { start, days: WEEK }),
    placeholderData: keepPreviousData,
  });

  // Phones show one day at a time: the picked day if it is in this week, else today, else the first day.
  const [pickedDay, setPickedDay] = useState<string | null>(null);
  const mobileDay = data ? Math.max(0, data.days.indexOf(pickedDay && data.days.includes(pickedDay) ? pickedDay : data.today)) : 0;

  const byCell = useMemo(() => {
    const map = new Map<string, VideoCallBooking[]>();
    for (const b of data?.bookings ?? []) {
      const key = `${b.scheduledDate}|${b.slot}`;
      map.set(key, [...(map.get(key) ?? []), b]);
    }
    return map;
  }, [data]);

  const counts = useMemo(() => {
    const c = { REQUESTED: 0, CONFIRMED: 0 };
    for (const b of data?.bookings ?? []) if (b.status === "REQUESTED" || b.status === "CONFIRMED") c[b.status]++;
    return c;
  }, [data]);

  const now = new Date();
  const isPast = (day: string, slot: string) => slotStart(day, slot) < now;

  return (
    <Card padded={false}>
      <div className="flex flex-wrap items-center gap-2 pb-4">
        <div className="flex items-center gap-1">
          <Button size="sm" variant="secondary" aria-label="Previous week" onClick={() => setWeek(shiftDays(start, -WEEK))}>
            <ChevronLeft className="size-4" />
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setWeek(thisWeek)} disabled={start === thisWeek}>
            This week
          </Button>
          <Button size="sm" variant="secondary" aria-label="Next week" onClick={() => setWeek(shiftDays(start, WEEK))}>
            <ChevronRight className="size-4" />
          </Button>
        </div>
        <h2 className="ml-1 font-medium" aria-live="polite">
          {data ? rangeLabel(data.days) : " "}
        </h2>
        {data && (
          <p className="ml-auto text-sm text-muted-foreground">
            <span className={cn(counts.REQUESTED > 0 && "font-medium text-primary")}>{counts.REQUESTED} to confirm</span>,{" "}
            {counts.CONFIRMED} confirmed
          </p>
        )}
      </div>

      {isLoading ? (
        <div className="space-y-2 py-4">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      ) : error ? (
        <div className="py-4">
          <ErrorState error={error} />
        </div>
      ) : data ? (
        <div className={isFetching ? "opacity-60 transition-opacity" : "transition-opacity"} aria-busy={isFetching}>
          {/* Week grid: md and up. */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full min-w-[760px] table-fixed border-collapse text-sm">
              <thead>
                <tr>
                  <th className="w-20 border-b border-border p-2" />
                  {data.days.map((day) => {
                    const d = fromYmd(day);
                    const today = day === data.today;
                    return (
                      <th key={day} scope="col" className="border-b border-l border-border p-2 text-left font-normal">
                        <span className="block text-xs text-muted-foreground uppercase">
                          {d.toLocaleDateString("en-IN", { weekday: "short" })}
                        </span>
                        <span
                          className={cn(
                            "mt-0.5 inline-flex size-7 items-center justify-center rounded-full text-sm font-semibold",
                            today && "bg-primary text-primary-foreground",
                          )}
                          aria-label={today ? `${d.getDate()}, today` : undefined}
                        >
                          {d.getDate()}
                        </span>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {data.slotTimes.map((slot) => (
                  <tr key={slot}>
                    <th
                      scope="row"
                      className="border-b border-border p-2 text-left align-top text-xs font-medium whitespace-nowrap text-muted-foreground"
                    >
                      {slot}
                    </th>
                    {data.days.map((day) => {
                      const past = isPast(day, slot);
                      return (
                        <td
                          key={day}
                          className={cn(
                            "h-16 border-b border-l border-border p-1.5 align-top",
                            past && "bg-muted/30",
                            day === data.today && !past && "bg-primary/[0.03]",
                          )}
                        >
                          <SlotCell bookings={byCell.get(`${day}|${slot}`) ?? []} past={past} perSlot={data.perSlot} onOpen={onOpen} />
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* One day at a time: phones. */}
          <div className="md:hidden">
            <div className="flex gap-1 overflow-x-auto border-b border-border p-2" role="tablist" aria-label="Day">
              {data.days.map((day, i) => {
                const d = fromYmd(day);
                const n = data.bookings.filter((b) => b.scheduledDate === day && isOpen(b)).length;
                return (
                  <button
                    key={day}
                    type="button"
                    role="tab"
                    aria-selected={i === mobileDay}
                    onClick={() => setPickedDay(day)}
                    className={cn(
                      "flex min-w-10 flex-1 flex-col items-center rounded-md px-2 py-1.5 text-xs",
                      i === mobileDay ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted",
                    )}
                  >
                    <span className="uppercase">{d.toLocaleDateString("en-IN", { weekday: "narrow" })}</span>
                    <span className="text-sm font-semibold">{d.getDate()}</span>
                    <span
                      className={cn(
                        "mt-0.5 size-1.5 rounded-full",
                        n ? (i === mobileDay ? "bg-primary-foreground" : "bg-primary") : "bg-transparent",
                      )}
                    />
                  </button>
                );
              })}
            </div>
            <ul className="divide-y divide-border">
              {data.slotTimes.map((slot) => {
                const day = data.days[mobileDay];
                const past = isPast(day, slot);
                return (
                  <li key={slot} className={cn("flex gap-3 p-3", past && "bg-muted/30")}>
                    <span className="w-16 shrink-0 pt-1.5 text-xs font-medium text-muted-foreground">{slot}</span>
                    <div className="min-w-0 flex-1">
                      <SlotCell bookings={byCell.get(`${day}|${slot}`) ?? []} past={past} perSlot={data.perSlot} onOpen={onOpen} />
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      ) : null}
    </Card>
  );
}
