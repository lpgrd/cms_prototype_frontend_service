/**
 * The device's own copy of every board, in the browser's IndexedDB: the web twin of the field app's SQLite store.
 * Boards recorded here are saved first and uploaded later (sync.ts), so recording never needs a signal. Boards from
 * other people are pulled from the server for the list and map. Photos are kept as Blobs in their own store.
 */

export type BoardStatus = "ACTIVE" | "REMOVED";
export type LocationSource = "GPS" | "PLUS_CODE";

export interface LocalBoard {
  /** Made on this device when recorded (the server's clientId); for boards pulled from the server, their id. */
  localId: string;
  serverId: string | null;
  reference: string | null;
  name: string;
  notes: string | null;
  latitude: number;
  longitude: number;
  accuracy: number | null;
  altitude: number | null;
  altitudeAccuracy: number | null;
  /** ISO time the location was taken. */
  capturedAt: string;
  locationSource: LocationSource;
  status: BoardStatus;
  /** A photo is kept on this device (in the photos store, under localId). */
  hasLocalPhoto: boolean;
  hasServerPhoto: boolean;
  origin: "local" | "server";
  recordSynced: boolean;
  photoSynced: boolean;
  syncError: string | null;
  recordedBy: string | null;
  createdAt: string;
}

const DB_NAME = "gj-field";
const VERSION = 1;
const BOARDS = "boards";
const PHOTOS = "photos";

let dbPromise: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(BOARDS)) {
        const boards = db.createObjectStore(BOARDS, { keyPath: "localId" });
        boards.createIndex("serverId", "serverId", { unique: false });
      }
      if (!db.objectStoreNames.contains(PHOTOS)) db.createObjectStore(PHOTOS);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

const done = (tx: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error("Storage write was cancelled"));
  });

const result = <T>(req: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

// ---- Change notifications (this tab, and other tabs of the field app) ----

const listeners = new Set<() => void>();
const channel = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("gj-field-boards") : null;
channel?.addEventListener("message", () => listeners.forEach((l) => l()));

export function onBoardsChanged(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
function notify() {
  listeners.forEach((l) => l());
  channel?.postMessage("changed");
}

// ---- Queries ----

export async function listBoards(): Promise<LocalBoard[]> {
  const db = await open();
  const all = await result(db.transaction(BOARDS).objectStore(BOARDS).getAll() as IDBRequest<LocalBoard[]>);
  return all.sort((a, b) => b.capturedAt.localeCompare(a.capturedAt));
}

export async function getBoard(localId: string): Promise<LocalBoard | null> {
  const db = await open();
  return (await result(db.transaction(BOARDS).objectStore(BOARDS).get(localId) as IDBRequest<LocalBoard | undefined>)) ?? null;
}

export async function getPhoto(localId: string): Promise<Blob | null> {
  const db = await open();
  return (await result(db.transaction(PHOTOS).objectStore(PHOTOS).get(localId) as IDBRequest<Blob | undefined>)) ?? null;
}

export const isWaiting = (b: LocalBoard) => b.origin === "local" && (!b.recordSynced || (b.hasLocalPhoto && !b.photoSynced));

export async function pendingBoards(): Promise<LocalBoard[]> {
  return (await listBoards()).filter(isWaiting).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function lastBoardLocation(): Promise<{ latitude: number; longitude: number } | null> {
  const [latest] = await listBoards();
  return latest ? { latitude: latest.latitude, longitude: latest.longitude } : null;
}

/** Removes a board and its photo from this device (deleted on the server, or discarded before it was uploaded). */
export async function deleteLocalBoard(localId: string) {
  const db = await open();
  const tx = db.transaction([BOARDS, PHOTOS], "readwrite");
  tx.objectStore(BOARDS).delete(localId);
  tx.objectStore(PHOTOS).delete(localId);
  await done(tx);
  notify();
}

export interface NewBoard {
  localId: string;
  name: string;
  notes: string | null;
  latitude: number;
  longitude: number;
  accuracy: number | null;
  altitude: number | null;
  altitudeAccuracy: number | null;
  capturedAt: string;
  locationSource: LocationSource;
  photo: Blob | null;
  recordedBy: string | null;
}

export async function insertLocalBoard(b: NewBoard) {
  const db = await open();
  const tx = db.transaction([BOARDS, PHOTOS], "readwrite");
  const { photo, ...rest } = b;
  const board: LocalBoard = {
    ...rest,
    serverId: null,
    reference: null,
    status: "ACTIVE",
    hasLocalPhoto: !!photo,
    hasServerPhoto: false,
    origin: "local",
    recordSynced: false,
    photoSynced: false,
    syncError: null,
    createdAt: new Date().toISOString(),
  };
  tx.objectStore(BOARDS).add(board);
  if (photo) tx.objectStore(PHOTOS).put(photo, b.localId);
  await done(tx);
  notify();
}

async function patch(localId: string, changes: Partial<LocalBoard>) {
  const db = await open();
  const tx = db.transaction(BOARDS, "readwrite");
  const store = tx.objectStore(BOARDS);
  const current = await result(store.get(localId) as IDBRequest<LocalBoard | undefined>);
  if (current) store.put({ ...current, ...changes });
  await done(tx);
  notify();
}

export const markRecordSynced = (localId: string, server: { id: string; reference: string; hasPhoto: boolean }) =>
  patch(localId, {
    serverId: server.id,
    reference: server.reference,
    recordSynced: true,
    hasServerPhoto: server.hasPhoto,
    syncError: null,
  });

export const markPhotoSynced = (localId: string) => patch(localId, { photoSynced: true, hasServerPhoto: true, syncError: null });

export const setSyncError = (localId: string, message: string | null) => patch(localId, { syncError: message });

/** Before this, a recorded time can only be a clock fault (the server refuses it too). */
const EARLIEST_PLAUSIBLE = Date.parse("2020-01-01T00:00:00Z");

/**
 * Boards saved with an impossible recorded time (a browser on macOS once reported location times 31 years early) get
 * the time they were saved on this device instead, so they upload. Returns the boards it fixed.
 */
export async function repairCapturedTimes(boards: LocalBoard[]): Promise<LocalBoard[]> {
  const fixed: LocalBoard[] = [];
  for (const b of boards) {
    if (Date.parse(b.capturedAt) >= EARLIEST_PLAUSIBLE) continue;
    const repaired = { ...b, capturedAt: b.createdAt, syncError: null };
    await patch(b.localId, { capturedAt: repaired.capturedAt, syncError: null });
    fixed.push(repaired);
  }
  return fixed;
}

export const updateServerDetails = (
  localId: string,
  d: Pick<LocalBoard, "notes" | "altitude" | "altitudeAccuracy" | "recordedBy" | "locationSource">,
) => patch(localId, d);

export interface ServerPin {
  id: string;
  reference: string;
  name: string;
  latitude: number;
  longitude: number;
  accuracy: number | null;
  status: BoardStatus;
  capturedAt: string;
  hasPhoto: boolean;
  locationSource?: LocationSource;
}

/**
 * Brings in the server's boards: updates the ones this device already has (status, name, reference) and adds the ones
 * recorded elsewhere. Boards recorded here keep their local photo and details.
 */
export async function mergeServerPins(pins: ServerPin[], complete: boolean) {
  const db = await open();
  const tx = db.transaction([BOARDS, PHOTOS], "readwrite");
  const store = tx.objectStore(BOARDS);
  const all = await result(store.getAll() as IDBRequest<LocalBoard[]>);
  const byServerId = new Map(all.filter((b) => b.serverId).map((b) => [b.serverId!, b]));
  // A board the server no longer lists was deleted there: drop it here too. Only when the list is complete (the server
  // caps it), and never a board still waiting to upload (it isn't on the server yet).
  if (complete) {
    const live = new Set(pins.map((p) => p.id));
    for (const b of all) {
      if (b.serverId && !live.has(b.serverId) && !isWaiting(b)) {
        store.delete(b.localId);
        tx.objectStore(PHOTOS).delete(b.localId);
      }
    }
  }
  for (const p of pins) {
    const mine = byServerId.get(p.id);
    if (mine) {
      store.put({ ...mine, reference: p.reference, name: p.name, status: p.status, hasServerPhoto: p.hasPhoto });
    } else {
      const board: LocalBoard = {
        localId: p.id,
        serverId: p.id,
        reference: p.reference,
        name: p.name,
        notes: null,
        latitude: p.latitude,
        longitude: p.longitude,
        accuracy: p.accuracy,
        altitude: null,
        altitudeAccuracy: null,
        capturedAt: p.capturedAt,
        locationSource: p.locationSource ?? "GPS",
        status: p.status,
        hasLocalPhoto: false,
        hasServerPhoto: p.hasPhoto,
        origin: "server",
        recordSynced: true,
        photoSynced: true,
        syncError: null,
        recordedBy: null,
        createdAt: new Date().toISOString(),
      };
      store.put(board);
    }
  }
  await done(tx);
  notify();
}
