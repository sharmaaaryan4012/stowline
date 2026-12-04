"use client";

import { memo, useMemo } from "react";

import { kg, type Model } from "@/lib/model";
import { stopColor } from "@/lib/palette";

export const StopList = memo(function StopList({
  model,
  selectedStop,
  onSelect,
}: {
  model: Model;
  selectedStop: string | null;
  onSelect: (id: string | null) => void;
}) {
  const rows = useMemo(
    () =>
      model.stops.map((s, i) => {
        const boxes = model.day.boxes.filter((b) => b.stopId === s.id);
        return {
          stop: s,
          i,
          orders: model.day.orders.filter((o) => o.stopId === s.id).length,
          boxes: boxes.length,
          weight: boxes.reduce((t, b) => t + b.weight, 0),
          overflow: boxes.filter((b) => model.overflowIds.has(b.id)).length,
        };
      }),
    [model],
  );
  const { route } = model;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="border-b border-rule px-3 py-2 text-xs text-ink-2">
        <p className="font-mono">
          {route.distanceKm.toLocaleString("en-US")} km{route.source === "approximate" ? " straight-line" : ""}
          {route.durationMin != null ? ` · ${Math.floor(route.durationMin / 60)} h ${route.durationMin % 60} min driving` : ""}
          {` · ${model.stops.length} stops · ${model.day.orders.length} orders`}
        </p>
        {route.note ? <p className="mt-1 text-warn">{route.note}</p> : <p className="mt-1 text-ink-3">{route.source === "cache" ? "openrouteservice, cached" : "openrouteservice, driving-hgv"}</p>}
      </div>
      <ol className="min-h-0 flex-1 divide-y divide-rule overflow-y-auto">
        <li className="flex min-h-11 items-center gap-3 px-3 py-2 text-sm text-ink-2">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center border border-ink font-mono text-[10px]">DC</span>
          <span className="truncate">{model.day.depot.label}</span>
          <span className="ml-auto font-mono text-xs text-ink-3">start</span>
        </li>
        {rows.map((r) => {
          const active = selectedStop === r.stop.id;
          return (
            <li key={r.stop.id}>
              <button
                type="button"
                onClick={() => onSelect(r.stop.id)}
                aria-pressed={active}
                className={`flex min-h-11 w-full items-center gap-3 px-3 py-2 text-left text-sm ${active ? "bg-paper-3" : "hover:bg-paper-2"}`}
              >
                <span className="flex h-6 w-6 shrink-0 items-center justify-center font-mono text-[11px] text-paper" style={{ background: stopColor(r.i) }}>
                  {r.i + 1}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{r.stop.label}</span>
                  <span className="block font-mono text-[11px] text-ink-3">
                    {r.orders} orders · {r.boxes} boxes · {kg(r.weight)}
                    {r.overflow ? <span className="text-warn"> · {r.overflow} to trailer 2</span> : null}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
});
