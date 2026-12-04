import type { Place } from "./data/locations";
import { TRAILER_53, type TrailerSpec } from "./packing/trailer";
import { approximateOrder, approximateRoute, haversineKm, tourKm } from "./route/fallback";
import type { Day, RoutePlan } from "./types";

/**
 * How full a truck is planned, before packing. Carton volume is not trailer space: the packer has
 * to keep every stop reachable from the door, stack only on firm support, keep delicate cartons on
 * top and leave room for dunnage. Packer v4 fits a day whose cartons fill up to about 65% of the
 * trailer in one trailer on 49 of 50 sampled days (docs/packing-v4.md), so dispatch plans each
 * truck to that, and to 95% of the payload.
 */
export const PLAN_CUBE_SHARE = 0.65;
export const PLAN_PAYLOAD_SHARE = 0.95;
export const MAX_TRUCKS = 2;

export interface Demand {
  /** cubic inches of carton volume */
  cube: number;
  kg: number;
}

export function stopDemand(day: Day): Map<string, Demand> {
  const m = new Map<string, Demand>(day.stops.map((s) => [s.id, { cube: 0, kg: 0 }]));
  for (const b of day.boxes) {
    const d = m.get(b.stopId);
    if (!d) continue;
    d.cube += b.l * b.w * b.h;
    d.kg += b.weight;
  }
  return m;
}

export function truckCapacity(trailer: TrailerSpec = TRAILER_53): Demand {
  return { cube: trailer.length * trailer.width * trailer.height * PLAN_CUBE_SHARE, kg: trailer.maxPayloadKg * PLAN_PAYLOAD_SHARE };
}

/** One truck if the day fits the planned capacity of one, otherwise two. */
export function trucksNeeded(day: Day, trailer: TrailerSpec = TRAILER_53): number {
  const cap = truckCapacity(trailer);
  let cube = 0;
  let kg = 0;
  for (const d of stopDemand(day).values()) {
    cube += d.cube;
    kg += d.kg;
  }
  return Math.min(MAX_TRUCKS, Math.max(Math.ceil(cube / cap.cube - 1e-9), Math.ceil(kg / cap.kg - 1e-9), 1));
}

/**
 * Split the stops between two trucks without a routing service: sort them by bearing from the
 * depot and cut the circle into two arcs, keeping each truck within its planned capacity and the
 * total straight-line distance as short as possible. If no cut fits, take the most even one.
 */
export function sweepSplit(depot: Place, stops: readonly Place[], demand: Map<string, Demand>, cap: Demand): Place[][] {
  const angle = (p: Place) => Math.atan2(p.lat - depot.lat, (p.lng - depot.lng) * Math.cos((depot.lat * Math.PI) / 180));
  const ring = stops.slice().sort((a, b) => angle(a) - angle(b) || (a.id < b.id ? -1 : 1));
  const n = ring.length;
  let best: { groups: Place[][]; fits: boolean; over: number; km: number } | null = null;
  for (let start = 0; start < n; start++)
    for (let k = 1; k < n; k++) {
      const a = Array.from({ length: k }, (_, i) => ring[(start + i) % n]);
      const b = Array.from({ length: n - k }, (_, i) => ring[(start + k + i) % n]);
      const load = (g: Place[]) => g.reduce((s, p) => ({ cube: s.cube + demand.get(p.id)!.cube, kg: s.kg + demand.get(p.id)!.kg }), { cube: 0, kg: 0 });
      const la = load(a);
      const lb = load(b);
      const over = Math.max(la.cube / cap.cube, la.kg / cap.kg, lb.cube / cap.cube, lb.kg / cap.kg);
      const fits = over <= 1 + 1e-9;
      const km = tourKm(depot, approximateOrder(depot, a)) + tourKm(depot, approximateOrder(depot, b));
      const better = !best || (fits && !best.fits) || (fits === best.fits && (fits ? km < best.km - 1e-9 : over < best.over - 1e-9));
      if (better) best = { groups: [a, b], fits, over, km };
    }
  // Truck 1 is the one whose first stop is nearest the depot.
  const groups = best!.groups.map((g) => approximateOrder(depot, g));
  groups.sort((a, b) => haversineKm(depot, a[0]) - haversineKm(depot, b[0]));
  return groups;
}

/** Cache key for a day's dispatch: the depot, the stops and each stop's freight, and the plan limits. */
export function dispatchKey(day: Day): string {
  const demand = stopDemand(day);
  const parts = day.stops
    .map((s) => s.id)
    .sort()
    .map((id) => `${id}:${Math.round(demand.get(id)!.cube / 1728)}:${Math.round(demand.get(id)!.kg)}`);
  const text = `${day.depot.id}@${day.depot.lat},${day.depot.lng}|${parts.join(",")}|${PLAN_CUBE_SHARE},${PLAN_PAYLOAD_SHARE},${MAX_TRUCKS}`;
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

/** The day's dispatch without a routing service: one tour, or a sweep split into two. */
export function approximateDispatch(day: Day, note: string, trailer: TrailerSpec = TRAILER_53): RoutePlan {
  const groups = trucksNeeded(day, trailer) > 1 ? sweepSplit(day.depot, day.stops, stopDemand(day), truckCapacity(trailer)) : [day.stops];
  return approximateRoute(day.depot, groups, note);
}
