"use client";

import { Fragment, memo, useMemo } from "react";

import { kg, pct, type DayModel } from "@/lib/model";
import { TRUCK_COLORS, stopColor } from "@/lib/palette";

const hm = (min: number) => `${Math.floor(min / 60)} h ${min % 60} min`;

export const StopList = memo(function StopList({
  day,
  truck,
  selectedStop,
  onSelect,
  onPickTruck,
}: {
  day: DayModel;
  truck: number;
  selectedStop: string | null;
  onSelect: (id: string | null) => void;
  onPickTruck: (t: number) => void;
}) {
  const groups = useMemo(
    () =>
      day.trucks.map((m) => ({
        m,
        rows: m.stops.map((s) => {
          const boxes = m.day.boxes.filter((b) => b.stopId === s.id);
          return {
            stop: s,
            i: day.stopIndex.get(s.id) ?? 0,
            orders: m.day.orders.filter((o) => o.stopId === s.id).length,
            boxes: boxes.length,
            weight: boxes.reduce((t, b) => t + b.weight, 0),
            overflow: boxes.filter((b) => m.overflowIds.has(b.id)).length,
          };
        }),
      })),
    [day],
  );
  const { routing } = day;
  const km = day.trucks.reduce((s, m) => s + m.route.distanceKm, 0);
  const minutes = day.trucks.every((m) => m.route.durationMin != null) ? day.trucks.reduce((s, m) => s + (m.route.durationMin ?? 0), 0) : null;
  const multi = day.trucks.length > 1;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="border-b border-rule px-3 py-2 text-xs text-ink-2">
        <p className="font-mono">
          {multi ? `${day.trucks.length} trucks · ` : ""}
          {(Math.round(km * 10) / 10).toLocaleString("en-US")} km{routing.source === "approximate" ? " straight-line" : ""}
          {minutes != null ? ` · ${hm(minutes)} driving` : ""}
          {` · ${day.stops.length} stops · ${day.day.orders.length} orders`}
        </p>
        {routing.note ? (
          <p className="mt-1 text-warn">{routing.note}</p>
        ) : (
          <p className="mt-1 text-ink-3">{routing.source === "cache" ? "openrouteservice, cached" : "openrouteservice, driving-hgv"}</p>
        )}
      </div>
      <ol className="min-h-0 flex-1 divide-y divide-rule overflow-y-auto">
        {groups.map(({ m, rows }) => (
          <Fragment key={m.truck}>
            {multi ? (
              <li>
                <button
                  type="button"
                  onClick={() => onPickTruck(m.truck)}
                  aria-pressed={truck === m.truck}
                  className={`flex min-h-11 w-full items-center gap-3 px-3 py-2 text-left text-xs ${truck === m.truck ? "bg-paper-3" : "bg-paper-2 hover:bg-paper-3"}`}
                >
                  <span className="h-1 w-5 shrink-0" style={{ background: TRUCK_COLORS[m.truck] }} aria-hidden="true" />
                  <span className="whitespace-nowrap font-mono uppercase tracking-[0.06em] text-ink">Truck {m.truck + 1}</span>
                  <span className="ml-auto font-mono text-ink-3">
                    {m.route.distanceKm.toLocaleString("en-US")} km
                    {m.route.durationMin != null ? ` · ${hm(m.route.durationMin)}` : ""} · {pct(m.plan.volumeUtil)} cube
                  </span>
                </button>
              </li>
            ) : null}
            <li className="flex min-h-11 items-center gap-3 px-3 py-2 text-sm text-ink-2">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center border border-ink font-mono text-[10px]">DC</span>
              <span className="truncate">{day.day.depot.label}</span>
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
                        {r.overflow ? <span className="text-warn"> · {r.overflow} not loaded</span> : null}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </Fragment>
        ))}
      </ol>
    </div>
  );
});
