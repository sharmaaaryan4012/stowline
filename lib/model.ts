import { CATALOG } from "./data/catalog";
import type { Place } from "./data/locations";
import { packTrailer, type LoadPlan } from "./packing/pack";
import { LB_PER_KG } from "./packing/trailer";
import type { Box, Day, RoutePlan, TruckRoute } from "./types";

/** One truck's share of the day: its stops, its route and its load plan. The per-trailer views take this. */
export interface Model {
  /** 0-based truck number */
  truck: number;
  truckCount: number;
  /** the day, cut down to this truck's stops, orders and boxes */
  day: Day;
  route: TruckRoute & Pick<RoutePlan, "source" | "note">;
  plan: LoadPlan;
  /** this truck's stops in delivery order */
  stops: Place[];
  /** stop number across the whole day (truck 1's stops first), for labels and colours */
  stopIndex: Map<string, number>;
  boxById: Map<string, Box>;
  overflowIds: Set<string>;
}

/** The whole day: every truck. */
export interface DayModel {
  day: Day;
  routing: RoutePlan;
  trucks: Model[];
  /** every stop in truck order, then delivery order */
  stops: Place[];
  stopIndex: Map<string, number>;
  truckOf: Map<string, number>;
}

export function buildModel(day: Day, routing: RoutePlan): DayModel {
  const byId = new Map(day.stops.map((s) => [s.id, s]));
  const groups = routing.trucks.map((t) => t.order.map((id) => byId.get(id)).filter((s): s is Place => Boolean(s)));
  if (!groups.length) groups.push([]);
  // Any stop the routes somehow missed goes last on the last truck rather than vanishing.
  const seen = new Set(groups.flat().map((s) => s.id));
  for (const s of day.stops) if (!seen.has(s.id)) groups[groups.length - 1].push(s);

  const stops = groups.flat();
  const stopIndex = new Map(stops.map((s, i) => [s.id, i]));
  const truckOf = new Map(groups.flatMap((g, ti) => g.map((s) => [s.id, ti] as const)));
  const boxById = new Map(day.boxes.map((b) => [b.id, b]));

  const trucks = groups.map((g, ti): Model => {
    const ids = new Set(g.map((s) => s.id));
    const boxes = day.boxes.filter((b) => ids.has(b.stopId));
    const t0 = performance.now();
    const plan = packTrailer(boxes, g.map((s) => s.id));
    // Visible in the browser's performance timeline as "stowline:pack".
    performance.measure?.("stowline:pack", { start: t0, end: performance.now(), detail: { seed: day.seed, truck: ti + 1 } });
    const r = routing.trucks[ti] ?? { order: g.map((s) => s.id), geometry: [], distanceKm: 0, durationMin: null };
    return {
      truck: ti,
      truckCount: groups.length,
      day: { ...day, stops: g, boxes, orders: day.orders.filter((o) => ids.has(o.stopId)) },
      route: { ...r, order: g.map((s) => s.id), source: routing.source, note: routing.note },
      plan,
      stops: g,
      stopIndex,
      boxById,
      overflowIds: new Set(plan.overflow.map((o) => o.boxId)),
    };
  });

  return { day, routing, trucks, stops, stopIndex, truckOf };
}

export const pct = (v: number) => `${(v * 100).toFixed(v < 0.1 ? 1 : 0)}%`;
export const kg = (v: number) => `${Math.round(v).toLocaleString("en-US")} kg`;
export const lb = (v: number) => `${Math.round(v * LB_PER_KG).toLocaleString("en-US")} lb`;
export const ftIn = (inches: number) => {
  const ft = Math.floor(inches / 12);
  const i = Math.round(inches - ft * 12);
  return i === 12 ? `${ft + 1} ft 0 in` : `${ft} ft ${i} in`;
};
export const cartonLabel = (b: Box) => CATALOG[b.code].label;
