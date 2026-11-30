"use client";

import { useEffect, useRef, useState } from "react";
import { Fix } from "./geo";

/**
 * The browser's GPS: `watchPosition` with high accuracy reads the phone's GPS receiver, which needs no internet.
 * Without data the first fix can take a minute or two; readings improve after, so the most accurate one of the last
 * minute is kept. Browsers only allow location on https:// (or localhost).
 */
export type GpsState =
  | { status: "starting" }
  | { status: "unsupported" }
  | { status: "denied" }
  | { status: "unavailable"; message: string }
  | { status: "searching"; since: number }
  | { status: "fix"; best: Fix; latest: Fix; since: number };

const BEST_WINDOW_MS = 60_000;

/**
 * When a reading was taken. Readings are always fresh here (maximumAge 0), so "now" is right; the browser's own
 * timestamp is used only when it agrees. Some browsers on macOS report it counted from 2001 (Apple's reference date)
 * instead of 1970, which puts every reading 31 years in the past.
 */
function plausibleTime(reported: number) {
  const now = Date.now();
  return Math.abs(reported - now) < 24 * 60 * 60 * 1000 ? reported : now;
}

export function useGpsFix() {
  const [state, setState] = useState<GpsState>({ status: "starting" });
  const readings = useRef<Fix[]>([]);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reporting a fixed browser capability once
      setState({ status: "unsupported" });
      return;
    }
    readings.current = [];
    const since = Date.now();
    setState({ status: "searching", since });
    const id = navigator.geolocation.watchPosition(
      (p) => {
        const fix: Fix = {
          latitude: p.coords.latitude,
          longitude: p.coords.longitude,
          accuracy: p.coords.accuracy ?? null,
          altitude: p.coords.altitude ?? null,
          altitudeAccuracy: p.coords.altitudeAccuracy ?? null,
          timestamp: plausibleTime(p.timestamp),
        };
        const now = Date.now();
        readings.current = [...readings.current.filter((r) => now - r.timestamp < BEST_WINDOW_MS), fix];
        const best = readings.current.reduce((a, b) => ((b.accuracy ?? Infinity) <= (a.accuracy ?? Infinity) ? b : a));
        setState({ status: "fix", best, latest: fix, since });
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) setState({ status: "denied" });
        // A timeout only means no new reading yet; keep the last fix if there is one.
        else if (err.code === err.TIMEOUT) setState((s) => (s.status === "fix" ? s : { status: "searching", since }));
        else setState({ status: "unavailable", message: err.message || "Location is not available right now" });
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 120_000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  }, [attempt]);

  return { state, retry: () => setAttempt((a) => a + 1) };
}

/** Whether the browser says it is online (the sync still finds out for itself). */
export function useOnline() {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  return online;
}

/** Longest side of stored photos and JPEG quality, as in the field app. */
const MAX_SIDE = 1600;
const JPEG_QUALITY = 0.75;

/**
 * Scales a camera shot down and re-encodes it as JPEG. Drawing through a canvas also drops the camera's metadata, so
 * the photo carries no location (the board's record does). Orientation from the camera is applied while decoding.
 */
export async function preparePhoto(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY));
  if (!blob) throw new Error("Could not read the photo");
  return blob;
}
