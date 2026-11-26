"use client";

import { MessageCircle } from "lucide-react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Alert, Button, Field, Input, Modal, StatusBadge } from "@/components/ui";
import { buttonVariants } from "@/components/ui/button";
import { api, errorMessage } from "@/lib/api";
import { dateTime, mobile } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { VideoCallBooking } from "@/lib/types";

export type ActionKind = "CONFIRMED" | "COMPLETED" | "CANCELLED";
export type Action = { kind: ActionKind; booking: VideoCallBooking } | null;

const ACTION_COPY = {
  CONFIRMED: { title: "Confirm video call", button: "Confirm", done: "Booking confirmed", noteLabel: "Note", required: false },
  COMPLETED: {
    title: "Mark call done",
    button: "Mark done",
    done: "Marked as done",
    noteLabel: "What was shown / follow-up",
    required: false,
  },
  CANCELLED: {
    title: "Cancel video call",
    button: "Cancel booking",
    done: "Booking cancelled. The slot is free again.",
    noteLabel: "Reason",
    required: true,
  },
} as const;

export const isOpen = (b: Pick<VideoCallBooking, "status">) => b.status === "REQUESTED" || b.status === "CONFIRMED";

/** Local YYYY-MM-DD for a Date. */
export const toYmd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** A YYYY-MM-DD as a local Date at midnight. */
export const fromYmd = (ymd: string) => {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(y, m - 1, d);
};

/** "Today", "Tomorrow" or e.g. "Sat, 28 Nov" for a store-local YYYY-MM-DD. */
export function dayLabel(ymd: string) {
  const day = fromYmd(ymd);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diff = Math.round((day.getTime() - today.getTime()) / 86_400_000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  return day.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
}

export const whatsappLink = (b: VideoCallBooking) =>
  `https://wa.me/91${b.mobile.replace(/\D/g, "")}?text=${encodeURIComponent(
    `Namaskara ${b.name}, this is Gayatri Jewellers about your video call (${b.reference}) on ${dayLabel(b.scheduledDate)} at ${b.slot}.`,
  )}`;

export function WhatsAppButton({ booking, className }: { booking: VideoCallBooking; className?: string }) {
  return (
    <a
      href={whatsappLink(booking)}
      target="_blank"
      rel="noopener"
      className={cn(buttonVariants({ variant: "outline", size: "sm" }), className)}
      aria-label={`WhatsApp ${booking.name}`}
    >
      <MessageCircle className="size-4" aria-hidden />
      WhatsApp
    </a>
  );
}

/** Confirm / Done / Cancel for a booking, as far as its status allows. */
export function BookingActions({ booking, onAction }: { booking: VideoCallBooking; onAction: (kind: ActionKind) => void }) {
  if (!isOpen(booking)) return null;
  return (
    <>
      {booking.status === "REQUESTED" && (
        <Button size="sm" onClick={() => onAction("CONFIRMED")}>
          Confirm
        </Button>
      )}
      <Button size="sm" variant={booking.status === "CONFIRMED" ? "primary" : "secondary"} onClick={() => onAction("COMPLETED")}>
        Done
      </Button>
      <Button size="sm" variant="danger" onClick={() => onAction("CANCELLED")}>
        Cancel
      </Button>
    </>
  );
}

/** Everything about one booking, opened from a calendar cell. */
export function BookingDetails({
  booking,
  manage,
  onClose,
  onAction,
}: {
  booking: VideoCallBooking;
  manage: boolean;
  onClose: () => void;
  onAction: (kind: ActionKind) => void;
}) {
  const note = booking.status === "CANCELLED" ? booking.cancelReason : booking.staffNotes;
  return (
    <Modal
      open
      onClose={onClose}
      title={`${booking.name} · ${booking.reference}`}
      footer={
        <div className="flex w-full flex-wrap justify-end gap-2">
          <WhatsAppButton booking={booking} />
          {manage && <BookingActions booking={booking} onAction={onAction} />}
        </div>
      }
    >
      <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-3 text-sm">
        <dt className="text-muted-foreground">Status</dt>
        <dd>
          <StatusBadge status={booking.status} />
        </dd>
        <dt className="text-muted-foreground">Call time</dt>
        <dd className="font-medium">
          {dayLabel(booking.scheduledDate)}, {booking.slot}
        </dd>
        <dt className="text-muted-foreground">WhatsApp</dt>
        <dd className="tabular">{mobile(booking.mobile)}</dd>
        <dt className="text-muted-foreground">Looking for</dt>
        <dd>{booking.interest}</dd>
        <dt className="text-muted-foreground">Language</dt>
        <dd>{booking.language}</dd>
        <dt className="text-muted-foreground">Booked</dt>
        <dd>{dateTime(booking.createdAt)}</dd>
        {note && (
          <>
            <dt className="text-muted-foreground">{booking.status === "CANCELLED" ? "Reason" : "Notes"}</dt>
            <dd>{note}</dd>
          </>
        )}
      </dl>
    </Modal>
  );
}

export function ActionDialog({ action, onClose }: { action: NonNullable<Action>; onClose: () => void }) {
  const qc = useQueryClient();
  const [note, setNote] = useState("");
  const { booking, kind } = action;
  const copy = ACTION_COPY[kind];
  const run = useMutation({
    mutationFn: () => api.post(`/video-calls/${booking.id}/status`, { status: kind, note: note.trim() || undefined }),
    onSuccess: () => (qc.invalidateQueries({ queryKey: ["video-calls"] }), onClose(), toast.success(copy.done)),
  });
  const valid = !copy.required || note.trim().length >= 3;

  return (
    <Modal
      open
      onClose={onClose}
      title={copy.title}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Back
          </Button>
          <Button
            variant={kind === "CANCELLED" ? "destructive" : "primary"}
            loading={run.isPending}
            disabled={!valid}
            onClick={() => run.mutate()}
          >
            {copy.button}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {run.isError && <Alert tone="danger">{errorMessage(run.error)}</Alert>}
        <p className="text-sm text-muted-foreground">
          {booking.name} ({mobile(booking.mobile)}), {dayLabel(booking.scheduledDate)} at {booking.slot}. {booking.interest},{" "}
          {booking.language}.
        </p>
        <Field
          label={copy.noteLabel}
          required={copy.required}
          hint={kind === "CANCELLED" ? "For the team; the customer is not messaged automatically." : "Optional, for the team."}
        >
          <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
        </Field>
      </div>
    </Modal>
  );
}
