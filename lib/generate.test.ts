import { describe, expect, it } from "vitest";

import { generateDay } from "./generate";

describe("generateDay", () => {
  it("is reproducible from the seed", () => {
    expect(generateDay(123)).toEqual(generateDay(123));
    expect(generateDay(123)).not.toEqual(generateDay(124));
  });

  it("stays inside the planned ranges", () => {
    for (let seed = 1; seed <= 200; seed++) {
      const d = generateDay(seed);
      expect(d.stops.length).toBeGreaterThanOrEqual(6);
      expect(d.stops.length).toBeLessThanOrEqual(10);
      expect(d.orders.length).toBeGreaterThanOrEqual(40);
      expect(d.orders.length).toBeLessThanOrEqual(80);
      const stopIds = new Set(d.stops.map((s) => s.id));
      for (const s of stopIds) expect(d.orders.some((o) => o.stopId === s)).toBe(true);
      for (const b of d.boxes) expect(stopIds.has(b.stopId)).toBe(true);
    }
  });
});
