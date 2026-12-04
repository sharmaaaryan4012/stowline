import { describe, expect, it } from "vitest";

import { DEPOT, LOCATION_POOL } from "../data/locations";
import { approximateOrder, approximateRoute, stopSetKey, tourKm } from "./fallback";

describe("approximate route", () => {
  const stops = LOCATION_POOL.slice(0, 9);

  it("visits every stop exactly once", () => {
    const order = approximateOrder(DEPOT, stops);
    expect(order.map((s) => s.id).sort()).toEqual(stops.map((s) => s.id).sort());
  });

  it("is no longer than the input order", () => {
    expect(tourKm(DEPOT, approximateOrder(DEPOT, stops))).toBeLessThanOrEqual(tourKm(DEPOT, stops) + 1e-9);
  });

  it("starts and ends the line at the depot and is labelled approximate", () => {
    const r = approximateRoute(DEPOT, stops, "note");
    expect(r.geometry[0]).toEqual([DEPOT.lng, DEPOT.lat]);
    expect(r.geometry[r.geometry.length - 1]).toEqual([DEPOT.lng, DEPOT.lat]);
    expect(r.source).toBe("approximate");
    expect(r.durationMin).toBeNull();
  });

  it("keys a stop set independent of order", () => {
    expect(stopSetKey(DEPOT, stops)).toBe(stopSetKey(DEPOT, [...stops].reverse()));
    expect(stopSetKey(DEPOT, stops)).not.toBe(stopSetKey(DEPOT, stops.slice(1)));
  });
});
