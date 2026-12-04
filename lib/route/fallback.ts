import type { Place } from "../data/locations";
import type { RoutePlan, TruckRoute } from "../types";

const R_KM = 6371;

export function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R_KM * Math.asin(Math.sqrt(h));
}

/** Length of depot -> stops (in order) -> depot. */
export function tourKm(depot: Place, stops: readonly Place[]): number {
  let km = 0;
  let prev: Place = depot;
  for (const s of stops) {
    km += haversineKm(prev, s);
    prev = s;
  }
  return km + haversineKm(prev, depot);
}

/** Nearest neighbour from the depot, then 2-opt until no swap shortens the round trip. */
export function approximateOrder(depot: Place, stops: readonly Place[]): Place[] {
  const left = stops.slice();
  const tour: Place[] = [];
  let cur: Place = depot;
  while (left.length) {
    let bi = 0;
    for (let i = 1; i < left.length; i++) if (haversineKm(cur, left[i]) < haversineKm(cur, left[bi])) bi = i;
    cur = left.splice(bi, 1)[0];
    tour.push(cur);
  }

  const nodes = [depot, ...tour, depot];
  const d = (i: number, j: number) => haversineKm(nodes[i], nodes[j]);
  let improved = true;
  while (improved) {
    improved = false;
    for (let i = 1; i < nodes.length - 2; i++)
      for (let k = i + 1; k < nodes.length - 1; k++) {
        const delta = d(i - 1, k) + d(i, k + 1) - d(i - 1, i) - d(k, k + 1);
        if (delta < -1e-9) {
          const seg = nodes.slice(i, k + 1).reverse();
          nodes.splice(i, seg.length, ...seg);
          improved = true;
        }
      }
  }
  return nodes.slice(1, -1);
}

/** One truck's approximate tour: nearest neighbour plus 2-opt, straight segments, no duration guessed. */
export function approximateTruck(depot: Place, stops: readonly Place[]): TruckRoute {
  const order = approximateOrder(depot, stops);
  return {
    order: order.map((s) => s.id),
    geometry: [depot, ...order, depot].map((p) => [p.lng, p.lat] as [number, number]),
    distanceKm: Math.round(tourKm(depot, order) * 10) / 10,
    durationMin: null,
  };
}

/** Approximate plan for one or more trucks, each with its own stops. */
export function approximateRoute(depot: Place, groups: readonly (readonly Place[])[], note: string): RoutePlan {
  return { trucks: groups.map((g) => approximateTruck(depot, g)), source: "approximate", note };
}

/** Stable key for a depot + stop set, used for the route cache file name. */
export function stopSetKey(depot: Place, stops: readonly Place[]): string {
  const ids = stops.map((s) => s.id).sort().join(",");
  const text = `${depot.id}@${depot.lat},${depot.lng}|${ids}`;
  // FNV-1a 32-bit, hex. Enough for a few thousand cached days.
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}
