import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { approximateDispatch, dispatchKey, stopDemand, sweepSplit, truckCapacity, trucksNeeded } from "./dispatch";
import { generateDay } from "./generate";
import { buildModel } from "./model";

const seeds = Array.from({ length: 60 }, (_, i) => 20261203 + i * 7);

describe("dispatch", () => {
  it("sends a second truck only when one truck's planned capacity is exceeded", () => {
    const cap = truckCapacity();
    let two = 0;
    for (const seed of seeds) {
      const day = generateDay(seed);
      let cube = 0;
      let kg = 0;
      for (const d of stopDemand(day).values()) {
        cube += d.cube;
        kg += d.kg;
      }
      const n = trucksNeeded(day);
      expect(n).toBe(cube > cap.cube || kg > cap.kg ? 2 : 1);
      if (n === 2) two++;
    }
    // The generator is tuned so a real share of days needs two trucks, but not most.
    expect(two / seeds.length).toBeGreaterThan(0.2);
    expect(two / seeds.length).toBeLessThan(0.6);
  });

  it("splits every stop onto exactly one truck within capacity when a split fits", () => {
    const cap = truckCapacity();
    for (const seed of seeds) {
      const day = generateDay(seed);
      if (trucksNeeded(day) < 2) continue;
      const demand = stopDemand(day);
      const groups = sweepSplit(day.depot, day.stops, demand, cap);
      expect(groups).toHaveLength(2);
      const ids = groups.flat().map((s) => s.id);
      expect(ids.slice().sort()).toEqual(day.stops.map((s) => s.id).sort());
      const total = day.stops.reduce((t, s) => t + demand.get(s.id)!.cube, 0);
      if (total <= 2 * cap.cube * 0.9)
        for (const g of groups) expect(g.reduce((t, s) => t + demand.get(s.id)!.cube, 0)).toBeLessThanOrEqual(cap.cube + 1e-6);
    }
  });

  it("gives the fallback one route per truck and is deterministic", () => {
    const day = generateDay(seeds.map(generateDay).find((d) => trucksNeeded(d) === 2)!.seed);
    const a = approximateDispatch(day, "test");
    const b = approximateDispatch(day, "test");
    expect(a.trucks).toHaveLength(2);
    expect(a).toEqual(b);
    expect(a.trucks.flatMap((t) => t.order).sort()).toEqual(day.stops.map((s) => s.id).sort());
  });

  it("keys the cache on the stop set and its freight, not the stop order", () => {
    const day = generateDay(20261210);
    const shuffled = { ...day, stops: day.stops.slice().reverse() };
    expect(dispatchKey(shuffled)).toBe(dispatchKey(day));
    const heavier = { ...day, boxes: day.boxes.map((b, i) => (i === 0 ? { ...b, weight: b.weight + 50 } : b)) };
    expect(dispatchKey(heavier)).not.toBe(dispatchKey(day));
  });

  it("packs each truck's own boxes and accounts for every box of the day", () => {
    for (const seed of seeds.slice(0, 20)) {
      const day = generateDay(seed);
      const model = buildModel(day, approximateDispatch(day, "test"));
      let total = 0;
      for (const m of model.trucks) {
        const stops = new Set(m.stops.map((s) => s.id));
        expect(m.plan.placements.every((p) => stops.has(p.stopId))).toBe(true);
        expect(m.plan.placements.length + m.overflowIds.size).toBe(m.day.boxes.length);
        total += m.day.boxes.length;
      }
      expect(total).toBe(day.boxes.length);
    }
  });

  it("loads every box of a truck planned to the cube share in one trailer on sampled days", () => {
    // The 32 days with cached openrouteservice routes, as the app serves them; one or two trucks
    // each. (With the straight-line fallback order instead, one carton of 8,882 stays at the dock.)
    let trucks = 0;
    let left = 0;
    for (let i = 0; i < 32; i++) {
      const d = new Date(Date.UTC(2026, 11, 3 + i));
      const day = generateDay(d.getUTCFullYear() * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate());
      const model = buildModel(day, JSON.parse(readFileSync(`data/route-cache/${dispatchKey(day)}.json`, "utf8")));
      trucks += model.trucks.length;
      for (const m of model.trucks) left += m.overflowIds.size;
    }
    expect(trucks).toBeGreaterThan(32);
    expect(left).toBe(0);
  });
});
