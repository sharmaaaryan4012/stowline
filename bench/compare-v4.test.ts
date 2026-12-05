/**
 * Historical: the live packer is now v5 (see compare-v5), so rerunning this measures v5 where it
 * calls lib/, and "wideGaps" then counts void-fill blocks. The committed results JSON is as measured.
 *
 * Packer v4 against v3. v3 is read from bench/results-v3.json (as shipped: v3 packer, trucks
 * planned to 60% of the cube); v4 is measured here with the current dispatch (65%) on the same
 * days: the 32 days with cached openrouteservice routes and the 20 heaviest of seeds 1 to 3000.
 * Then both packers on one trailer for days binned by how much of the trailer their cartons fill
 * (25 days per bin from seeds 1 to 4000, payload under 95%). Writes bench/results-v4.json.
 *
 *   npx vitest run -c bench/vitest.config.mts --root . bench/compare-v4.test.ts
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { it } from "vitest";

import { approximateDispatch, dispatchKey, PLAN_CUBE_SHARE } from "../lib/dispatch";
import { generateDay } from "../lib/generate";
import { buildModel } from "../lib/model";
import { packTrailer } from "../lib/packing/pack";
import { TRAILER_53 } from "../lib/packing/trailer";
import { approximateOrder } from "../lib/route/fallback";
import type { Day, RoutePlan } from "../lib/types";
import { loadQuality } from "./metrics";
import { packTrailer as packV3 } from "./pack-v3";

const CUBE = TRAILER_53.length * TRAILER_53.width * TRAILER_53.height;

interface TruckRow {
  stops: number;
  boxes: number;
  cube: number;
  payload: number;
  overflow: number;
  airbags: number;
  loadBars: number;
  wideGaps: number;
  cogInBand: boolean;
  q: ReturnType<typeof loadQuality>;
}
interface V3Row {
  set: "cached" | "heavy";
  seed: number;
  boxes: number;
  v3: { trucks: TruckRow[]; ms: number };
}

function routing(day: Day): { plan: RoutePlan; cached: boolean } {
  const f = `data/route-cache/${dispatchKey(day)}.json`;
  if (existsSync(f)) return { plan: JSON.parse(readFileSync(f, "utf8")), cached: true };
  return { plan: approximateDispatch(day, "bench"), cached: false };
}

function median(f: () => void) {
  const runs: number[] = [];
  for (let i = 0; i < 3; i++) {
    const t = performance.now();
    f();
    runs.push(performance.now() - t);
  }
  return runs.sort((a, b) => a - b)[1];
}

const sum = (a: number[]) => a.reduce((s, x) => s + x, 0);
const mean = (a: number[]) => sum(a) / Math.max(1, a.length);
const q = (a: number[], f: number) => a.slice().sort((x, y) => x - y)[Math.floor(f * (a.length - 1))];
const pc = (x: number) => `${(x * 100).toFixed(1)}%`;

function summary(label: string, days: Array<{ trucks: TruckRow[]; ms: number }>) {
  const t = days.flatMap((d) => d.trucks);
  const placed = sum(t.map((x) => x.q.boxes));
  return (
    `  ${label}: trucks ${t.length} (${days.filter((d) => d.trucks.length > 1).length} two-truck days); ` +
    `left at dock ${sum(t.map((x) => x.overflow))} on ${days.filter((d) => d.trucks.some((x) => x.overflow)).length} days; ` +
    `cube per truck ${pc(mean(t.map((x) => x.cube)))} (max ${pc(Math.max(...t.map((x) => x.cube)))}); ` +
    `payload ${pc(mean(t.map((x) => x.payload)))}; open floor ${pc(mean(t.map((x) => x.q.openFloor)))}; ` +
    `open-sided ${pc(sum(t.map((x) => x.q.unbracedSide)) / placed)}; wide gaps/truck ${mean(t.map((x) => x.wideGaps)).toFixed(1)}; ` +
    `airbags/truck ${mean(t.map((x) => x.airbags)).toFixed(0)}; load bars/truck ${mean(t.map((x) => x.loadBars)).toFixed(1)}; ` +
    `CoG in band ${t.filter((x) => x.cogInBand).length}/${t.length}; ms p50 ${q(days.map((d) => d.ms), 0.5).toFixed(0)} max ${Math.max(...days.map((d) => d.ms)).toFixed(0)}`
  );
}

it("compares v3 and v4", () => {
  const v3rows: V3Row[] = JSON.parse(readFileSync("bench/results-v3.json", "utf8"));
  const rows = [];
  for (const r of v3rows) {
    const day = generateDay(r.seed);
    const { plan, cached } = routing(day);
    let m = buildModel(day, plan);
    const ms = median(() => (m = buildModel(day, plan)));
    const trucks: TruckRow[] = m.trucks.map((t) => ({
      stops: t.stops.length,
      boxes: t.day.boxes.length,
      cube: t.plan.volumeUtil,
      payload: t.plan.weightUtil,
      overflow: t.plan.overflow.length,
      airbags: t.plan.securement.airbags.length,
      loadBars: t.plan.securement.loadBars.length,
      wideGaps: t.plan.securement.voidFill.length,
      cogInBand: t.plan.cogInBand,
      q: loadQuality(t.plan),
    }));
    rows.push({ set: r.set, seed: r.seed, cachedRoute: cached, boxes: r.boxes, v3: r.v3, v4: { trucks, ms } });
  }

  // One trailer, binned by demand.
  const demand: Array<[number, number, number]> = [];
  for (let s = 1; s <= 4000; s++) {
    const d = generateDay(s);
    demand.push([s, d.boxes.reduce((a, b) => a + b.l * b.w * b.h, 0) / CUBE, d.boxes.reduce((a, b) => a + b.weight, 0) / TRAILER_53.maxPayloadKg]);
  }
  const bins = [];
  for (const [lo, hi] of [[0.55, 0.6], [0.6, 0.65], [0.65, 0.7], [0.7, 0.75]]) {
    const seeds = demand.filter((r) => r[1] >= lo && r[1] < hi && r[2] < 0.95).slice(0, 25).map((r) => r[0]);
    const per = seeds.map((seed) => {
      const d = generateDay(seed);
      const order = approximateOrder(d.depot, d.stops).map((s) => s.id);
      let t = performance.now();
      const a = packV3(d.boxes, order);
      const ms3 = performance.now() - t;
      t = performance.now();
      const b = packTrailer(d.boxes, order);
      const ms4 = performance.now() - t;
      return { seed, v3: { fits: !a.overflow.length, cube: a.volumeUtil, ms: ms3 }, v4: { fits: !b.overflow.length, cube: b.volumeUtil, ms: ms4 } };
    });
    bins.push({ lo, hi, days: per });
  }
  writeFileSync("bench/results-v4.json", JSON.stringify({ planCubeShare: PLAN_CUBE_SHARE, dispatch: rows, oneTrailer: bins }, null, 1));

  const out: string[] = [];
  for (const set of ["cached", "heavy"]) {
    const r = rows.filter((x) => x.set === set);
    out.push(`${set}: ${r.length} days, ${sum(r.map((x) => x.boxes))} boxes, ${r.filter((x) => x.cachedRoute).length} with cached ORS routes`);
    out.push(summary("v3 (60% plan)", r.map((x) => x.v3)));
    out.push(summary(`v4 (${PLAN_CUBE_SHARE * 100}% plan)`, r.map((x) => x.v4)));
  }
  out.push("one trailer, 25 days per demand bin:");
  for (const b of bins) {
    const n = b.days.length;
    const side = (k: "v3" | "v4") =>
      `${k} fits ${b.days.filter((d) => d[k].fits).length}/${n}, cube ${pc(mean(b.days.map((d) => d[k].cube)))}, ms p50 ${q(b.days.map((d) => d[k].ms), 0.5).toFixed(0)} max ${Math.max(...b.days.map((d) => d[k].ms)).toFixed(0)}`;
    out.push(`  ${pc(b.lo)} to ${pc(b.hi)}: ${side("v3")} | ${side("v4")}`);
  }
  process.stdout.write(`\n${out.join("\n")}\n`);
});
