/**
 * Plus Codes (Open Location Codes), the codes Google Maps shows for every place, e.g. "7J4VGPX2+X2" or the short
 * "GPX2+X2 Thirthahalli". Pure arithmetic, so they work with no internet: a full code turns into coordinates anywhere,
 * a short code needs a reference point within ~40 km (the phone's GPS, the last board recorded, or the area's default).
 *
 * A direct port of Google's reference implementation (github.com/google/open-location-code, Apache-2.0), checked
 * against its published test data in field_app/tests/pluscode.test.mts. Keep this file identical to
 * field_app/src/lib/pluscode.ts (the same code runs in the app and in /field).
 */

const SEPARATOR = '+';
const SEPARATOR_POSITION = 8;
const PADDING = '0';
const ALPHABET = '23456789CFGHJMPQRVWX';
const BASE = ALPHABET.length;
const LAT_MAX = 90;
const LNG_MAX = 180;
const MAX_DIGITS = 15;
const PAIR_CODE_LENGTH = 10;
const PAIR_FIRST_PLACE_VALUE = BASE ** (PAIR_CODE_LENGTH / 2 - 1);
const PAIR_PRECISION = BASE ** 3;
const GRID_CODE_LENGTH = MAX_DIGITS - PAIR_CODE_LENGTH;
const GRID_COLUMNS = 4;
const GRID_ROWS = 5;
const GRID_LAT_FIRST_PLACE_VALUE = GRID_ROWS ** (GRID_CODE_LENGTH - 1);
const GRID_LNG_FIRST_PLACE_VALUE = GRID_COLUMNS ** (GRID_CODE_LENGTH - 1);
const FINAL_LAT_PRECISION = PAIR_PRECISION * GRID_ROWS ** (MAX_DIGITS - PAIR_CODE_LENGTH);
const FINAL_LNG_PRECISION = PAIR_PRECISION * GRID_COLUMNS ** (MAX_DIGITS - PAIR_CODE_LENGTH);

export interface CodeArea {
  latitudeLo: number;
  longitudeLo: number;
  latitudeHi: number;
  longitudeHi: number;
  codeLength: number;
  latitudeCenter: number;
  longitudeCenter: number;
}

const area = (latLo: number, lngLo: number, latHi: number, lngHi: number, codeLength: number): CodeArea => ({
  latitudeLo: latLo,
  longitudeLo: lngLo,
  latitudeHi: latHi,
  longitudeHi: lngHi,
  codeLength,
  latitudeCenter: Math.min(latLo + (latHi - latLo) / 2, LAT_MAX),
  longitudeCenter: Math.min(lngLo + (lngHi - lngLo) / 2, LNG_MAX),
});

export function isValid(code: string): boolean {
  if (!code || typeof code !== 'string') return false;
  const sep = code.indexOf(SEPARATOR);
  if (sep === -1 || sep !== code.lastIndexOf(SEPARATOR) || code.length === 1) return false;
  if (sep > SEPARATOR_POSITION || sep % 2 === 1) return false;
  if (code.includes(PADDING)) {
    if (sep < SEPARATOR_POSITION || code.indexOf(PADDING) === 0) return false;
    const pads = code.match(/0+/g)!;
    if (pads.length > 1 || pads[0].length % 2 === 1 || pads[0].length > SEPARATOR_POSITION - 2) return false;
    if (code.charAt(code.length - 1) !== SEPARATOR) return false;
  }
  if (code.length - sep - 1 === 1) return false;
  const digits = code.replace(/\++/, '').replace(/0+/, '');
  for (const ch of digits) if (ch !== SEPARATOR && !ALPHABET.includes(ch.toUpperCase())) return false;
  return true;
}

export const isShort = (code: string) => isValid(code) && code.indexOf(SEPARATOR) >= 0 && code.indexOf(SEPARATOR) < SEPARATOR_POSITION;

export function isFull(code: string): boolean {
  if (!isValid(code) || isShort(code)) return false;
  if (ALPHABET.indexOf(code.charAt(0).toUpperCase()) * BASE >= LAT_MAX * 2) return false;
  if (code.length > 1 && ALPHABET.indexOf(code.charAt(1).toUpperCase()) * BASE >= LNG_MAX * 2) return false;
  return true;
}

/** Degrees as the integers the codes are built from (exported for the reference tests). */
export function locationToIntegers(latitude: number, longitude: number): [number, number] {
  // Rounded to 6 decimals before flooring, so 40.6 × 2.5e7 (= 1014999999.9999999 in floating point) lands on
  // 1015000000, the cell the point is really in.
  const toInt = (v: number) => Math.floor(Math.round(v * 1e6) / 1e6);
  let lat = toInt(latitude * FINAL_LAT_PRECISION) + LAT_MAX * FINAL_LAT_PRECISION;
  if (lat < 0) lat = 0;
  else if (lat >= 2 * LAT_MAX * FINAL_LAT_PRECISION) lat = 2 * LAT_MAX * FINAL_LAT_PRECISION - 1;
  let lng = toInt(longitude * FINAL_LNG_PRECISION) + LNG_MAX * FINAL_LNG_PRECISION;
  const span = 2 * LNG_MAX * FINAL_LNG_PRECISION;
  if (lng < 0) lng = (lng % span) + span;
  else if (lng >= span) lng = lng % span;
  return [lat, lng];
}

export function encodeIntegers(latInt: number, lngInt: number, codeLength = PAIR_CODE_LENGTH): string {
  if (codeLength < 2 || (codeLength < PAIR_CODE_LENGTH && codeLength % 2 === 1)) throw new Error('Invalid Plus Code length');
  codeLength = Math.min(codeLength, MAX_DIGITS);
  let lat = latInt;
  let lng = lngInt;
  const code: string[] = new Array(MAX_DIGITS + 1);
  code[SEPARATOR_POSITION] = SEPARATOR;
  if (codeLength > PAIR_CODE_LENGTH) {
    for (let i = MAX_DIGITS - PAIR_CODE_LENGTH; i >= 1; i--) {
      code[SEPARATOR_POSITION + 2 + i] = ALPHABET.charAt((lat % GRID_ROWS) * GRID_COLUMNS + (lng % GRID_COLUMNS));
      lat = Math.floor(lat / GRID_ROWS);
      lng = Math.floor(lng / GRID_COLUMNS);
    }
  } else {
    lat = Math.floor(lat / GRID_ROWS ** GRID_CODE_LENGTH);
    lng = Math.floor(lng / GRID_COLUMNS ** GRID_CODE_LENGTH);
  }
  code[SEPARATOR_POSITION + 1] = ALPHABET.charAt(lat % BASE);
  code[SEPARATOR_POSITION + 2] = ALPHABET.charAt(lng % BASE);
  lat = Math.floor(lat / BASE);
  lng = Math.floor(lng / BASE);
  for (let i = PAIR_CODE_LENGTH / 2 + 1; i >= 0; i -= 2) {
    code[i] = ALPHABET.charAt(lat % BASE);
    code[i + 1] = ALPHABET.charAt(lng % BASE);
    lat = Math.floor(lat / BASE);
    lng = Math.floor(lng / BASE);
  }
  if (codeLength >= SEPARATOR_POSITION) return code.slice(0, codeLength + 1).join('');
  return code.slice(0, codeLength).join('') + PADDING.repeat(SEPARATOR_POSITION - codeLength) + SEPARATOR;
}

/** The code of a point. 10 digits (a ~14 m square) is what Google Maps shows; 11 narrows it to ~3 m. */
export const encode = (latitude: number, longitude: number, codeLength = PAIR_CODE_LENGTH) =>
  encodeIntegers(...locationToIntegers(latitude, longitude), codeLength);

/** The area a full code stands for. */
export function decode(code: string): CodeArea {
  if (!isFull(code)) throw new Error(`Not a full Plus Code: ${code}`);
  const digits = code.replace(SEPARATOR, '').replace(/0/g, '').toUpperCase();
  let normalLat = -LAT_MAX * PAIR_PRECISION;
  let normalLng = -LNG_MAX * PAIR_PRECISION;
  let gridLat = 0;
  let gridLng = 0;
  let n = Math.min(digits.length, PAIR_CODE_LENGTH);
  let pv = PAIR_FIRST_PLACE_VALUE;
  for (let i = 0; i < n; i += 2) {
    normalLat += ALPHABET.indexOf(digits.charAt(i)) * pv;
    normalLng += ALPHABET.indexOf(digits.charAt(i + 1)) * pv;
    if (i < n - 2) pv /= BASE;
  }
  let latPrecision = pv / PAIR_PRECISION;
  let lngPrecision = pv / PAIR_PRECISION;
  if (digits.length > PAIR_CODE_LENGTH) {
    let rowPv = GRID_LAT_FIRST_PLACE_VALUE;
    let colPv = GRID_LNG_FIRST_PLACE_VALUE;
    n = Math.min(digits.length, MAX_DIGITS);
    for (let i = PAIR_CODE_LENGTH; i < n; i++) {
      const value = ALPHABET.indexOf(digits.charAt(i));
      gridLat += Math.floor(value / GRID_COLUMNS) * rowPv;
      gridLng += (value % GRID_COLUMNS) * colPv;
      if (i < n - 1) {
        rowPv /= GRID_ROWS;
        colPv /= GRID_COLUMNS;
      }
    }
    latPrecision = rowPv / FINAL_LAT_PRECISION;
    lngPrecision = colPv / FINAL_LNG_PRECISION;
  }
  const lat = normalLat / PAIR_PRECISION + gridLat / FINAL_LAT_PRECISION;
  const lng = normalLng / PAIR_PRECISION + gridLng / FINAL_LNG_PRECISION;
  const r = (v: number) => Math.round(v * 1e14) / 1e14;
  return area(r(lat), r(lng), r(lat + latPrecision), r(lng + lngPrecision), Math.min(digits.length, MAX_DIGITS));
}

const clipLatitude = (lat: number) => Math.min(LAT_MAX, Math.max(-LAT_MAX, lat));
function normalizeLongitude(lng: number) {
  let l = lng;
  while (l < -LNG_MAX) l += 360;
  while (l >= LNG_MAX) l -= 360;
  return l;
}

/** The full code nearest the reference point that ends in this short code (e.g. "GPX2+X2" near Thirthahalli). */
export function recoverNearest(shortCode: string, referenceLatitude: number, referenceLongitude: number): string {
  if (!isShort(shortCode)) {
    if (isFull(shortCode)) return shortCode.toUpperCase();
    throw new Error(`Not a valid Plus Code: ${shortCode}`);
  }
  const refLat = clipLatitude(referenceLatitude);
  const refLng = normalizeLongitude(referenceLongitude);
  const code = shortCode.toUpperCase();
  const paddingLength = SEPARATOR_POSITION - code.indexOf(SEPARATOR);
  const resolution = 20 ** (2 - paddingLength / 2);
  const half = resolution / 2;
  const a = decode(encode(refLat, refLng).substring(0, paddingLength) + code);
  let lat = a.latitudeCenter;
  let lng = a.longitudeCenter;
  if (refLat + half < lat && lat - resolution >= -LAT_MAX) lat -= resolution;
  else if (refLat - half > lat && lat + resolution <= LAT_MAX) lat += resolution;
  if (refLng + half < lng) lng -= resolution;
  else if (refLng - half > lng) lng += resolution;
  return encode(lat, lng, a.codeLength);
}

// ---------- For the app ----------

export interface ParsedPlusCode {
  /** The full code, e.g. "7J4VGPX2+X2". */
  code: string;
  latitude: number;
  longitude: number;
  /** Radius in metres that covers the code's whole square (half its diagonal): ~10 m for a 10-digit code. */
  accuracy: number;
  /** Set when a short code was completed from a reference point. */
  recoveredFrom: string | null;
}

/**
 * What a person types or pastes: a full code ("7J4VGPX2+X2"), or a short one as Google Maps shows it
 * ("GPX2+X2 Thirthahalli, Karnataka"). The town name can't be looked up offline, so a short code is completed from
 * the reference point instead, which must be within ~40 km. Returns an error message for anything unusable.
 */
export function parsePlusCode(
  input: string,
  reference: { latitude: number; longitude: number } | null,
): { ok: true; value: ParsedPlusCode } | { ok: false; error: string } {
  const token = input
    .trim()
    .split(/[\s,]+/)
    .find((t) => t.includes(SEPARATOR));
  if (!token) return { ok: false, error: 'Enter a Plus Code, e.g. 7J4VGPX2+X2 or GPX2+X2' };
  const raw = token.toUpperCase();
  if (!isValid(raw)) return { ok: false, error: `"${token}" is not a Plus Code. Check the letters and the + sign.` };
  let full = raw;
  if (isShort(raw)) {
    if (!reference) {
      return { ok: false, error: 'This is a short code. Enter the full code (8 characters before the +), or wait for a GPS fix.' };
    }
    full = recoverNearest(raw, reference.latitude, reference.longitude);
  } else if (!isFull(raw)) {
    return { ok: false, error: `"${token}" is not a valid Plus Code.` };
  }
  const a = decode(full);
  const heightM = (a.latitudeHi - a.latitudeLo) * 111_320;
  const widthM = (a.longitudeHi - a.longitudeLo) * 111_320 * Math.cos((a.latitudeCenter * Math.PI) / 180);
  return {
    ok: true,
    value: {
      code: full,
      latitude: a.latitudeCenter,
      longitude: a.longitudeCenter,
      accuracy: Math.round((Math.hypot(heightM, widthM) / 2) * 10) / 10,
      recoveredFrom: full === raw ? null : raw,
    },
  };
}
