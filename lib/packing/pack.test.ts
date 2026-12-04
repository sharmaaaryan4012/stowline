import { describe, expect, it } from "vitest";

import { CATALOG, type CartonCode } from "../data/catalog";
import { generateDay } from "../generate";
import { lastPackStats, packTrailer, type LoadPlan, type PackBox, type Placement } from "./pack";
import { TRAILER_53, type TrailerSpec } from "./trailer";

let seq = 0;
function box(stopId: string, code: CartonCode, extra: Partial<PackBox> = {}): PackBox {
  const c = CATALOG[code];
  seq += 1;
  return { id: `t${String(seq).padStart(4, "0")}`, stopId, l: c.l, w: c.w, h: c.h, weight: (c.minKg + c.maxKg) / 2, fragile: false, highValue: false, maxStackKg: c.maxStackKg, ...extra };
}

function many(n: number, stopId: string, code: CartonCode, extra: Partial<PackBox> = {}) {
  return Array.from({ length: n }, () => box(stopId, code, extra));
}

const overlap = (a0: number, a1: number, b0: number, b1: number) => Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));
const EPS = 1e-6;

function assertGeometry(plan: LoadPlan, t: TrailerSpec = plan.trailer) {
  const ps = plan.placements;
  for (const p of ps) {
    expect(p.x).toBeGreaterThanOrEqual(-EPS);
    expect(p.y).toBeGreaterThanOrEqual(-EPS);
    expect(p.z).toBeGreaterThanOrEqual(-EPS);
    expect(p.x + p.l).toBeLessThanOrEqual(t.length + EPS);
    expect(p.y + p.w).toBeLessThanOrEqual(t.width + EPS);
    expect(p.z + p.h).toBeLessThanOrEqual(t.height + EPS);
  }
  for (let i = 0; i < ps.length; i++)
    for (let j = i + 1; j < ps.length; j++) {
      const a = ps[i];
      const b = ps[j];
      const v = overlap(a.x, a.x + a.l, b.x, b.x + b.l) * overlap(a.y, a.y + a.w, b.y, b.y + b.w) * overlap(a.z, a.z + a.h, b.z, b.z + b.h);
      expect(v, `${a.boxId} overlaps ${b.boxId}`).toBeLessThanOrEqual(EPS);
    }
}

/** Fraction of p's base resting on boxes whose top is exactly p.z. */
function measuredSupport(p: Placement, all: Placement[]) {
  if (p.z <= EPS) return 1;
  let area = 0;
  for (const o of all) {
    if (o === p || Math.abs(o.z + o.h - p.z) > EPS) continue;
    area += overlap(p.x, p.x + p.l, o.x, o.x + o.l) * overlap(p.y, p.y + p.w, o.y, o.y + o.w);
  }
  return area / (p.l * p.w);
}

/**
 * Multi-drop accessibility. At each stop, with every earlier stop's freight already off, every box
 * for this stop must come straight out through the door: nothing still in the trailer may sit
 * above it (overlapping its footprint) or between it and the door (overlapping its width x height).
 */
function assertAccessible(plan: LoadPlan, route: readonly string[]) {
  const rank = new Map(route.map((s, i) => [s, i]));
  const bad: string[] = [];
  for (const a of plan.placements)
    for (const o of plan.placements) {
      if (o === a || rank.get(o.stopId)! <= rank.get(a.stopId)!) continue; // o leaves earlier or with a
      const ox = overlap(a.x, a.x + a.l, o.x, o.x + o.l) > EPS;
      const oy = overlap(a.y, a.y + a.w, o.y, o.y + o.w) > EPS;
      const oz = overlap(a.z, a.z + a.h, o.z, o.z + o.h) > EPS;
      if (ox && oy && o.z >= a.z + a.h - EPS) bad.push(`${o.boxId} (stop ${o.stopId}) sits on ${a.boxId} (stop ${a.stopId})`);
      if (oy && oz && o.x >= a.x + a.l - EPS) bad.push(`${o.boxId} (stop ${o.stopId}) blocks ${a.boxId} (stop ${a.stopId}) from the door`);
    }
  expect(bad).toEqual([]);
}

/** Load sequence: when each box goes in, it rests on the floor or on boxes already loaded, and nothing already loaded is in its way. */
function assertLoadable(plan: LoadPlan) {
  const ps = plan.placements.slice().sort((a, b) => a.step - b.step);
  const bad: string[] = [];
  for (let i = 0; i < ps.length; i++) {
    const a = ps[i];
    const before = ps.slice(0, i);
    if (measuredSupport(a, before) < 0.75 - EPS) bad.push(`${a.boxId} is not supported when it is placed`);
    for (const o of before) {
      const ox = overlap(a.x, a.x + a.l, o.x, o.x + o.l) > EPS;
      const oy = overlap(a.y, a.y + a.w, o.y, o.y + o.w) > EPS;
      const oz = overlap(a.z, a.z + a.h, o.z, o.z + o.h) > EPS;
      if (oy && oz && o.x >= a.x + a.l - EPS) bad.push(`${o.boxId} is between ${a.boxId}'s slot and the door`);
      if (ox && oy && o.z >= a.z + a.h - EPS) bad.push(`${o.boxId} is above ${a.boxId}'s slot`);
    }
  }
  expect(bad).toEqual([]);
}

/** No box hangs over bare floor: every 2 in square under a raised box has freight below it. */
function assertNoBareOverhang(plan: LoadPlan) {
  const bad: string[] = [];
  for (const p of plan.placements) {
    if (p.z <= EPS) continue;
    for (let x = p.x + 0.5; x < p.x + p.l; x += 2)
      for (let y = p.y + 0.5; y < p.y + p.w; y += 2)
        if (!plan.placements.some((o) => o !== p && o.z + o.h <= p.z + EPS && x > o.x && x < o.x + o.l && y > o.y && y < o.y + o.w)) bad.push(`${p.boxId} over bare floor at ${x},${y}`);
  }
  expect(bad.slice(0, 3)).toEqual([]);
}

/** Tall narrow stacks have a neighbour or a sidewall within 3 in when the top box goes in. */
function assertBraced(plan: LoadPlan) {
  const byId = new Map(plan.placements.map((p) => [p.boxId, p]));
  const base = (p: Placement): number => (p.restsOn.length ? Math.max(...p.restsOn.map((id) => base(byId.get(id)!))) : Math.min(p.l, p.w));
  const bad: string[] = [];
  for (const p of plan.placements) {
    if (p.z <= EPS || p.z + p.h <= 3 * Math.min(base(p), Math.max(p.l, p.w))) continue;
    const before = plan.placements.filter((o) => o.step < p.step);
    const beside = (side: "l" | "r") =>
      (side === "l" ? p.y <= 3 : plan.trailer.width - (p.y + p.w) <= 3) ||
      before.some(
        (o) =>
          overlap(p.x, p.x + p.l, o.x, o.x + o.l) > EPS &&
          overlap(p.z, p.z + p.h, o.z, o.z + o.h) > EPS &&
          (side === "l" ? o.y + o.w <= p.y + EPS && p.y - (o.y + o.w) <= 3 : o.y >= p.y + p.w - EPS && o.y - (p.y + p.w) <= 3),
      );
    if (!beside("l") && !beside("r")) bad.push(p.boxId);
  }
  expect(bad).toEqual([]);
}

/** Nothing rests on or touches the top of a fragile or high-value box. */
function assertNothingOnDelicate(plan: LoadPlan, delicate: Set<string>) {
  for (const p of plan.placements) {
    for (const under of p.restsOn) expect(delicate.has(under), `${p.boxId} rests on delicate ${under}`).toBe(false);
    if (!delicate.has(p.boxId)) continue;
    const top = p.z + p.h;
    for (const o of plan.placements) {
      if (Math.abs(o.z - top) > EPS) continue;
      const a = overlap(p.x, p.x + p.l, o.x, o.x + o.l) * overlap(p.y, p.y + p.w, o.y, o.y + o.w);
      expect(a, `${o.boxId} sits on ${p.boxId}`).toBeLessThanOrEqual(EPS);
    }
  }
}

describe("packTrailer: multi-drop accessibility", () => {
  it("lets every stop unload through the door without moving a later stop's freight", () => {
    const route = ["A", "B", "C"];
    const boxes = [...many(30, "A", "M"), ...many(20, "B", "L"), ...many(25, "C", "XL"), ...many(2, "B", "PLT")];
    const plan = packTrailer(boxes, route);
    expect(plan.overflow).toHaveLength(0);
    expect(plan.binding).toBeNull();
    assertGeometry(plan);
    assertAccessible(plan, route);
    assertLoadable(plan);

    // Extents listed in load order, the last stop nearest the nose.
    expect(plan.zones.map((z) => z.stopId)).toEqual(["C", "B", "A"]);
    expect(plan.zones[0].xStart).toBeLessThanOrEqual(plan.zones[2].xStart);

    // Load sequence: all of C, then all of B, then all of A.
    const seqStops = plan.placements.map((p) => p.stopId);
    expect(seqStops.indexOf("B")).toBeGreaterThan(seqStops.lastIndexOf("C"));
    expect(seqStops.indexOf("A")).toBeGreaterThan(seqStops.lastIndexOf("B"));
  });

  it("stays accessible and loadable on full generated days", () => {
    for (const seed of [20261203, 20261210, 42, 777]) {
      const day = generateDay(seed);
      const route = day.stops.map((s) => s.id);
      const plan = packTrailer(day.boxes, route);
      assertGeometry(plan);
      assertAccessible(plan, route);
      assertLoadable(plan);
      expect(plan.placements.length + plan.overflow.length).toBe(day.boxes.length);
    }
  });

  it("is deterministic for the same day", () => {
    const day = generateDay(20261215);
    const route = day.stops.map((s) => s.id);
    const a = packTrailer(day.boxes, route);
    const b = packTrailer(day.boxes, route);
    expect(b.placements).toEqual(a.placements);
    expect(b.overflow).toEqual(a.overflow);
  });

  it("reports payload as the binding constraint when weight runs out first", () => {
    const boxes = many(40, "A", "PLT", { weight: 650 });
    const plan = packTrailer(boxes, ["A"]);
    expect(plan.overflow.length).toBeGreaterThan(0);
    expect(plan.binding).toBe("payload");
  });
});

describe("packTrailer: support", () => {
  it("rests every stacked box on at least 75% of its base", () => {
    const boxes = [...many(40, "A", "S"), ...many(30, "A", "M"), ...many(20, "A", "L"), ...many(10, "A", "TALL"), ...many(8, "A", "FLAT")];
    const plan = packTrailer(boxes, ["A"]);
    assertGeometry(plan);
    const stacked = plan.placements.filter((p) => p.z > 0);
    expect(stacked.length).toBeGreaterThan(0);
    for (const p of plan.placements) {
      expect(p.support).toBeGreaterThanOrEqual(0.75 - EPS);
      expect(measuredSupport(p, plan.placements)).toBeGreaterThanOrEqual(0.75 - EPS);
    }
  });

  it("refuses a box that would overhang more than the allowed ratio", () => {
    // A tiny 10 x 10 trailer slot: one 10x10x10 base, then a 20x10 box can only sit half on it.
    const t: TrailerSpec = { ...TRAILER_53, length: 20, width: 10, height: 30 };
    const base = box("A", "S", { id: "base", l: 10, w: 10, h: 10, weight: 50, maxStackKg: 500 });
    const wide = box("A", "S", { id: "wide", l: 20, w: 10, h: 10, weight: 1 });
    // Wide box is lighter so it is packed second; floor beside the base is free, so block it.
    const blocker = box("A", "S", { id: "blocker", l: 10, w: 10, h: 25, weight: 40, maxStackKg: 0 });
    const plan = packTrailer([base, blocker, wide], ["A"], t);
    expect(plan.overflow.map((o) => o.boxId)).toContain("wide");
  });
});

describe("packTrailer: fragile and high-value", () => {
  it("never stacks anything on a fragile or high-value box", () => {
    const boxes = [
      ...many(12, "A", "S", { fragile: true }),
      ...many(8, "A", "M", { highValue: true }),
      ...many(60, "A", "S"),
      ...many(40, "A", "M"),
      ...many(15, "B", "L"),
      ...many(10, "B", "M", { fragile: true }),
    ];
    const plan = packTrailer(boxes, ["A", "B"]);
    assertGeometry(plan);
    const delicate = new Set(boxes.filter((b) => b.fragile || b.highValue).map((b) => b.id));
    const byId = new Map(plan.placements.map((p) => [p.boxId, p]));
    assertNothingOnDelicate(plan, delicate);
    // Delicate boxes are loaded last within their stop.
    for (const stop of ["A", "B"]) {
      const seqStop = plan.placements.filter((p) => p.stopId === stop);
      const firstDelicate = seqStop.findIndex((p) => delicate.has(p.boxId));
      if (firstDelicate >= 0) expect(seqStop.slice(firstDelicate).every((p) => delicate.has(p.boxId))).toBe(true);
    }
    expect(byId.size).toBe(plan.placements.length);
  });
});

describe("packTrailer: payload and overflow", () => {
  it("stops at the payload limit and reports the rest as payload overflow", () => {
    const pallets = many(60, "A", "PLT", { weight: 600 }); // 36,000 kg asked, ~20,412 kg allowed
    const plan = packTrailer(pallets, ["A"]);
    expect(plan.totalWeightKg).toBeLessThanOrEqual(TRAILER_53.maxPayloadKg);
    expect(plan.placements.length).toBe(Math.floor(TRAILER_53.maxPayloadKg / 600));
    expect(plan.overflow.length).toBe(60 - plan.placements.length);
    expect(plan.overflow.every((o) => o.reason === "payload")).toBe(true);
    expect(plan.weightUtil).toBeLessThanOrEqual(1);
  });

  it("reports boxes that do not fit as space overflow left at the dock", () => {
    // 53 ft floor takes 26 pallets in two rows of 48 x 40 (13 x 48 = 624 in). Light pallets cannot double-stack (50 + 50 < 108 but stack limit 0).
    const pallets = many(40, "A", "PLT", { weight: 200, maxStackKg: 0 });
    const plan = packTrailer(pallets, ["A"]);
    assertGeometry(plan);
    expect(plan.placements.length).toBeGreaterThanOrEqual(26);
    expect(plan.placements.length).toBeLessThan(40);
    expect(plan.overflow.length).toBe(40 - plan.placements.length);
    expect(plan.overflow.every((o) => o.reason === "space")).toBe(true);
  });

  it("respects each box's stack-load limit", () => {
    const base = many(4, "A", "S", { weight: 5, maxStackKg: 10 });
    const heavy = many(4, "A", "S", { weight: 4.9 });
    const plan = packTrailer([...base, ...heavy], ["A"], { ...TRAILER_53, length: 24, width: 20 });
    // Never more than 10 kg resting on any small carton.
    const loadOn = new Map<string, number>();
    for (const p of plan.placements) for (const id of p.restsOn) loadOn.set(id, (loadOn.get(id) ?? 0) + p.weight / p.restsOn.length);
    for (const v of loadOn.values()) expect(v).toBeLessThanOrEqual(10 + EPS);
  });
});

describe("packTrailer: rotation, balance and determinism", () => {
  it("only yaws boxes: height never changes", () => {
    const day = generateDay(42);
    const plan = packTrailer(day.boxes, day.stops.map((s) => s.id));
    const byId = new Map(day.boxes.map((b) => [b.id, b]));
    for (const p of plan.placements) {
      const b = byId.get(p.boxId)!;
      expect(p.h).toBe(b.h);
      expect([p.l, p.w].sort()).toEqual([b.l, b.w].sort());
    }
  });

  it("moves a short, nose-heavy load toward the door so the CoG lands in band", () => {
    const plan = packTrailer(many(6, "A", "PLT", { weight: 500 }), ["A"]);
    expect(plan.shiftIn).toBeGreaterThan(0);
    expect(plan.cogInBand).toBe(true);
    expect(plan.cogFraction).toBeGreaterThanOrEqual(TRAILER_53.cogBand[0] - 1e-3);
  });

  it("is deterministic", () => {
    const day = generateDay(7);
    const route = day.stops.map((s) => s.id);
    expect(packTrailer(day.boxes, route)).toEqual(packTrailer(day.boxes, route));
  });
});

describe("packTrailer: stable walls", () => {
  const days = [20261203, 20261210, 20261217, 42].map((s) => generateDay(s));

  it("never hangs a box over bare floor", () => {
    for (const day of days) assertNoBareOverhang(packTrailer(day.boxes, day.stops.map((s) => s.id)));
  });

  it("braces tall narrow stacks against a neighbour or a sidewall", () => {
    for (const day of days) assertBraced(packTrailer(day.boxes, day.stops.map((s) => s.id)));
  });

  it("lets an earlier stop ride on a later stop's freight, never the reverse", () => {
    // B is delivered second, so it loads first; A's cartons may go on top of B's pallets.
    const route = ["A", "B"];
    const boxes = [...many(2, "B", "PLT", { weight: 300 }), ...many(40, "A", "M")];
    const plan = packTrailer(boxes, route);
    assertAccessible(plan, route);
    const byId = new Map(plan.placements.map((p) => [p.boxId, p]));
    const aOnB = plan.placements.some((p) => p.stopId === "A" && p.restsOn.some((id) => byId.get(id)!.stopId === "B"));
    const bOnA = plan.placements.some((p) => p.stopId === "B" && p.restsOn.some((id) => byId.get(id)!.stopId === "A"));
    expect(aOnB).toBe(true);
    expect(bOnA).toBe(false);
  });
});

describe("packTrailer: securement", () => {
  it("puts airbags only in free space and a load bar at the open face", () => {
    const day = generateDay(20261210);
    const route = day.stops.map((s) => s.id);
    const plan = packTrailer(day.boxes, route);
    const { airbags, loadBars } = plan.securement;
    for (const a of airbags) {
      expect(a.w).toBeGreaterThan(0);
      for (const p of plan.placements) {
        const v = overlap(a.x, a.x + a.l, p.x, p.x + p.l) * overlap(a.y, a.y + a.w, p.y, p.y + p.w) * overlap(a.z, a.z + a.h, p.z, p.z + p.h);
        expect(v, `airbag overlaps ${p.boxId}`).toBeLessThanOrEqual(EPS);
      }
      expect(a.y + a.w).toBeLessThanOrEqual(plan.trailer.width + EPS);
    }
    const door = loadBars.find((b) => b.afterStopId === null)!;
    expect(door.x).toBeCloseTo(Math.max(...plan.placements.map((p) => p.x + p.l)));
    // Each later bar sits at the face left after that stop, nearer the nose than the one before.
    for (let i = 1; i < loadBars.length; i++) expect(loadBars[i].x).toBeLessThan(loadBars[i - 1].x);
  });
});

describe("packTrailer v4: strategy portfolio", () => {
  // Days whose cartons fill 64% to 66% of the trailer; on each, a strategy other than v3's wins.
  const heavy = [14, 38, 50, 62].map((s) => generateDay(s));

  it("keeps every loading rule when a later strategy wins", () => {
    for (const day of heavy) {
      const route = day.stops.map((s) => s.id);
      const plan = packTrailer(day.boxes, route);
      expect(lastPackStats.tries, `seed ${day.seed} was settled by v3's own strategy`).toBeGreaterThan(1);
      expect(plan.overflow).toHaveLength(0);
      assertGeometry(plan);
      assertAccessible(plan, route);
      assertLoadable(plan);
      assertNoBareOverhang(plan);
      assertBraced(plan);
      const byBox = new Map(day.boxes.map((b) => [b.id, b]));
      assertNothingOnDelicate(plan, new Set(day.boxes.filter((b) => b.fragile || b.highValue).map((b) => b.id)));
      // Earlier stops ride on later ones, never the reverse.
      const pos = new Map(route.map((id, i) => [id, i]));
      const byId = new Map(plan.placements.map((p) => [p.boxId, p]));
      for (const p of plan.placements) for (const id of p.restsOn) expect(pos.get(p.stopId)!).toBeLessThanOrEqual(pos.get(byId.get(id)!.stopId)!);
      // Yaw only.
      for (const p of plan.placements) {
        const b = byBox.get(p.boxId)!;
        expect(p.h).toBe(b.h);
        expect([p.l, p.w].sort()).toEqual([b.l, b.w].sort());
      }
      // Stack limits, with the weight above shared down by contact area all the way to the floor.
      const load = new Map<string, number>();
      for (const p of plan.placements.slice().sort((a, b) => b.z - a.z)) {
        const kg = p.weight + (load.get(p.boxId) ?? 0);
        const areas = p.restsOn.map((id) => {
          const o = byId.get(id)!;
          return overlap(p.x, p.x + p.l, o.x, o.x + o.l) * overlap(p.y, p.y + p.w, o.y, o.y + o.w);
        });
        const total = areas.reduce((s, a) => s + a, 0);
        p.restsOn.forEach((id, i) => load.set(id, (load.get(id) ?? 0) + (kg * areas[i]) / total));
      }
      for (const [id, kg] of load) expect(kg, `load on ${id}`).toBeLessThanOrEqual(byBox.get(id)!.maxStackKg + 1e-3);
      expect(plan.weightUtil).toBeLessThanOrEqual(1);
      expect(plan.cogInBand).toBe(true);
    }
  });

  it("caps nearly full columns with fragile and high-value cartons instead of leaving them all for last", () => {
    for (const day of heavy) {
      const plan = packTrailer(day.boxes, day.stops.map((s) => s.id));
      const delicate = new Set(day.boxes.filter((b) => b.fragile || b.highValue).map((b) => b.id));
      const capping = plan.placements.filter((p) => delicate.has(p.boxId) && p.z > EPS && plan.trailer.height - (p.z + p.h) <= 8 + EPS);
      expect(capping.length, `seed ${day.seed}`).toBeGreaterThanOrEqual(10);
      // At least one stop loads a delicate carton before some of its sturdy ones.
      const early = day.stops.some((s) => {
        const seq = plan.placements.filter((p) => p.stopId === s.id);
        const first = seq.findIndex((p) => delicate.has(p.boxId));
        return first >= 0 && seq.slice(first).some((p) => !delicate.has(p.boxId));
      });
      expect(early).toBe(true);
    }
  });

  it("gives the same plan for the same day when several strategies run", () => {
    const day = heavy[1];
    const route = day.stops.map((s) => s.id);
    const a = packTrailer(day.boxes, route);
    const triesA = lastPackStats.tries;
    const b = packTrailer(day.boxes, route);
    expect(lastPackStats.tries).toBe(triesA);
    expect(b.placements).toEqual(a.placements);
    expect(b.securement).toEqual(a.securement);
  });
});
