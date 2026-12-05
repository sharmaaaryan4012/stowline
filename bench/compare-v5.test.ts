/**
 * Packer v5 (modular cartons, walls, airbags plus void fill, load bars at every step) against v4.
 *
 * Days: the 32 with cached openrouteservice routes (seeds 20261203 to 20270103, the site's dates)
 * and seeds 1 to 400. Each day is split into trucks once, with the approximate dispatch on the
 * v5 day, and every truck is packed three ways:
 *   - v4 as shipped: bench/pack-v4 on the old carton sizes (bench/catalog-v4), same boxes by code
 *   - v4, new cartons: bench/pack-v4 on the same boxes v5 packs (the algorithm alone)
 *   - v5: lib/packing/pack
 * Every load is checked by the same independent audit (lib/packing/audit): a box side is loose
 * when some point on its lower half is more than 3 in from a box, dunnage, wall or load bar.
 * v4's airbags count as dunnage and its stop-face bars as bars. Writes bench/results-v5.json.
 *
 *   npx vitest run -c bench/vitest.config.mts --root . bench/compare-v5.test.ts
 */
import { writeFileSync } from "node:fs";
import { it } from "vitest";

import { approximateDispatch } from "../lib/dispatch";
import { generateDay } from "../lib/generate";
import { unbracedFaces, tippyBoxes } from "../lib/packing/audit";
import { packTrailer } from "../lib/packing/pack";
import type { StepBar } from "../lib/packing/secure";
import { TRAILER_53 } from "../lib/packing/trailer";
import type { Box, Day } from "../lib/types";
import { CATALOG as OLD } from "./catalog-v4";
import { packTrailer as packV4 } from "./pack-v4";

const CUBE = TRAILER_53.length * TRAILER_53.width * TRAILER_53.height;

interface Row {
  cube: number;
  payload: number;
  left: number;
  boxes: number;
  looseBoxes: number;
  looseSides: number;
  tippy: number;
  airbags: number;
  voidPieces: number;
  voidShare: number;
  bars: number;
  ms: number;
}

function audit(placements: Parameters<typeof unbracedFaces>[0], dunnage: Parameters<typeof unbracedFaces>[1], bars: StepBar[]) {
  const loose = unbracedFaces(placements, dunnage, TRAILER_53, bars);
  return { looseBoxes: new Set(loose.map((f) => f.boxId)).size, looseSides: loose.length, tippy: tippyBoxes(placements).length };
}

function timed<T>(f: () => T): [T, number] {
  const t = performance.now();
  const r = f();
  return [r, performance.now() - t];
}

function runV4(boxes: Box[], order: string[]): Row {
  const [plan, ms] = timed(() => packV4(boxes, order));
  const bars: StepBar[] = plan.securement.loadBars.flatMap((b) => b.heights.map((z) => ({ x: b.x, z, step: 0 })));
  return {
    cube: plan.volumeUtil,
    payload: plan.weightUtil,
    left: plan.overflow.length,
    boxes: plan.placements.length,
    ...audit(plan.placements, plan.securement.airbags, bars),
    airbags: plan.securement.airbags.length,
    voidPieces: 0,
    voidShare: 0,
    bars: plan.securement.loadBars.reduce((s, b) => s + b.heights.length, 0),
    ms,
  };
}

function runV5(boxes: Box[], order: string[]): Row {
  const [plan, ms] = timed(() => packTrailer(boxes, order));
  const s = plan.securement;
  return {
    cube: plan.volumeUtil,
    payload: plan.weightUtil,
    left: plan.overflow.length,
    boxes: plan.placements.length,
    ...audit(plan.placements, [...s.airbags, ...s.voidFill], s.stepBars),
    airbags: s.airbags.length,
    voidPieces: s.voidFill.length,
    voidShare: s.voidVolume / CUBE,
    bars: s.stepBars.length + s.loadBars.reduce((t, b) => t + b.heights.length, 0),
    ms,
  };
}

const oldSizes = (boxes: Box[]): Box[] => boxes.map((b) => ({ ...b, l: OLD[b.code].l, w: OLD[b.code].w, h: OLD[b.code].h, maxStackKg: OLD[b.code].maxStackKg }));

const sum = (a: number[]) => a.reduce((s, x) => s + x, 0);
const mean = (a: number[]) => sum(a) / Math.max(1, a.length);
const pct = (a: number[], f: number) => a.slice().sort((x, y) => x - y)[Math.floor(f * (a.length - 1))];
const pc = (x: number) => `${(x * 100).toFixed(1)}%`;

function summarise(rows: Row[]) {
  const boxes = sum(rows.map((r) => r.boxes));
  return {
    trucks: rows.length,
    boxesLoaded: boxes,
    boxesLeft: sum(rows.map((r) => r.left)),
    trucksWithBoxesLeft: rows.filter((r) => r.left > 0).length,
    meanCube: mean(rows.map((r) => r.cube)),
    maxCube: Math.max(...rows.map((r) => r.cube)),
    meanPayload: mean(rows.map((r) => r.payload)),
    looseBoxes: sum(rows.map((r) => r.looseBoxes)),
    looseBoxShare: sum(rows.map((r) => r.looseBoxes)) / boxes,
    looseSides: sum(rows.map((r) => r.looseSides)),
    trucksWithLooseBoxes: rows.filter((r) => r.looseBoxes > 0).length,
    tippy: sum(rows.map((r) => r.tippy)),
    airbagsPerTruck: mean(rows.map((r) => r.airbags)),
    voidPiecesPerTruck: mean(rows.map((r) => r.voidPieces)),
    voidShareMean: mean(rows.map((r) => r.voidShare)),
    barsPerTruck: mean(rows.map((r) => r.bars)),
    msP50: pct(rows.map((r) => r.ms), 0.5),
    msP95: pct(rows.map((r) => r.ms), 0.95),
    msMax: Math.max(...rows.map((r) => r.ms)),
  };
}

it("compares v4 and v5", () => {
  const cached = [...Array.from({ length: 29 }, (_, i) => 20261203 + i), 20270101, 20270102, 20270103];
  const seeds = [...cached, ...Array.from({ length: 400 }, (_, i) => i + 1)];
  const out: Record<"v4Shipped" | "v4NewCartons" | "v5", Row[]> = { v4Shipped: [], v4NewCartons: [], v5: [] };
  let twoTruckDays = 0;
  for (const seed of seeds) {
    const day: Day = generateDay(seed);
    const plan = approximateDispatch(day, "bench");
    if (plan.trucks.length > 1) twoTruckDays++;
    for (const t of plan.trucks) {
      const ids = new Set(t.order);
      const boxes = day.boxes.filter((b) => ids.has(b.stopId));
      out.v4Shipped.push(runV4(oldSizes(boxes), t.order));
      out.v4NewCartons.push(runV4(boxes, t.order));
      out.v5.push(runV5(boxes, t.order));
    }
  }
  const result = {
    days: seeds.length,
    twoTruckDays,
    v4Shipped: summarise(out.v4Shipped),
    v4NewCartons: summarise(out.v4NewCartons),
    v5: summarise(out.v5),
  };
  writeFileSync("bench/results-v5.json", JSON.stringify(result, null, 2) + "\n");
  for (const k of ["v4Shipped", "v4NewCartons", "v5"] as const) {
    const s = result[k];
    console.log(
      `${k}: trucks ${s.trucks}, loaded ${s.boxesLoaded}, left ${s.boxesLeft} (${s.trucksWithBoxesLeft} trucks), cube ${pc(s.meanCube)} (max ${pc(s.maxCube)}), ` +
        `payload ${pc(s.meanPayload)}, loose boxes ${s.looseBoxes} (${pc(s.looseBoxShare)}, ${s.looseSides} sides, ${s.trucksWithLooseBoxes} trucks), tippy ${s.tippy}, ` +
        `airbags/truck ${s.airbagsPerTruck.toFixed(1)}, void pieces/truck ${s.voidPiecesPerTruck.toFixed(1)}, void ${pc(s.voidShareMean)}, bars/truck ${s.barsPerTruck.toFixed(1)}, ` +
        `ms p50 ${s.msP50.toFixed(0)} p95 ${s.msP95.toFixed(0)} max ${s.msMax.toFixed(0)}`,
    );
  }
  console.log(`days ${result.days}, two-truck days ${twoTruckDays}`);
});
