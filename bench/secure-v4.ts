import type { Placement } from "./pack-v4";
import type { TrailerSpec } from "../lib/packing/trailer";

/**
 * How the load is held in place once it is packed, the way a dry van is secured in practice:
 * freight in contact with the walls and with each other, dunnage airbags in the gaps that are
 * left, and a load bar (load lock) across the open face of the load. A bar also goes at the face
 * left behind after each stop, so the rest of the load stays braced for the next leg.
 */
export interface Airbag {
  x: number;
  y: number;
  z: number;
  l: number;
  w: number;
  h: number;
  /** which way the gap runs: across the trailer (between boxes or at a sidewall) or along it */
  axis: "y" | "x";
}

export interface LoadBar {
  /** the bar is set after this stop's freight is off; null = the bar at the doors for departure */
  afterStopId: string | null;
  /** inches from the nose */
  x: number;
  /** heights of the bars across the face, inches from the floor */
  heights: number[];
}

export interface Securement {
  airbags: Airbag[];
  loadBars: LoadBar[];
  /** gaps wider than an airbag can fill (blocked with void fill in practice) */
  wideGaps: number;
}

/** Gaps narrower than this are tight enough; boxes are in contact or "sufficiently close". */
export const MIN_GAP = 3;
/** A typical large dunnage bag fills a gap up to about this wide. */
export const MAX_BAG_GAP = 18;

const EPS = 1e-6;
const ov = (a0: number, a1: number, b0: number, b1: number) => Math.min(a1, b1) - Math.max(a0, b0) > EPS;

export function secureLoad(placements: readonly Placement[], stopOrder: readonly string[], trailer: TrailerSpec): Securement {
  const bags: Airbag[] = [];
  let wideGaps = 0;
  const add = (b: Airbag) => {
    // Gaps found from two boxes facing the same space give the same bag: keep one.
    for (const o of bags)
      if (ov(b.x, b.x + b.l, o.x, o.x + o.l) && ov(b.y, b.y + b.w, o.y, o.y + o.w) && ov(b.z, b.z + b.h, o.z, o.z + o.h)) return;
    bags.push(b);
  };
  const loadStart = placements.reduce((m, p) => Math.min(m, p.x), trailer.length);

  for (const p of placements) {
    // Across the trailer: the gap to the next box on the right, or to the sidewall.
    let right = trailer.width - (p.y + p.w);
    let left = p.y;
    let fore = p.x - loadStart;
    for (const o of placements) {
      if (o === p) continue;
      if (ov(p.x, p.x + p.l, o.x, o.x + o.l) && ov(p.z, p.z + p.h, o.z, o.z + o.h)) {
        if (o.y >= p.y + p.w - EPS) right = Math.min(right, o.y - (p.y + p.w));
        if (o.y + o.w <= p.y + EPS) left = Math.min(left, p.y - (o.y + o.w));
      }
      if (ov(p.y, p.y + p.w, o.y, o.y + o.w) && ov(p.z, p.z + p.h, o.z, o.z + o.h) && o.x + o.l <= p.x + EPS) fore = Math.min(fore, p.x - (o.x + o.l));
    }
    const side = (gap: number, y: number) => {
      if (gap <= MIN_GAP) return;
      if (gap > MAX_BAG_GAP) return void wideGaps++;
      add({ x: p.x, y, z: p.z, l: p.l, w: gap, h: p.h, axis: "y" });
    };
    side(right, p.y + p.w);
    if (left === p.y) side(left, 0); // only the sidewall gap; box-to-box gaps are found from the box on the left
    if (fore > MIN_GAP) {
      if (fore > MAX_BAG_GAP) wideGaps++;
      else add({ x: p.x - fore, y: p.y, z: p.z, l: fore, w: p.w, h: p.h, axis: "x" });
    }
  }

  // One bag fills a whole gap: merge bags that share the same gap and touch or overlap.
  const free = (b: Airbag) =>
    placements.every((p) => !(ov(b.x, b.x + b.l, p.x, p.x + p.l) && ov(b.y, b.y + b.w, p.y, p.y + p.w) && ov(b.z, b.z + b.h, p.z, p.z + p.h)));
  for (let merged = true; merged; ) {
    merged = false;
    outer: for (let i = 0; i < bags.length; i++)
      for (let j = i + 1; j < bags.length; j++) {
        const a = bags[i];
        const b = bags[j];
        if (a.axis !== b.axis) continue;
        const sameGap = a.axis === "y" ? Math.abs(a.y - b.y) < 1 && Math.abs(a.w - b.w) < 1 : Math.abs(a.x - b.x) < 1 && Math.abs(a.l - b.l) < 1;
        if (!sameGap) continue;
        const touch = (a0: number, a1: number, b0: number, b1: number) => Math.min(a1, b1) - Math.max(a0, b0) > -EPS;
        if (!touch(a.x, a.x + a.l, b.x, b.x + b.l) || !touch(a.y, a.y + a.w, b.y, b.y + b.w) || !touch(a.z, a.z + a.h, b.z, b.z + b.h)) continue;
        const x = Math.min(a.x, b.x);
        const y = Math.min(a.y, b.y);
        const z = Math.min(a.z, b.z);
        const u: Airbag = { x, y, z, l: Math.max(a.x + a.l, b.x + b.l) - x, w: Math.max(a.y + a.w, b.y + b.w) - y, h: Math.max(a.z + a.h, b.z + b.h) - z, axis: a.axis };
        if (!free(u)) continue;
        bags[i] = u;
        bags.splice(j, 1);
        merged = true;
        break outer;
      }
  }

  // Load bars: at the doors-side face of the whole load, and at the face left after each stop.
  const bars: LoadBar[] = [];
  const faceOf = (rest: readonly Placement[]) => {
    const x = rest.reduce((m, p) => Math.max(m, p.x + p.l), 0);
    const top = rest.filter((p) => p.x + p.l >= x - 12).reduce((m, p) => Math.max(m, p.z + p.h), 0);
    const heights = top > 48 ? [24, Math.round(top - 12)] : [Math.round(top / 2)];
    return { x, heights };
  };
  if (placements.length) bars.push({ afterStopId: null, ...faceOf(placements) });
  for (let k = 0; k < stopOrder.length - 1; k++) {
    const gone = new Set(stopOrder.slice(0, k + 1));
    const rest = placements.filter((p) => !gone.has(p.stopId));
    if (!rest.length) break;
    const face = faceOf(rest);
    const prev = bars[bars.length - 1];
    if (prev && Math.abs(prev.x - face.x) < 1) continue; // the bar already there still holds the face
    bars.push({ afterStopId: stopOrder[k], ...face });
  }

  return { airbags: bags, loadBars: bars, wideGaps };
}
