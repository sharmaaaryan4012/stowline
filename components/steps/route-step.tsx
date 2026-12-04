"use client";

import dynamic from "next/dynamic";

import type { DayModel } from "@/lib/model";
import { TRUCK_COLORS } from "@/lib/palette";

import { hm, StepHead } from "../flow-ui";
import { Skeleton } from "../panel";
import { StopList } from "../stop-list";

const RouteMap = dynamic(() => import("../route-map").then((m) => m.RouteMap), {
  ssr: false,
  loading: () => <Skeleton className="h-full w-full" label="Loading map" />,
});

export function RouteStep({
  day,
  truck,
  selectedStop,
  onSelectStop,
  onPickTruck,
  onNext,
}: {
  day: DayModel | null;
  truck: number;
  selectedStop: string | null;
  onSelectStop: (id: string | null) => void;
  onPickTruck: (t: number) => void;
  onNext: () => void;
}) {
  const multi = (day?.trucks.length ?? 0) > 1;
  const routing = day?.routing;
  const km = day ? day.trucks.reduce((s, m) => s + m.route.distanceKm, 0) : 0;
  const minutes = day && day.trucks.every((m) => m.route.durationMin != null) ? day.trucks.reduce((s, m) => s + (m.route.durationMin ?? 0), 0) : null;
  const source = routing?.source === "approximate" ? "estimate" : "openrouteservice";

  const lead = !day
    ? "Planning the route"
    : routing?.note
      ? routing.note
      : multi
        ? "Stops split between two 53 ft trucks and ordered for each by openrouteservice."
        : "Stops ordered for a 53 ft truck by openrouteservice.";

  return (
    <div className="flex flex-col lg:h-[calc(100dvh-101px-env(safe-area-inset-top))] lg:min-h-[560px]">
      <StepHead title="Route" lead={<span className={routing?.note ? "text-warn" : undefined}>{lead}</span>} next="Next: Cargo" onNext={day ? onNext : undefined} />

      {day ? (
        <dl className="mb-3 flex flex-wrap gap-x-6 gap-y-1">
          {[
            ["Distance", `${Math.round(km).toLocaleString("en-US")} km`],
            ...(minutes != null ? [["Drive time", hm(minutes)]] : []),
            ["Stops", String(day.stops.length)],
            ["Orders", String(day.day.orders.length)],
            ...(multi ? [["Trucks", "2"]] : []),
            ["Routing", source],
          ].map(([k, v]) => (
            <div key={k} className="flex items-baseline gap-1.5">
              <dt className="text-xs text-ink-3">{k}</dt>
              <dd className="font-mono text-sm text-ink">{v}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <div className="mb-3 h-5 w-72 max-w-full skeleton" />
      )}

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 pb-3 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="relative h-[58dvh] min-h-[280px] border border-rule lg:h-auto">
          {day ? <RouteMap model={day} truck={truck} selectedStop={selectedStop} onSelect={onSelectStop} /> : <Skeleton className="h-full w-full" label="Planning route" />}
          {multi ? (
            <div className="pointer-events-none absolute bottom-2 left-2 flex gap-3 bg-paper/90 px-2 py-1 font-mono text-[11px] text-ink-2">
              {day!.trucks.map((m) => (
                <span key={m.truck} className="inline-flex items-center gap-1.5">
                  <span className="h-0.5 w-4" style={{ background: TRUCK_COLORS[m.truck] }} aria-hidden="true" />
                  Truck {m.truck + 1}
                </span>
              ))}
            </div>
          ) : null}
        </div>
        <section aria-label="Stops in delivery order" className="flex min-h-0 flex-col border border-rule">
          <h2 className="border-b border-rule bg-paper-2 px-3 py-2 font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-ink-2">Delivery order</h2>
          {day ? (
            <StopList day={day} truck={truck} selectedStop={selectedStop} onSelect={onSelectStop} onPickTruck={onPickTruck} />
          ) : (
            <div className="space-y-2 p-3">
              {Array.from({ length: 7 }, (_, i) => (
                <Skeleton key={i} className="h-11 w-full" />
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
