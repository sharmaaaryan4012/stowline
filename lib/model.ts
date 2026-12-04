import { CATALOG } from "./data/catalog";
import type { Place } from "./data/locations";
import { packTrailer, type LoadPlan } from "./packing/pack";
import { LB_PER_KG } from "./packing/trailer";
import type { Box, Day, RoutePlan } from "./types";

/** Everything the views need, derived from one day and its route. */
export interface Model {
  day: Day;
  route: RoutePlan;
  plan: LoadPlan;
  /** stops in delivery order */
  stops: Place[];
  stopIndex: Map<string, number>;
  boxById: Map<string, Box>;
  overflowIds: Set<string>;
}

export function buildModel(day: Day, route: RoutePlan): Model {
  const byId = new Map(day.stops.map((s) => [s.id, s]));
  const stops = route.order.map((id) => byId.get(id)).filter((s): s is Place => Boolean(s));
  // Any stop the route somehow missed goes last rather than vanishing.
  for (const s of day.stops) if (!stops.includes(s)) stops.push(s);
  const t0 = performance.now();
  const plan = packTrailer(day.boxes, stops.map((s) => s.id));
  // Visible in the browser's performance timeline as "stowline:pack".
  performance.measure?.("stowline:pack", { start: t0, end: performance.now(), detail: { seed: day.seed } });
  return {
    day,
    route,
    plan,
    stops,
    stopIndex: new Map(stops.map((s, i) => [s.id, i])),
    boxById: new Map(day.boxes.map((b) => [b.id, b])),
    overflowIds: new Set(plan.overflow.map((o) => o.boxId)),
  };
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
