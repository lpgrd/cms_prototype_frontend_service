"use client";

// Leaflet touches `window` on import, so this file is only ever loaded through next/dynamic with ssr: false.
import "leaflet/dist/leaflet.css";
import { latLngBounds } from "leaflet";
import { ExternalLink } from "lucide-react";
import { useEffect } from "react";
import { CircleMarker, MapContainer, Popup, TileLayer, useMap } from "react-leaflet";
import { metres, storeDateTime } from "@/lib/format";
import type { AdBoardPin } from "@/lib/types";

/** Zoom used when there is a single board to show. */
const SINGLE_BOARD_ZOOM = 16;

function FitToBoards({ boards }: { boards: AdBoardPin[] }) {
  const map = useMap();
  // Re-fit only when the set of boards changes, not on every refetch of the same data.
  const key = boards.map((b) => b.id).join(",");
  useEffect(() => {
    if (!boards.length) return;
    if (boards.length === 1) map.setView([boards[0].latitude, boards[0].longitude], SINGLE_BOARD_ZOOM);
    else map.fitBounds(latLngBounds(boards.map((b) => [b.latitude, b.longitude])), { padding: [40, 40], maxZoom: SINGLE_BOARD_ZOOM });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the board ids
  }, [key, map]);
  return null;
}

/**
 * Every recorded board on an OpenStreetMap map. Active boards are solid gold pins; removed ones are hollow and dashed,
 * so status never depends on colour alone. Clicking a pin opens a summary with a link to Google Maps.
 */
export default function BoardMap({ boards, onOpen }: { boards: AdBoardPin[]; onOpen: (id: string) => void }) {
  const first = boards[0];
  return (
    <MapContainer
      center={first ? [first.latitude, first.longitude] : [11.0168, 76.9558]}
      zoom={first ? SINGLE_BOARD_ZOOM : 7}
      scrollWheelZoom
      className="z-0 h-[65dvh] min-h-80 w-full rounded-lg"
    >
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        maxZoom={19}
      />
      <FitToBoards boards={boards} />
      {boards.map((b) => {
        const removed = b.status === "REMOVED";
        return (
          <CircleMarker
            // Leaflet applies a class only when it creates the marker (react-leaflet's pathOptions go through setStyle,
            // which ignores className), so it is passed directly, and the key changes with the status to re-create it.
            key={`${b.id}-${b.status}`}
            className={removed ? "fill-background stroke-muted-foreground" : "fill-primary stroke-background"}
            center={[b.latitude, b.longitude]}
            radius={9}
            pathOptions={{
              // Colours come from the theme through the className above (SVG attributes can't read CSS variables).
              weight: 2,
              fillOpacity: removed ? 0.6 : 0.95,
              dashArray: removed ? "3 3" : undefined,
            }}
          >
            <Popup>
              <div className="w-56 space-y-2 text-sm">
                {b.hasPhoto && (
                  // eslint-disable-next-line @next/next/no-img-element -- authenticated API image, nothing to optimise
                  <img
                    src={`/api/ad-boards/${b.id}/photo`}
                    alt={`Photo of ${b.name}`}
                    loading="lazy"
                    className="aspect-4/3 w-full rounded-md object-cover"
                  />
                )}
                <div>
                  <div className="font-semibold text-foreground">{b.name}</div>
                  <div className="text-xs text-muted-foreground">
                    {b.reference}
                    {removed && " · Removed"} · {metres(b.accuracy)}
                  </div>
                  <div className="text-xs text-muted-foreground">Recorded {storeDateTime(b.capturedAt)}</div>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <a
                    href={b.googleMapsUrl}
                    target="_blank"
                    rel="noopener"
                    className="inline-flex items-center gap-1 font-medium text-primary underline-offset-2 hover:underline"
                  >
                    Open in Google Maps
                    <ExternalLink className="size-3.5" aria-hidden />
                  </a>
                  <button
                    type="button"
                    onClick={() => onOpen(b.id)}
                    className="font-medium text-foreground underline-offset-2 hover:underline"
                  >
                    Details
                  </button>
                </div>
              </div>
            </Popup>
          </CircleMarker>
        );
      })}
    </MapContainer>
  );
}
