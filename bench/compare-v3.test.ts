/**
 * Historical: the live packer is now v5 (see compare-v5), so rerunning this measures v5 where it
 * calls lib/, and "wideGaps" then counts void-fill blocks. The committed results JSON is as measured.
 *
 * Packer v2 on one trailer (overflow listed for a second) against v3 with dispatch (one or two
 * trucks, each with its own stops, route and load plan), on the 32 days with cached
 * openrouteservice routes and the 20 heaviest of seeds 1 to 3000. Also the generator's demand
 * distribution over seeds 1 to 1000. Writes bench/results-v3.json and prints a summary.
 *
 *   npx vitest run -c bench/vitest.config.mts --root . bench/compare-v3.test.ts
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { it } from "vitest";

import { approximateDispatch, dispatchKey, PLAN_PAYLOAD_SHARE, truckCapacity, trucksNeeded } from "../lib/dispatch";
import { generateDay } from "../lib/generate";
import { buildModel } from "../lib/model";
import { TRAILER_53 } from "../lib/packing/trailer";
import { approximateOrder } from "../lib/route/fallback";
import type { Day, RoutePlan } from "../lib/types";
import { loadQuality } from "./metrics";
import { packTrailer as packV2 } from "./pack-v2";

const CUBE = TRAILER_53.length * TRAILER_53.width * TRAILER_53.height;

function dateSeed(i: number) {
  const d = new Date(Date.UTC(2026, 11, 3 + i));
  return Number(`${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}${String(d.getUTCDate()).padStart(2, "0")}`);
}
const CACHED = Array.from({ length: 32 }, (_, i) => dateSeed(i));

function heavySeeds() {
  const rows: Array<[number, number]> = [];
  for (let s = 1; s <= 3000; s++) {
    const d = generateDay(s);
    const v = d.boxes.reduce((a, b) => a + b.l * b.w * b.h, 0) / CUBE;
    const w = d.boxes.reduce((a, b) => a + b.weight, 0) / TRAILER_53.maxPayloadKg;
    rows.push([s, Math.max(v, w)]);
  }
  return rows.sort((a, b) => b[1] - a[1]).slice(0, 20).map(([s]) => s);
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

it("compares v2 and v3", () => {
  const rows = [];
  for (const [set, seeds] of [["cached", CACHED], ["heavy", heavySeeds()]] as const)
    for (const seed of seeds) {
      const day = generateDay(seed);
      const order = approximateOrder(day.depot, day.stops).map((s) => s.id);
      let v2 = packV2(day.boxes, order);
      const v2ms = median(() => (v2 = packV2(day.boxes, order)));
      const v2q = loadQuality(v2);
      const { plan, cached } = routing(day);
      let m = buildModel(day, plan);
      const v3ms = median(() => (m = buildModel(day, plan)));
      const trucks = m.trucks.map((t) => ({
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
      rows.push({
        set, seed, cachedRoute: cached, boxes: day.boxes.length, stops: day.stops.length,
        demandCube: day.boxes.reduce((s, b) => s + b.l * b.w * b.h, 0) / CUBE,
        demandKg: day.boxes.reduce((s, b) => s + b.weight, 0) / TRAILER_53.maxPayloadKg,
        v2: { placed: v2.placements.length, overflow: v2.overflow.length, cube: v2.volumeUtil, payload: v2.weightUtil, cogInBand: v2.cogInBand, ms: v2ms, q: v2q },
        v3: { trucks, ms: v3ms },
      });
    }
  writeFileSync("bench/results-v3.json", JSON.stringify(rows, null, 1));

  const out: string[] = [];
  for (const set of ["cached", "heavy"]) {
    const r = rows.filter((x) => x.set === set);
    const t3 = r.flatMap((x) => x.v3.trucks);
    const placed3 = sum(t3.map((t) => t.q.boxes));
    const placed2 = sum(r.map((x) => x.v2.placed));
    out.push(
      `${set}: ${r.length} days, ${sum(r.map((x) => x.boxes))} boxes, ${r.filter((x) => x.cachedRoute).length} with cached ORS routes`,
      `  v2 one trailer: placed ${placed2}, overflow ${sum(r.map((x) => x.v2.overflow))} on ${r.filter((x) => x.v2.overflow).length} days; cube ${pc(mean(r.map((x) => x.v2.cube)))} (max ${pc(Math.max(...r.map((x) => x.v2.cube)))}); payload ${pc(mean(r.map((x) => x.v2.payload)))}; open floor ${pc(mean(r.map((x) => x.v2.q.openFloor)))}; unbraced fore ${pc(sum(r.map((x) => x.v2.q.unbracedFore)) / placed2)}, side ${pc(sum(r.map((x) => x.v2.q.unbracedSide)) / placed2)}; trapped ${mean(r.map((x) => x.v2.q.trappedFt3)).toFixed(0)} ft3; ms p50 ${q(r.map((x) => x.v2.ms), 0.5).toFixed(0)} max ${Math.max(...r.map((x) => x.v2.ms)).toFixed(0)}`,
      `  v3 dispatch: trucks ${t3.length} (${r.filter((x) => x.v3.trucks.length > 1).length} two-truck days); placed ${placed3}, overflow ${sum(t3.map((t) => t.overflow))} on ${r.filter((x) => x.v3.trucks.some((t) => t.overflow)).length} days; cube per truck ${pc(mean(t3.map((t) => t.cube)))} (max ${pc(Math.max(...t3.map((t) => t.cube)))}); payload ${pc(mean(t3.map((t) => t.payload)))} (max ${pc(Math.max(...t3.map((t) => t.payload)))}); open floor ${pc(mean(t3.map((t) => t.q.openFloor)))}; unbraced fore ${pc(sum(t3.map((t) => t.q.unbracedFore)) / placed3)}, side ${pc(sum(t3.map((t) => t.q.unbracedSide)) / placed3)}; trapped ${mean(t3.map((t) => t.q.trappedFt3)).toFixed(0)} ft3; airbags/truck ${mean(t3.map((t) => t.airbags)).toFixed(0)}; load bars/truck ${mean(t3.map((t) => t.loadBars)).toFixed(1)}; wide gaps/truck ${mean(t3.map((t) => t.wideGaps)).toFixed(1)}; CoG in band ${t3.filter((t) => t.cogInBand).length}/${t3.length}; ms p50 ${q(r.map((x) => x.v3.ms), 0.5).toFixed(0)} max ${Math.max(...r.map((x) => x.v3.ms)).toFixed(0)}`,
    );
  }

  // Generator demand over seeds 1 to 1000.
  const cap = truckCapacity();
  const cube: number[] = [];
  const kg: number[] = [];
  let two = 0;
  let payloadBound = 0;
  for (let s = 1; s <= 1000; s++) {
    const d = generateDay(s);
    cube.push(d.boxes.reduce((a, b) => a + b.l * b.w * b.h, 0) / CUBE);
    kg.push(d.boxes.reduce((a, b) => a + b.weight, 0) / TRAILER_53.maxPayloadKg);
    if (trucksNeeded(d) > 1) two++;
    if (kg[kg.length - 1] > PLAN_PAYLOAD_SHARE) payloadBound++;
  }
  out.push(
    `generator, seeds 1 to 1000: two-truck days ${pc(two / 1000)}; days over ${pc(PLAN_PAYLOAD_SHARE)} of payload ${pc(payloadBound / 1000)}; carton cube / trailer p10 ${pc(q(cube, 0.1))} p50 ${pc(q(cube, 0.5))} p90 ${pc(q(cube, 0.9))} max ${pc(Math.max(...cube))}; weight / payload p10 ${pc(q(kg, 0.1))} p50 ${pc(q(kg, 0.5))} p90 ${pc(q(kg, 0.9))} max ${pc(Math.max(...kg))}; planned truck ${(cap.cube / 1728).toFixed(0)} ft3, ${cap.kg.toFixed(0)} kg`,
  );
  process.stdout.write(`\n${out.join("\n")}\n`);
});
