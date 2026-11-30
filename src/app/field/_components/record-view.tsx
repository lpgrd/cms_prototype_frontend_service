"use client";

import { Camera, CircleCheck, Hash, LocateFixed, Map as MapIcon, Satellite, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, Button, Field, Input, Textarea } from "@/components/ui";
import { parsePlusCode } from "@/lib/pluscode";
import { cn } from "@/lib/utils";
import { insertLocalBoard, lastBoardLocation, LocationSource } from "../_lib/db";
import { GpsState, preparePhoto, useGpsFix } from "../_lib/device";
import { fixQuality, formatLatLng, GOOD_ACCURACY_METRES, googleMapsUrl, metres, plusCodeOf, QUALITY_LABEL } from "../_lib/geo";
import { useField } from "../_lib/state";
import { AccuracyBadge, tall } from "./shared";

type Point = { latitude: number; longitude: number };

/** Any point in the store's area: completes short Plus Codes with no GPS fix and no board yet (Thirthahalli). */
const AREA_REFERENCE: Point | null = (() => {
  const [lat, lng] = (process.env.NEXT_PUBLIC_AREA_REFERENCE ?? "13.6889,75.2436").split(",").map(Number);
  return Number.isFinite(lat) && Number.isFinite(lng) ? { latitude: lat, longitude: lng } : null;
})();

export function RecordView({ onSaved }: { onSaved: (localId: string) => void }) {
  const { me } = useField();
  const { state: gps, retry } = useGpsFix();
  const [mode, setMode] = useState<LocationSource>("GPS");
  const [codeInput, setCodeInput] = useState("");
  const [lastBoard, setLastBoard] = useState<Point | null>(null);
  const [photo, setPhoto] = useState<{ blob: Blob; url: string } | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirmLowAccuracy, setConfirmLowAccuracy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void lastBoardLocation().then(setLastBoard);
  }, []);
  useEffect(() => () => (photo ? URL.revokeObjectURL(photo.url) : undefined), [photo]);

  const fix = gps.status === "fix" ? gps.best : null;
  const reference = fix
    ? { point: fix as Point, label: "your GPS position" }
    : lastBoard
      ? { point: lastBoard, label: "the last board recorded" }
      : AREA_REFERENCE
        ? { point: AREA_REFERENCE, label: "the store's area" }
        : null;
  const parsed = useMemo(
    () => (codeInput.trim() ? parsePlusCode(codeInput, reference?.point ?? null) : null),
    [codeInput, reference?.point],
  );

  const location =
    mode === "GPS"
      ? fix && {
          latitude: fix.latitude,
          longitude: fix.longitude,
          accuracy: fix.accuracy,
          altitude: fix.altitude,
          altitudeAccuracy: fix.altitudeAccuracy,
          capturedAt: new Date(fix.timestamp),
        }
      : parsed?.ok
        ? {
            latitude: parsed.value.latitude,
            longitude: parsed.value.longitude,
            accuracy: parsed.value.accuracy,
            altitude: null,
            altitudeAccuracy: null,
            capturedAt: new Date(),
          }
        : null;

  const onPhoto = async (file: File | undefined) => {
    setPhotoError(null);
    if (!file) return;
    try {
      const blob = await preparePhoto(file);
      setPhoto({ blob, url: URL.createObjectURL(blob) });
    } catch {
      setPhotoError("That picture could not be read. Take it again, or save the board without a photo.");
    }
  };

  const save = async () => {
    if (!location || !name.trim()) return;
    if (mode === "GPS" && (location.accuracy ?? Infinity) > GOOD_ACCURACY_METRES && !confirmLowAccuracy) {
      setConfirmLowAccuracy(true);
      return;
    }
    setSaving(true);
    setError(null);
    const localId = crypto.randomUUID();
    try {
      await insertLocalBoard({
        localId,
        name: name.trim(),
        notes: notes.trim() || null,
        latitude: location.latitude,
        longitude: location.longitude,
        accuracy: location.accuracy,
        altitude: location.altitude,
        altitudeAccuracy: location.altitudeAccuracy,
        capturedAt: location.capturedAt.toISOString(),
        locationSource: mode,
        photo: photo?.blob ?? null,
        recordedBy: me?.name ?? null,
      });
      onSaved(localId);
    } catch (err) {
      setSaving(false);
      setError(err instanceof Error ? `Could not save on this device: ${err.message}` : "Could not save on this device.");
    }
  };

  const missing = !location
    ? mode === "GPS"
      ? "Waiting for a GPS fix, or enter a Plus Code."
      : "Enter the Plus Code of the spot."
    : !name.trim()
      ? "Give the board a name."
      : null;

  return (
    <div className="mx-auto w-full max-w-3xl space-y-5 p-4 pb-10 lg:grid lg:max-w-6xl lg:grid-cols-2 lg:items-start lg:gap-8 lg:space-y-0 lg:p-8">
      {/* Large screens: where the board is, on the left; what it is, on the right. */}
      <div className="space-y-2.5 lg:sticky lg:top-0">
        <div className="flex rounded-md border border-border p-0.5" role="tablist" aria-label="Location from">
          {(
            [
              ["GPS", "GPS", LocateFixed],
              ["PLUS_CODE", "Plus Code", Hash],
            ] as const
          ).map(([key, label, Icon]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={mode === key}
              onClick={() => {
                setMode(key);
                setConfirmLowAccuracy(false);
              }}
              className={cn(
                "inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded text-sm font-medium transition-colors",
                mode === key ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Icon className="size-4" aria-hidden />
              {label}
            </button>
          ))}
        </div>

        {mode === "GPS" ? (
          <GpsCard state={gps} onRetry={retry} />
        ) : (
          <section className={cn("space-y-3 rounded-xl border bg-card p-4", parsed?.ok ? "border-primary" : "border-foreground/10")}>
            <Field label="Plus Code">
              <Input
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value)}
                placeholder="7J4VGPX2+X2 or GPX2+X2"
                autoCapitalize="characters"
                autoCorrect="off"
                spellCheck={false}
                className="h-11 font-mono text-base tracking-wider"
              />
            </Field>
            {parsed?.ok ? (
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="tabular font-mono">{formatLatLng(parsed.value.latitude, parsed.value.longitude)}</span>
                  <AccuracyBadge accuracy={parsed.value.accuracy} />
                </div>
                <p className="text-xs text-muted-foreground">
                  {parsed.value.code}
                  {parsed.value.recoveredFrom ? ` · short code completed using ${reference?.label}` : ""} · the centre of the code&apos;s
                  square
                </p>
              </div>
            ) : parsed && !parsed.ok ? (
              <p className="text-xs text-destructive">{parsed.error}</p>
            ) : (
              <p className="text-xs text-muted-foreground">
                Works without internet. In Google Maps, press and hold the spot: its Plus Code shows in the place card (e.g. &quot;GPX2+X2
                Thirthahalli&quot;). Type the code; the town name is optional.
              </p>
            )}
          </section>
        )}

        {location && (
          <a
            href={googleMapsUrl(location.latitude, location.longitude)}
            target="_blank"
            rel="noopener"
            className={cn(
              "inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-border bg-background font-medium hover:bg-muted",
              tall,
            )}
          >
            <MapIcon className="size-4" aria-hidden />
            Check in Google Maps
          </a>
        )}
      </div>

      <div className="space-y-5">
        <section className="space-y-3 rounded-xl border border-foreground/10 bg-card p-4">
          <h2 className="text-base font-semibold tracking-tight">Photo (optional)</h2>
          <input
            ref={fileInput}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => {
              void onPhoto(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          {photo ? (
            <div className="space-y-2">
              {/* eslint-disable-next-line @next/next/no-img-element -- a local Blob preview */}
              <img src={photo.url} alt="The board's photo" className="max-h-80 w-full rounded-lg object-cover" />
              <div className="flex gap-2">
                <Button
                  variant="secondary"
                  className={cn("flex-1", tall)}
                  icon={<Camera aria-hidden />}
                  onClick={() => fileInput.current?.click()}
                >
                  Retake
                </Button>
                <Button variant="ghost" className={tall} icon={<X aria-hidden />} onClick={() => setPhoto(null)}>
                  Remove
                </Button>
              </div>
            </div>
          ) : (
            <Button
              variant="secondary"
              className={cn("w-full", tall)}
              icon={<Camera aria-hidden />}
              onClick={() => fileInput.current?.click()}
            >
              Take photo
            </Button>
          )}
          {photoError && <p className="text-xs text-destructive">{photoError}</p>}
        </section>

        <section className="space-y-4 rounded-xl border border-foreground/10 bg-card p-4">
          <h2 className="text-base font-semibold tracking-tight">Details</h2>
          <Field label="Board name" required>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Bus stand junction, facing east"
              maxLength={120}
              className="h-11 text-base"
            />
          </Field>
          <Field label="Notes" hint="Optional.">
            <Textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Size, condition, landowner, rent due…"
              maxLength={2000}
              rows={3}
              className="text-base"
            />
          </Field>
        </section>

        {error && <Alert tone="danger">{error}</Alert>}
        {confirmLowAccuracy && location && (
          <Alert tone="warning">
            The position is only accurate to {metres(location.accuracy)}. Waiting a little in the open, away from walls and trees, usually
            brings it under {GOOD_ACCURACY_METRES} m. Or enter the spot&apos;s Plus Code instead. Tap Save again to save it anyway.
          </Alert>
        )}
        <div className="space-y-2">
          <Button
            className={cn("w-full", tall)}
            icon={<CircleCheck aria-hidden />}
            onClick={save}
            disabled={!location || !name.trim()}
            loading={saving}
          >
            {confirmLowAccuracy ? "Save anyway" : "Save board"}
          </Button>
          <p className="text-center text-xs text-muted-foreground">
            {missing ?? "Saved on this device straight away. It uploads by itself when there is signal."}
          </p>
        </div>
      </div>
    </div>
  );
}

function GpsCard({ state, onRetry }: { state: GpsState; onRetry: () => void }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  if (state.status === "unsupported") {
    return <Alert tone="danger">This browser can&apos;t read the location. Enter the spot&apos;s Plus Code instead.</Alert>;
  }
  if (state.status === "denied") {
    return (
      <Alert tone="danger">
        Location is blocked for this site. Allow it in the browser&apos;s site settings (the icon left of the address), or enter a Plus
        Code.{" "}
        <button type="button" className="font-semibold underline" onClick={onRetry}>
          Try again
        </button>
      </Alert>
    );
  }
  if (state.status === "unavailable") {
    return (
      <Alert tone="danger">
        {state.message}. Turn on Location (GPS) on the phone, or enter a Plus Code.{" "}
        <button type="button" className="font-semibold underline" onClick={onRetry}>
          Try again
        </button>
      </Alert>
    );
  }
  if (state.status !== "fix") {
    const secs = state.status === "searching" ? Math.round((now - state.since) / 1000) : 0;
    return (
      <section className="space-y-2 rounded-xl border border-foreground/10 bg-card p-6 text-center">
        <Satellite className="mx-auto size-6 text-muted-foreground" aria-hidden />
        <div className="font-semibold">Finding satellites{secs ? ` · ${secs}s` : "…"}</div>
        <p className="text-sm text-muted-foreground">
          Stand in the open near the board. Without mobile data the first fix can take a minute or two; it works with no signal at all.
        </p>
      </section>
    );
  }

  const { best, latest } = state;
  const q = fixQuality(best.accuracy);
  const good = q === "excellent" || q === "good";
  const age = Math.max(0, Math.round((now - latest.timestamp) / 1000));
  return (
    <section className={cn("space-y-2 rounded-xl border bg-card p-4", good ? "border-primary" : "border-foreground/10")}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-semibold">
          <LocateFixed className={cn("size-[18px]", good && "text-primary")} aria-hidden />
          {QUALITY_LABEL[q]} GPS fix
        </div>
        <AccuracyBadge accuracy={best.accuracy} />
      </div>
      <div className="tabular font-mono text-[1.05rem]">{formatLatLng(best.latitude, best.longitude)}</div>
      <p className="text-xs text-muted-foreground">
        Plus Code {plusCodeOf(best.latitude, best.longitude)} · altitude {best.altitude !== null ? `${Math.round(best.altitude)} m` : "—"} ·
        now reading {metres(latest.accuracy)}
        {age > 5 ? ` · updated ${age}s ago` : ""}
      </p>
      {!good && <p className="text-xs text-muted-foreground">Still improving. Wait a few seconds for a tighter fix.</p>}
    </section>
  );
}
