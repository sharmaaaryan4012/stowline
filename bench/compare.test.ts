/**
 * Packer v1 (contiguous stop zones) against v2 (multi-drop accessibility), on the 34 days with
 * cached openrouteservice routes plus a heavy-day set. Writes bench/results.json.
 * (Kept as the record of the v2 change; v3 is measured by bench/compare-v3.test.ts.)
 *
 *   npx vitest run -c bench/vitest.config.mts
 */
import { writeFileSync } from "node:fs";
import { readFileSync, existsSync } from "node:fs";
import { it } from "vitest";

import { generateDay } from "../lib/generate";
import { packTrailer } from "./pack-v2";
import { TRAILER_53 } from "../lib/packing/trailer";
import { approximateOrder, stopSetKey } from "../lib/route/fallback";
import type { Day } from "../lib/types";
import { packTrailer as packV1 } from "./pack-v1";

const CACHED_SEEDS = [...Array.from({ length: 31 }, (_, i) => dateSeed(i)), 42, 777, 123456];
function dateSeed(i: number) {
  const d = new Date(Date.UTC(2026, 11, 3 + i));
  return Number(`${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}${String(d.getUTCDate()).padStart(2, "0")}`);
}

function routeFor(day: Day): { order: string[]; cached: boolean } {
  const f = `data/route-cache/${stopSetKey(day.depot, day.stops)}.json`;
  if (existsSync(f)) return { order: JSON.parse(readFileSync(f, "utf8")).order, cached: true };
  return { order: approximateOrder(day.depot, day.stops).map((s) => s.id), cached: false };
}

/** Heavy days: of seeds 1 to 3000, the 20 whose freight needs the most of the trailer (cube or payload). */
function heavySeeds() {
  const cube = TRAILER_53.length * TRAILER_53.width * TRAILER_53.height;
  const demand: Array<[number, number]> = [];
  for (let s = 1; s <= 3000; s++) {
    const d = generateDay(s);
    const v = d.boxes.reduce((a, b) => a + b.l * b.w * b.h, 0) / cube;
    const w = d.boxes.reduce((a, b) => a + b.weight, 0) / TRAILER_53.maxPayloadKg;
    demand.push([s, Math.max(v, w)]);
  }
  return demand.sort((a, b) => b[1] - a[1]).slice(0, 20).map(([s]) => s);
}

function time<T>(f: () => T): { out: T; ms: number } {
  const runs: number[] = [];
  let out!: T;
  for (let i = 0; i < 3; i++) {
    const t = performance.now();
    out = f();
    runs.push(performance.now() - t);
  }
  return { out, ms: runs.sort((a, b) => a - b)[1] };
}

it("compares v1 and v2", () => {
  const rows = [];
  const sets: Array<[string, number[]]> = [["cached", CACHED_SEEDS], ["heavy", heavySeeds()]];
  for (const [set, seeds] of sets)
    for (const seed of seeds) {
      const day = generateDay(seed);
      const { order, cached } = routeFor(day);
      const a = time(() => packV1(day.boxes, order));
      const b = time(() => packTrailer(day.boxes, order));
      const one = packTrailer(day.boxes, order, undefined, { attempts: 1 });
      const demandCube = day.boxes.reduce((s, x) => s + x.l * x.w * x.h, 0) / (TRAILER_53.length * TRAILER_53.width * TRAILER_53.height);
      const demandKg = day.boxes.reduce((s, x) => s + x.weight, 0) / TRAILER_53.maxPayloadKg;
      rows.push({
        set, seed, cachedRoute: cached, boxes: day.boxes.length, stops: day.stops.length, demandCube, demandKg,
        v1: { placed: a.out.placements.length, overflow: a.out.overflow.length, cube: a.out.volumeUtil, payload: a.out.weightUtil, cogInBand: a.out.cogInBand, ms: a.ms },
        v2: { placed: b.out.placements.length, overflow: b.out.overflow.length, cube: b.out.volumeUtil, payload: b.out.weightUtil, cogInBand: b.out.cogInBand, binding: b.out.binding, ms: b.ms },
        v2single: { overflow: one.overflow.length, cube: one.volumeUtil },
      });
    }
  writeFileSync("bench/results.json", JSON.stringify(rows, null, 1));
});
