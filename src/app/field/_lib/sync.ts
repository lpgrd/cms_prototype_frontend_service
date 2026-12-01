import { encode as encodePlusCode } from "@/lib/pluscode";
import {
  deleteLocalBoard,
  getPhoto,
  LocalBoard,
  markPhotoSynced,
  markRecordSynced,
  mergeServerPins,
  pendingBoards,
  repairCapturedTimes,
  ServerPin,
  setSyncError,
} from "./db";

/**
 * Uploads boards recorded on this device, then pulls everyone's boards for the list and map. The web twin of the field
 * app's sync (field_app/src/lib/sync.ts): one run at a time, every step safe to repeat (the server matches records by
 * the id this device gave them), and anything that fails stays queued for the next run. It never redirects to the
 * sign-in page; an ended session is reported so the person can keep recording and sign in when convenient.
 */

export interface SyncResult {
  uploaded: number;
  photos: number;
  failed: number;
  /** Boards dropped here because they were deleted on the server. */
  deleted: number;
  pulled: number;
  stoppedBecause: "offline" | "signed-out" | null;
}

export interface SyncStatus {
  syncing: boolean;
  last: (SyncResult & { at: Date }) | null;
  sessionEnded: boolean;
}

class OfflineError extends Error {}
class SessionEndedError extends Error {}
class RefusedError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string | null,
  ) {
    super(message);
  }
}

async function call<T>(path: string, init: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, { credentials: "same-origin", ...init, signal: AbortSignal.timeout(30_000) });
  } catch {
    throw new OfflineError();
  }
  if (res.status === 401) throw new SessionEndedError();
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const error = (body as { error?: { code?: string; message?: string; details?: Record<string, string[]> } } | null)?.error;
    const detail = error?.details ? Object.values(error.details).flat()[0] : undefined;
    // A proxy or the network failing mid-way (502/503/504) is "no connection", not a refusal.
    if (res.status >= 502 && res.status <= 504) throw new OfflineError();
    throw new RefusedError(detail ?? error?.message ?? `The server answered ${res.status}`, res.status, error?.code ?? null);
  }
  return body as T;
}

const device = () => (typeof navigator === "undefined" ? "Browser" : `Web: ${navigator.userAgent}`).slice(0, 120);

const uploadRecord = (b: LocalBoard) =>
  call<{ id: string; reference: string; hasPhoto: boolean }>("/ad-boards", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      clientId: b.localId,
      name: b.name,
      notes: b.notes ?? undefined,
      latitude: b.latitude,
      longitude: b.longitude,
      accuracy: b.accuracy,
      altitude: b.altitude,
      altitudeAccuracy: b.altitudeAccuracy,
      capturedAt: b.capturedAt,
      locationSource: b.locationSource,
      plusCode: encodePlusCode(b.latitude, b.longitude),
      device: device(),
    }),
  });

let status: SyncStatus = { syncing: false, last: null, sessionEnded: false };
const listeners = new Set<(s: SyncStatus) => void>();
const setStatus = (p: Partial<SyncStatus>) => {
  status = { ...status, ...p };
  listeners.forEach((l) => l(status));
};
export const getSyncStatus = () => status;
export function onSyncStatus(l: (s: SyncStatus) => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

let running: Promise<SyncResult> | null = null;

/** Starts a sync, or joins the one already running. */
export function syncNow(): Promise<SyncResult> {
  if (!running) {
    setStatus({ syncing: true });
    running = run()
      .then((r) => {
        setStatus({ last: { ...r, at: new Date() }, sessionEnded: r.stoppedBecause === "signed-out" });
        return r;
      })
      .finally(() => {
        running = null;
        setStatus({ syncing: false });
      });
  }
  return running;
}

async function run(): Promise<SyncResult> {
  const result: SyncResult = { uploaded: 0, photos: 0, failed: 0, deleted: 0, pulled: 0, stoppedBecause: null };
  const stop = (err: unknown) => {
    if (err instanceof OfflineError) result.stoppedBecause = "offline";
    else if (err instanceof SessionEndedError) result.stoppedBecause = "signed-out";
    return result.stoppedBecause !== null;
  };

  const pending = await pendingBoards();
  const repaired = new Map((await repairCapturedTimes(pending)).map((b) => [b.localId, b]));
  for (const queued of pending) {
    const board = repaired.get(queued.localId) ?? queued;
    try {
      let serverId = board.serverId;
      if (!board.recordSynced || !serverId) {
        const saved = await uploadRecord(board);
        await markRecordSynced(board.localId, saved);
        serverId = saved.id;
        result.uploaded += 1;
      }
      if (board.hasLocalPhoto && !board.photoSynced) {
        const photo = await getPhoto(board.localId);
        if (photo) {
          await call(`/ad-boards/${serverId}/photo`, {
            method: "PUT",
            headers: { "content-type": photo.type || "image/jpeg" },
            body: photo,
          });
          await markPhotoSynced(board.localId);
          result.photos += 1;
        }
      }
    } catch (err) {
      if (stop(err)) return result;
      // A manager deleted it on the server (410 when re-sending the record, 404 when sending its photo): drop it here.
      if (err instanceof RefusedError && (err.code === "BOARD_DELETED" || (err.status === 404 && board.recordSynced))) {
        await deleteLocalBoard(board.localId);
        result.deleted += 1;
        continue;
      }
      // This board was refused; keep it queued with the reason and carry on with the rest.
      result.failed += 1;
      await setSyncError(board.localId, err instanceof Error ? err.message : "Upload refused");
    }
  }

  try {
    const map = await call<{ items: ServerPin[]; truncated?: boolean }>("/ad-boards/map", { method: "GET" });
    await mergeServerPins(map.items, !map.truncated);
    result.pulled = map.items.length;
  } catch (err) {
    if (!stop(err) && !(err instanceof RefusedError)) throw err;
  }
  return result;
}
