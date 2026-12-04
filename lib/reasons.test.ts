import { describe, expect, it } from "vitest";

import { approximateDispatch } from "./dispatch";
import { flowQuery, parseFlow } from "./flow";
import { generateDay } from "./generate";
import { buildModel } from "./model";
import { explainPlacements, ruleExamples } from "./reasons";

const models = [20261203, 20261210, 20261217].flatMap((seed) => {
  const day = generateDay(seed);
  return buildModel(day, approximateDispatch(day, "test")).trucks;
});

describe("reasons", () => {
  it("gives every placed box one reason that matches the plan", () => {
    for (const m of models) {
      const reasons = explainPlacements(m);
      expect(reasons).toHaveLength(m.plan.placements.length);
      const carried = new Set(m.plan.placements.flatMap((p) => p.restsOn));
      m.plan.placements.forEach((p, i) => {
        const r = reasons[i];
        const box = m.boxById.get(p.boxId)!;
        const first = i === 0 || m.plan.placements[i - 1].stopId !== p.stopId;
        if (first) expect(["stop-order", "balance"]).toContain(r.rule);
        if (r.rule === "stacked") expect(p.z).toBeGreaterThan(0);
        if (r.rule === "heavy-low" || r.rule === "braced") expect(p.z).toBe(0);
        if (r.rule === "delicate-top") {
          expect(box.fragile || box.highValue).toBe(true);
          // The sentence says nothing is stacked on it: check the plan agrees.
          expect(carried.has(p.boxId)).toBe(false);
        }
        expect(r.text).not.toMatch(/—/);
      });
    }
  });

  it("finds an example step for the common rules", () => {
    const ex = ruleExamples(explainPlacements(models[0]));
    expect(ex["stop-order"]).toBe(models[0].plan.shiftIn > 0 ? expect.any(Number) : 1);
    expect(ex.stacked).toBeGreaterThan(0);
  });
});

describe("flow params", () => {
  it("reads screens, load steps and old numeric links", () => {
    expect(parseFlow({})).toEqual({ step: "route", t: null, truck: 0 });
    expect(parseFlow({ step: "cargo", t: "5" })).toEqual({ step: "cargo", t: null, truck: 0 });
    expect(parseFlow({ step: "load", t: "12", truck: "2" })).toEqual({ step: "load", t: 12, truck: 1 });
    expect(parseFlow({ step: "140" })).toEqual({ step: "load", t: 140, truck: 0 });
    expect(parseFlow({ step: "nope" }).step).toBe("route");
    expect(flowQuery(20261203, { step: "load", t: 7, truck: 1 })).toBe("day=20261203&step=load&t=7&truck=2");
    expect(flowQuery(20261203, { step: "route", t: 7, truck: 0 })).toBe("day=20261203&step=route");
  });
});
