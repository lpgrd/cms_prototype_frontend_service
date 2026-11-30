import { encode } from "@/lib/pluscode";

/**
 * Coordinates as GPS gives them: WGS84 decimal degrees, the system Google Maps and every phone use. The same helpers
 * as the field app (field_app/src/lib/geo.ts).
 */

export interface Fix {
  latitude: number;
  longitude: number;
  /** Radius in metres the device is ~68% sure of. */
  accuracy: number | null;
  altitude: number | null;
  altitudeAccuracy: number | null;
  /** When the fix was taken, ms since epoch. */
  timestamp: number;
}

export const formatCoord = (value: number) => value.toFixed(7);
export const formatLatLng = (lat: number, lng: number) => `${formatCoord(lat)}, ${formatCoord(lng)}`;

/** 11°01'00.6"N 76°57'21.0"E */
export function formatDms(lat: number, lng: number) {
  const part = (value: number, pos: string, neg: string) => {
    const abs = Math.abs(value);
    let d = Math.floor(abs);
    let m = Math.floor((abs - d) * 60);
    let s = Math.round(((abs - d) * 60 - m) * 60 * 10) / 10;
    if (s >= 60) {
      s = 0;
      m += 1;
    }
    if (m >= 60) {
      m = 0;
      d += 1;
    }
    return `${d}°${String(m).padStart(2, "0")}'${s.toFixed(1).padStart(4, "0")}"${value >= 0 ? pos : neg}`;
  };
  return `${part(lat, "N", "S")} ${part(lng, "E", "W")}`;
}

/** The point's Plus Code as Google Maps shows it, e.g. "7J4VGPX2+X2". Works offline. */
export const plusCodeOf = (lat: number, lng: number) => encode(lat, lng);

/** Opens the exact point in Google Maps (the app if installed). No API key involved. */
export const googleMapsUrl = (lat: number, lng: number) =>
  `https://www.google.com/maps/search/?api=1&query=${formatCoord(lat)},${formatCoord(lng)}`;

export const googleDirectionsUrl = (lat: number, lng: number) =>
  `https://www.google.com/maps/dir/?api=1&destination=${formatCoord(lat)},${formatCoord(lng)}`;

export type FixQuality = "excellent" | "good" | "fair" | "poor" | "unknown";

export function fixQuality(accuracy: number | null | undefined): FixQuality {
  if (accuracy === null || accuracy === undefined) return "unknown";
  if (accuracy <= 5) return "excellent";
  if (accuracy <= 10) return "good";
  if (accuracy <= 25) return "fair";
  return "poor";
}

export const QUALITY_LABEL: Record<FixQuality, string> = {
  excellent: "Excellent",
  good: "Good",
  fair: "Fair",
  poor: "Poor",
  unknown: "Unknown",
};

/** Above this the record screen asks before saving a GPS fix. */
export const GOOD_ACCURACY_METRES = 15;

export const metres = (value: number | null | undefined) =>
  value === null || value === undefined ? "—" : `±${value < 10 ? value.toFixed(1) : Math.round(value)} m`;
