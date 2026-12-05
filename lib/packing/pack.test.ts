import { describe, expect, it } from "vitest";

import { CATALOG, type CartonCode } from "../data/catalog";
import { generateDay } from "../generate";
import { tippyBoxes, unbracedFaces } from "./audit";
import { lastPackStats, MAX_OVERHANG, packTrailer, type LoadPlan, type PackBox, type Placement } from "./pack";
import { MIN_GAP } from "./secure";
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

/**
 * No box hangs out over open space: every point of a raised box's base is within MAX_OVERHANG of a
 * box whose top is that base (a carton may reach 2.5 in past a pallet's edge, or bridge the 2 in
 * between two pallets).
 */
function assertNoOverhang(plan: LoadPlan) {
  const bad: string[] = [];
  const gap = (v: number, a0: number, a1: number) => Math.max(0, a0 - v, v - a1);
  for (const p of plan.placements) {
    if (p.z <= EPS) continue;
    const under = plan.placements.filter((o) => o !== p && Math.abs(o.z + o.h - p.z) <= EPS);
    for (let x = p.x + 0.25; x < p.x + p.l; x += 1)
      for (let y = p.y + 0.25; y < p.y + p.w; y += 1)
        if (!under.some((o) => Math.hypot(gap(x, o.x, o.x + o.l), gap(y, o.y, o.y + o.w)) <= MAX_OVERHANG + EPS)) bad.push(`${p.boxId} over open space at ${x},${y}`);
  }
  expect(bad.slice(0, 3)).toEqual([]);
}

/**
 * The load as it leaves: every side of every box is held over its lower half by a box, dunnage,
 * a wall or a load bar within 3 in; dunnage never overlaps freight or floats; bars have a clear
 * slot across the trailer; no carton is tall and narrow enough to tip on its own.
 */
function assertSolid(plan: LoadPlan) {
  const { airbags, voidFill, stepBars } = plan.securement;
  const dunnage = [...airbags, ...voidFill];
  expect(unbracedFaces(plan.placements, dunnage, plan.trailer, stepBars).slice(0, 5)).toEqual([]);
  expect(tippyBoxes(plan.placements)).toEqual([]);
  const solid = [...plan.placements, ...dunnage];
  for (const d of dunnage) {
    expect(d.l * d.w * d.h).toBeGreaterThan(0);
    for (const p of plan.placements) {
      const v = overlap(d.x, d.x + d.l, p.x, p.x + p.l) * overlap(d.y, d.y + d.w, p.y, p.y + p.w) * overlap(d.z, d.z + d.h, p.z, p.z + p.h);
      expect(v, `dunnage overlaps ${p.boxId}`).toBeLessThanOrEqual(EPS);
    }
    // It stands on the floor or, all across its base, on freight or other dunnage.
    if (d.z > EPS) {
      const under = solid.filter((o) => o !== d && Math.abs(o.z + o.h - d.z) <= EPS).reduce((a, o) => a + overlap(d.x, d.x + d.l, o.x, o.x + o.l) * overlap(d.y, d.y + d.w, o.y, o.y + o.w), 0);
      expect(under / (d.l * d.w), "dunnage in the air").toBeGreaterThanOrEqual(1 - 1e-6);
    }
    expect(d.y + d.w).toBeLessThanOrEqual(plan.trailer.width + EPS);
    if (d.kind === "airbag") expect(Math.min(d.l, d.w)).toBeLessThanOrEqual(18 + EPS);
  }
  for (const b of stepBars)
    for (const o of solid) {
      const inSlot = o.x < b.x + 2 - EPS && o.x + o.l > b.x + EPS && o.z < b.z + 1 - EPS && o.z + o.h > b.z - 1 + EPS;
      expect(inSlot, `bar at ${b.x},${b.z} runs into freight or dunnage`).toBe(false);
    }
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
    // A two-lane floor holds a 10 in tall carton and a 30 in block that carries nothing. The 25 in
    // carton for the first stop then has only the short one to sit on: half its base, so it stays at the dock.
    const t: TrailerSpec = { ...TRAILER_53, length: 25, width: 25, height: 40 };
    const base = box("A", "S", { id: "base", l: 25, w: 12.5, h: 10, weight: 50, maxStackKg: 500 });
    const blocker = box("A", "S", { id: "blocker", l: 25, w: 12.5, h: 30, weight: 40, maxStackKg: 0 });
    const wide = box("B", "S", { id: "wide", l: 25, w: 25, h: 10, weight: 1 });
    const plan = packTrailer([base, blocker, wide], ["B", "A"], t);
    expect(plan.placements.map((p) => p.boxId).sort()).toEqual(["base", "blocker"]);
    expect(plan.overflow.map((o) => o.boxId)).toEqual(["wide"]);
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
    // Delicate boxes load after their stop's sturdy ones, unless they top out a column near the wall height.
    for (const stop of ["A", "B"]) {
      const seqStop = plan.placements.filter((p) => p.stopId === stop);
      const lastSturdy = seqStop.map((p) => delicate.has(p.boxId)).lastIndexOf(false);
      for (const p of seqStop.slice(0, lastSturdy)) if (delicate.has(p.boxId)) expect(plan.wallHeight - (p.z + p.h)).toBeLessThanOrEqual(24 + EPS);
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

  it("never hangs a box out over open space", () => {
    for (const day of days) assertNoOverhang(packTrailer(day.boxes, day.stops.map((s) => s.id)));
  });

  it("braces tall narrow stacks against a neighbour or a sidewall", () => {
    for (const day of days) assertBraced(packTrailer(day.boxes, day.stops.map((s) => s.id)));
  });

  it("lets an earlier stop ride on a later stop's freight, never the reverse", () => {
    // B is delivered second, so it loads first; A's cartons may go on top of B's pallets.
    const route = ["A", "B"];
    const boxes = [...many(2, "B", "PLT", { weight: 300 }), ...many(40, "A", "M")];
    const plan = packTrailer(boxes, route, TRAILER_53, { heights: [108] });
    assertAccessible(plan, route);
    const byId = new Map(plan.placements.map((p) => [p.boxId, p]));
    const aOnB = plan.placements.some((p) => p.stopId === "A" && p.restsOn.some((id) => byId.get(id)!.stopId === "B"));
    const bOnA = plan.placements.some((p) => p.stopId === "B" && p.restsOn.some((id) => byId.get(id)!.stopId === "A"));
    expect(aOnB).toBe(true);
    expect(bOnA).toBe(false);
  });
});

describe("packTrailer: securement", () => {
  it("puts dunnage only in free space and a load bar at the open face", () => {
    const day = generateDay(20261210);
    const route = day.stops.map((s) => s.id);
    const plan = packTrailer(day.boxes, route);
    assertSolid(plan);
    const { loadBars } = plan.securement;
    const door = loadBars.find((b) => b.afterStopId === null)!;
    expect(door.x).toBeCloseTo(Math.max(...plan.placements.map((p) => p.x + p.l)));
    // Each later bar sits at the face left after that stop, nearer the nose than the one before.
    for (let i = 1; i < loadBars.length; i++) expect(loadBars[i].x).toBeLessThan(loadBars[i - 1].x);
  });

  it("holds every box on every side, so nothing can slide or tip", () => {
    for (const seed of [20261203, 20261217, 42, 7, 14, 38]) {
      const day = generateDay(seed);
      assertSolid(packTrailer(day.boxes, day.stops.map((s) => s.id)));
    }
  });

  it("fills a gap wider than an airbag and bags a narrow one", () => {
    // Two pallets across leave 2 in between them (tight); a single 25 in carton beside one pallet leaves a 27 in gap.
    const plan = packTrailer([...many(1, "A", "PLT", { weight: 400 }), ...many(1, "A", "XL", { weight: 20 })], ["A"]);
    assertSolid(plan);
    expect(plan.securement.voidFill.length + plan.securement.airbags.length).toBeGreaterThan(0);
    expect(MIN_GAP).toBe(3);
  });
});

describe("packTrailer v5: walls", () => {
  // Days whose cartons fill 64% to 66% of the trailer.
  const heavy = [14, 38, 50, 62].map((s) => generateDay(s));

  it("keeps every loading rule on full days", () => {
    for (const day of heavy) {
      const route = day.stops.map((s) => s.id);
      const plan = packTrailer(day.boxes, route);
      expect(lastPackStats.tries).toBeGreaterThan(1);
      assertGeometry(plan);
      assertAccessible(plan, route);
      assertLoadable(plan);
      assertNoOverhang(plan);
      assertBraced(plan);
      assertSolid(plan);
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
    }
  });

  it("builds walls in lanes: cartons sit on the 12.5 in grid across the width", () => {
    const day = heavy[0];
    const plan = packTrailer(day.boxes, day.stops.map((s) => s.id));
    for (const p of plan.placements) if (p.l < 40) expect((p.y / 12.5) % 1).toBeCloseTo(0);
  });

  it("gives the same plan for the same day when several wall heights run", () => {
    const day = heavy[1];
    const route = day.stops.map((s) => s.id);
    const a = packTrailer(day.boxes, route);
    const b = packTrailer(day.boxes, route);
    expect(b.placements).toEqual(a.placements);
    expect(b.securement).toEqual(a.securement);
    expect(b.wallHeight).toBe(a.wallHeight);
  });
});
