"use client";

// Leaflet touches `window` on import, so this file is only loaded through next/dynamic with ssr: false.
import "leaflet/dist/leaflet.css";
import { latLngBounds } from "leaflet";
import { useEffect } from "react";
import { CircleMarker, MapContainer, TileLayer, useMap, ZoomControl } from "react-leaflet";
import { isWaiting, LocalBoard } from "../_lib/db";

/** India, for a device with no boards yet. */
const DEFAULT_CENTER: [number, number] = [20.5937, 78.9629];

function Fit({ boards, fitKey }: { boards: LocalBoard[]; fitKey: number }) {
  const map = useMap();
  const ids = boards.map((b) => b.localId).join(",");
  useEffect(() => {
    if (!boards.length) return;
    if (boards.length === 1) map.setView([boards[0].latitude, boards[0].longitude], 16);
    else map.fitBounds(latLngBounds(boards.map((b) => [b.latitude, b.longitude])), { padding: [40, 40], maxZoom: 16 });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-fit when the set of boards changes or on request
  }, [ids, fitKey, map]);
  return null;
}

/** Flies to the board picked in the list beside the map (large screens). */
function FlyTo({ board }: { board: LocalBoard | null }) {
  const map = useMap();
  useEffect(() => {
    if (board) map.flyTo([board.latitude, board.longitude], Math.max(map.getZoom(), 16), { duration: 0.6 });
  }, [board, map]);
  return null;
}

/**
 * Every board as on the portal's map: active solid, removed hollow and dashed, and (only here) boards still waiting to
 * upload as a ring. OpenStreetMap tiles viewed once with a signal are kept by the app for offline use; elsewhere the
 * pins still show on a plain background, since they come from this device.
 */
export default function MapCanvas({
  boards,
  fitKey,
  onSelect,
  focus = null,
}: {
  boards: LocalBoard[];
  fitKey: number;
  onSelect: (b: LocalBoard) => void;
  focus?: LocalBoard | null;
}) {
  return (
    <MapContainer zoomControl={false} center={DEFAULT_CENTER} zoom={5} scrollWheelZoom className="z-0 size-full bg-muted">
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        maxZoom={19}
      />
      {/* Bottom right: the legend and the show-all button hold the top corners. */}
      <ZoomControl position="bottomright" />
      <Fit boards={boards} fitKey={fitKey} />
      <FlyTo board={focus} />
      {boards.map((b) => {
        const removed = b.status === "REMOVED";
        const waiting = isWaiting(b);
        return (
          <CircleMarker
            // Leaflet applies a class only when it creates the marker (react-leaflet's pathOptions go through setStyle,
            // which ignores className), so it is passed directly, and the key changes with the state to re-create it.
            key={`${b.localId}-${b.status}-${waiting}`}
            className={
              removed
                ? "fill-background stroke-muted-foreground"
                : waiting
                  ? "fill-background stroke-primary"
                  : "fill-primary stroke-background"
            }
            center={[b.latitude, b.longitude]}
            radius={10}
            eventHandlers={{ click: () => onSelect(b) }}
            pathOptions={{
              // Colours come from the theme through the className above (SVG attributes can't read CSS variables).
              weight: waiting ? 3 : 2,
              fillOpacity: removed || waiting ? 0.9 : 0.95,
              dashArray: removed ? "3 3" : undefined,
            }}
          />
        );
      })}
    </MapContainer>
  );
}
