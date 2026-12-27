"use client";

/**
 * Voice notes (Change request, Dec 2026): record a note of up to 5 minutes in the browser and play notes back.
 * Same recorder as the Orders app (store_apps packages/shared/src/voice.tsx). Records MP4 (AAC) where the browser can (iPhone, newer Android Chrome), so a note plays on every phone; otherwise WebM.
 */
import { Loader2, Mic, Pause, Play, Square, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button, ConfirmDialog } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { storeDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useMe } from "@/providers/auth";
import { orderKey } from "./use-order";
import type { OrderVoiceNote as VoiceNote } from "@/lib/types";

export const MAX_VOICE_NOTE_MS = 5 * 60 * 1000;

export interface Recording {
  blob: Blob;
  durationMs: number;
}

export const clock = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

function recorderType() {
  if (typeof MediaRecorder === "undefined") return null;
  for (const t of ["audio/mp4;codecs=mp4a.40.2", "audio/mp4", "audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus"]) {
    if (MediaRecorder.isTypeSupported(t)) return t;
  }
  return "";
}

/** Posts a recording to an order (the backend checks it is audio and at most 5 minutes). */
export async function uploadVoiceNote(orderId: string, r: Recording) {
  const res = await fetch(`/api/orders/${orderId}/voice-notes?durationMs=${Math.max(1, Math.round(r.durationMs))}`, {
    method: "POST",
    credentials: "same-origin",
    headers: { "content-type": (r.blob.type || "audio/mp4").split(";")[0] },
    body: r.blob,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data?.error?.code ?? "ERROR", data?.error?.message ?? "Could not save the voice note");
  return data as VoiceNote;
}

/** What stopped the microphone, in words staff can act on. */
function micError(e: unknown) {
  const name = e instanceof DOMException ? e.name : "";
  if (name === "NotFoundError" || name === "OverconstrainedError")
    return "No microphone found on this device. Connect one, or type the note instead.";
  if (name === "NotReadableError" || name === "AbortError")
    return "The microphone is busy or blocked by the computer. Close other apps using it (calls, recorders), or check the system's microphone privacy setting.";
  if (name === "SecurityError") return "Recording is blocked on this page. It needs the site's https address.";
  return "Microphone not allowed. Click the lock or settings icon next to the address bar, allow the microphone for this site and reload. On a Mac, also check System Settings > Privacy & Security > Microphone for this browser.";
}

/**
 * Live sound level while recording, as moving bars (newest on the right): shows the microphone is picking up sound.
 * After 3 seconds of silence it says so, as a dead or muted mic records nothing useful.
 */
function LiveWave({ stream }: { stream: MediaStream }) {
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const [silent, setSilent] = useState(false);

  useEffect(() => {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    const el = canvas.current;
    if (!Ctx || !el) return;
    const audio = new Ctx();
    const analyser = audio.createAnalyser();
    analyser.fftSize = 1024;
    audio.createMediaStreamSource(stream).connect(analyser);
    void audio.resume();
    const samples = new Float32Array(analyser.fftSize);
    const BARS = 40;
    const levels: number[] = Array(BARS).fill(0);
    let frame = 0;
    let last = 0;
    let loudAt = performance.now();
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      if (now - last < 50) return;
      last = now;
      analyser.getFloatTimeDomainData(samples);
      let sum = 0;
      for (const v of samples) sum += v * v;
      const level = Math.min(1, Math.sqrt(sum / samples.length) * 6);
      levels.shift();
      levels.push(level);
      if (level > 0.04) loudAt = now;
      setSilent(now - loudAt > 3000);
      const dpr = window.devicePixelRatio || 1;
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (el.width !== w * dpr) el.width = w * dpr;
      if (el.height !== h * dpr) el.height = h * dpr;
      const g = el.getContext("2d");
      if (!g) return;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);
      g.fillStyle = getComputedStyle(el).color;
      const step = w / BARS;
      const bar = Math.max(2, step * 0.55);
      levels.forEach((l, i) => {
        const bh = Math.max(2, l * h);
        g.beginPath();
        g.roundRect(i * step + (step - bar) / 2, (h - bh) / 2, bar, bh, bar / 2);
        g.fill();
      });
    };
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      void audio.close();
    };
  }, [stream]);

  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <canvas ref={canvas} className="h-8 w-full text-destructive" aria-hidden />
      {silent && <span className="text-xs text-muted-foreground">No sound heard: check the microphone isn&apos;t muted.</span>}
    </div>
  );
}

/** A record button; while recording, the time so far (out of 5:00) and Stop. Stops by itself at 5 minutes. */
export function VoiceRecorder({
  onRecorded,
  busy,
  label = "Record voice note",
}: {
  onRecorded: (r: Recording) => void;
  busy?: boolean;
  label?: string;
}) {
  const [elapsed, setElapsed] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const rec = useRef<{ recorder: MediaRecorder; stream: MediaStream; started: number; timer: number } | null>(null);

  useEffect(() => () => stopTracks(), []);

  function stopTracks() {
    const r = rec.current;
    if (!r) return;
    window.clearInterval(r.timer);
    r.stream.getTracks().forEach((t) => t.stop());
  }

  async function start() {
    setError(null);
    const type = recorderType();
    if (type === null || !navigator.mediaDevices?.getUserMedia) return setError("This browser can't record audio. Type the note instead.");
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (e) {
      return setError(micError(e));
    }
    const recorder = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
    const chunks: Blob[] = [];
    const started = Date.now();
    recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    recorder.onstop = () => {
      const durationMs = Math.min(Date.now() - started, MAX_VOICE_NOTE_MS);
      stopTracks();
      rec.current = null;
      setElapsed(null);
      setStream(null);
      const blob = new Blob(chunks, { type: recorder.mimeType || type || "audio/mp4" });
      if (blob.size && durationMs >= 500) onRecorded({ blob, durationMs });
    };
    const timer = window.setInterval(() => {
      const ms = Date.now() - started;
      setElapsed(ms);
      if (ms >= MAX_VOICE_NOTE_MS && recorder.state === "recording") recorder.stop();
    }, 250);
    rec.current = { recorder, stream, started, timer };
    recorder.start(1000);
    setStream(stream);
    setElapsed(0);
  }

  const stop = () => rec.current?.recorder.state === "recording" && rec.current.recorder.stop();

  return (
    <div className="space-y-2">
      {elapsed === null ? (
        <Button type="button" variant="secondary" onClick={start} disabled={busy}>
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Mic className="size-4" />}
          {busy ? "Saving voice note…" : label}
        </Button>
      ) : (
        <div className="flex items-center gap-3 rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2">
          <span className="size-2.5 animate-pulse rounded-full bg-destructive" aria-hidden />
          {stream && <LiveWave stream={stream} />}
          <span className="font-mono text-sm tabular-nums" role="timer">
            {clock(elapsed)} <span className="text-muted-foreground">/ {clock(MAX_VOICE_NOTE_MS)}</span>
          </span>
          <Button type="button" size="sm" onClick={stop}>
            <Square className="size-3.5 fill-current" /> Stop
          </Button>
        </div>
      )}
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  );
}

/** One note: play/pause, a progress bar and its length. `src` is a recording not yet saved; `path` a saved note (under /api). */
export function VoicePlayer({
  src,
  path,
  durationMs,
  label,
  onDelete,
}: {
  src?: Blob;
  path?: string;
  durationMs: number;
  label?: React.ReactNode;
  onDelete?: () => void;
}) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const url = useRef<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [at, setAt] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(
    () => () => {
      audio.current?.pause();
      if (url.current) URL.revokeObjectURL(url.current);
    },
    [],
  );

  async function toggle() {
    if (playing) return audio.current?.pause();
    setFailed(false);
    if (!audio.current) {
      setLoading(true);
      try {
        let blob = src;
        if (!blob) {
          const res = await fetch(`/api${path}`, { credentials: "same-origin" });
          if (!res.ok) throw new Error("Could not load the voice note");
          blob = await res.blob();
        }
        url.current = URL.createObjectURL(blob);
        const a = new Audio(url.current);
        a.ontimeupdate = () => setAt(a.currentTime * 1000);
        a.onplay = () => setPlaying(true);
        a.onpause = () => setPlaying(false);
        a.onended = () => {
          setPlaying(false);
          setAt(0);
        };
        audio.current = a;
      } catch {
        setLoading(false);
        return setFailed(true);
      }
      setLoading(false);
    }
    audio.current.play().catch(() => setFailed(true));
  }

  const pct = durationMs ? Math.min(100, (at / durationMs) * 100) : 0;
  return (
    <div className="flex items-center gap-3 rounded-lg border border-border bg-card px-2 py-1.5">
      <button
        type="button"
        onClick={toggle}
        aria-label={playing ? "Pause voice note" : "Play voice note"}
        className="grid size-9 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground"
      >
        {loading ? (
          <Loader2 className="size-4 animate-spin" />
        ) : playing ? (
          <Pause className="size-4 fill-current" />
        ) : (
          <Play className="size-4 translate-x-px fill-current" />
        )}
      </button>
      <div className="min-w-0 flex-1">
        <div className="h-1.5 overflow-hidden rounded-full bg-muted">
          <div className={cn("h-full bg-primary", playing && "transition-[width] duration-200")} style={{ width: `${pct}%` }} />
        </div>
        <div className="mt-1 flex justify-between gap-2 text-xs text-muted-foreground">
          <span className="truncate">{failed ? <span className="text-destructive">Could not play this note</span> : label}</span>
          <span className="tabular-nums">
            {at ? `${clock(at)} / ` : ""}
            {clock(durationMs)}
          </span>
        </div>
      </div>
      {onDelete && (
        <button
          type="button"
          onClick={onDelete}
          aria-label="Remove voice note"
          className="grid size-9 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-destructive"
        >
          <Trash2 className="size-4" />
        </button>
      )}
    </div>
  );
}

/**
 * The order's voice notes, in its internal notes: play each and (with orders.edit) record more. Only a superadmin can
 * delete one.
 */
export function VoiceNotes({ orderId, notes, canRecord }: { orderId: string; notes: VoiceNote[]; canRecord: boolean }) {
  const qc = useQueryClient();
  const { data: me } = useMe();
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState<VoiceNote | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const reload = () => qc.invalidateQueries({ queryKey: orderKey(orderId) });

  async function save(r: Recording) {
    setBusy(true);
    try {
      await uploadVoiceNote(orderId, r);
      toast.success("Voice note saved");
      reload();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save the voice note");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!deleting) return;
    setDeleteBusy(true);
    const res = await fetch(`/api/orders/voice-notes/${deleting.id}`, { method: "DELETE", credentials: "same-origin" }).catch(() => null);
    setDeleteBusy(false);
    if (!res?.ok) return toast.error("Could not delete the voice note");
    setDeleting(null);
    toast.success("Voice note deleted");
    reload();
  }

  if (!notes.length && !canRecord) return null;
  return (
    <div className="space-y-2">
      {notes.map((n) => (
        <VoicePlayer
          key={n.id}
          path={`/orders/voice-notes/${n.id}`}
          durationMs={n.durationMs}
          label={`${n.by} · ${storeDateTime(n.createdAt)}`}
          onDelete={me?.isSuperadmin ? () => setDeleting(n) : undefined}
        />
      ))}
      {canRecord && (
        <VoiceRecorder onRecorded={save} busy={busy} label={notes.length ? "Record another voice note" : "Record voice note"} />
      )}
      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        title="Delete this voice note?"
        description={
          deleting
            ? `${deleting.by}'s note of ${clock(deleting.durationMs)}. It can't be brought back; the order's history keeps that it was deleted.`
            : undefined
        }
        confirmLabel="Delete"
        loading={deleteBusy}
        onConfirm={remove}
      />
    </div>
  );
}
