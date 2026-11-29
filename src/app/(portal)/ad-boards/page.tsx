"use client";

import { List, Map as MapIcon } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { PageHeader } from "@/components/ui";
import { cn } from "@/lib/utils";
import { useCan } from "@/providers/auth";
import { BoardDetails } from "./board-details";
import { ListView } from "./list-view";
import { MapView } from "./map-view";

type View = "map" | "list";

export default function AdBoardsPage() {
  const manage = useCan()("adboards.manage");
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const view: View = params.get("view") === "list" ? "list" : "map";
  const [open, setOpen] = useState<string | null>(null);

  const setView = (v: View) => router.replace(v === "list" ? `${pathname}?view=list` : pathname, { scroll: false });

  return (
    <>
      <PageHeader
        title="Ad boards"
        description="Boards recorded on site with the field app, with their exact GPS position and a photo."
        actions={
          <div className="inline-flex rounded-md border border-border p-0.5" role="group" aria-label="View">
            {(
              [
                ["map", "Map", MapIcon],
                ["list", "List", List],
              ] as const
            ).map(([v, label, Icon]) => (
              <button
                key={v}
                type="button"
                aria-pressed={view === v}
                onClick={() => setView(v)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-sm font-medium transition-colors",
                  view === v ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Icon className="size-4" aria-hidden />
                {label}
              </button>
            ))}
          </div>
        }
      />

      {view === "map" ? <MapView onOpen={setOpen} /> : <ListView onOpen={setOpen} />}

      {open && <BoardDetails id={open} manage={manage} onClose={() => setOpen(null)} />}
    </>
  );
}
