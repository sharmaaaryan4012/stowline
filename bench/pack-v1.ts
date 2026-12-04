// Version 1 of the packer (one contiguous zone per stop), kept only so bench/compare.test.ts can measure v1 against v2.
import { TRAILER_53, type TrailerSpec } from "../lib/packing/trailer";

/** The box fields the packer needs. `Box` from lib/types satisfies this. */
export interface PackBox {
  id: string;
  stopId: string;
  l: number;
  w: number;
  h: number;
  weight: number;
  fragile: boolean;
  highValue: boolean;
  maxStackKg: number;
}

export interface Placement {
  boxId: string;
  stopId: string;
  /** load sequence index, 0 = first box into the trailer */
  step: number;
  x: number;
  y: number;
  z: number;
  /** oriented footprint and height, inches */
  l: number;
  w: number;
  h: number;
  /** true when the box was yawed 90 degrees */
  rotated: boolean;
  weight: number;
  /** fraction of the base resting on the floor or other boxes */
  support: number;
  /** ids of the boxes directly underneath */
  restsOn: string[];
}

export type OverflowReason = "payload" | "space";

export interface OverflowBox {
  boxId: string;
  stopId: string;
  reason: OverflowReason;
}

export interface Zone {
  stopId: string;
  xStart: number;
  xEnd: number;
}

export interface LoadPlan {
  trailer: TrailerSpec;
  placements: Placement[];
  overflow: OverflowBox[];
  zones: Zone[];
  totalWeightKg: number;
  volumeUtil: number;
  weightUtil: number;
  /** longitudinal centre of gravity, inches from the nose */
  cogX: number;
  cogFraction: number;
  cogInBand: boolean;
  /** share of cargo weight carried by the trailer tandems (rest by the kingpin) */
  tandemShare: number;
  /** inches the whole load was moved toward the door to bring the CoG into band */
  shiftIn: number;
}

export interface PackOptions {
  /** minimum fraction of a box's base that must be supported (default 0.75) */
  minSupport?: number;
}

const EPS = 1e-6;

interface Internal extends Placement {
  maxStackKg: number;
  loadAboveKg: number;
  noStack: boolean;
  supporters: Array<{ idx: number; share: number }>;
}

interface Point {
  x: number;
  y: number;
  z: number;
}

function overlap1d(a0: number, a1: number, b0: number, b1: number) {
  return Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));
}

/** Within a stop: sturdy before fragile / high value, then heavy first, then big first. */
export function zoneOrder(a: PackBox, b: PackBox): number {
  const fa = a.fragile || a.highValue ? 1 : 0;
  const fb = b.fragile || b.highValue ? 1 : 0;
  if (fa !== fb) return fa - fb;
  if (a.weight !== b.weight) return b.weight - a.weight;
  const va = a.l * a.w * a.h;
  const vb = b.l * b.w * b.h;
  if (va !== vb) return vb - va;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/**
 * Pack boxes into one trailer.
 *
 * stopOrder is the delivery order. Freight for the last stop goes in first
 * (at the nose) and each stop occupies a contiguous slice of the length, so
 * every stop's freight is at the door when the truck gets there (LIFO).
 * Within a stop the packer uses extreme points with yaw-only rotation.
 */
export function packTrailer(
  boxes: readonly PackBox[],
  stopOrder: readonly string[],
  trailer: TrailerSpec = TRAILER_53,
  options: PackOptions = {},
): LoadPlan {
  const minSupport = options.minSupport ?? 0.75;
  const placed: Internal[] = [];
  const overflow: OverflowBox[] = [];
  const zones: Zone[] = [];
  let totalWeight = 0;
  let zoneStart = 0;

  const byStop = new Map<string, PackBox[]>();
  for (const b of boxes) {
    const list = byStop.get(b.stopId) ?? [];
    list.push(b);
    byStop.set(b.stopId, list);
  }
  // Boxes for stops that are not on the route cannot be sequenced: report them.
  for (const b of boxes) if (!stopOrder.includes(b.stopId)) overflow.push({ boxId: b.id, stopId: b.stopId, reason: "space" });

  for (const stopId of [...stopOrder].reverse()) {
    const items = (byStop.get(stopId) ?? []).slice().sort(zoneOrder);
    const zone: Internal[] = [];
    const zoneIdx: number[] = [];
    let points: Point[] = [{ x: zoneStart, y: 0, z: 0 }];

    for (const box of items) {
      if (totalWeight + box.weight > trailer.maxPayloadKg + EPS) {
        overflow.push({ boxId: box.id, stopId, reason: "payload" });
        continue;
      }

      const orients: Array<[number, number, boolean]> = [[box.l, box.w, false]];
      if (box.l !== box.w) orients.push([box.w, box.l, true]);

      let best: { p: Point; L: number; W: number; rotated: boolean; support: number; supporters: Array<{ idx: number; share: number }>; score: number[] } | null = null;

      for (const p of points) {
        for (const [L, W, rotated] of orients) {
          if (p.x < zoneStart - EPS) continue;
          if (p.x + L > trailer.length + EPS || p.y + W > trailer.width + EPS || p.z + box.h > trailer.height + EPS) continue;

          const score = [p.x + L, p.z, p.y, p.x];
          if (best && !lexLess(score, best.score)) continue;

          let collides = false;
          for (const o of zone) {
            if (
              overlap1d(p.x, p.x + L, o.x, o.x + o.l) > EPS &&
              overlap1d(p.y, p.y + W, o.y, o.y + o.w) > EPS &&
              overlap1d(p.z, p.z + box.h, o.z, o.z + o.h) > EPS
            ) {
              collides = true;
              break;
            }
          }
          if (collides) continue;

          let support = 1;
          const supporters: Array<{ idx: number; share: number }> = [];
          if (p.z > EPS) {
            let area = 0;
            let blocked = false;
            const touching: Array<{ idx: number; a: number }> = [];
            for (let k = 0; k < zone.length; k++) {
              const o = zone[k];
              if (Math.abs(o.z + o.h - p.z) > EPS) continue;
              const a = overlap1d(p.x, p.x + L, o.x, o.x + o.l) * overlap1d(p.y, p.y + W, o.y, o.y + o.w);
              if (a <= EPS) continue;
              if (o.noStack) {
                blocked = true;
                break;
              }
              area += a;
              touching.push({ idx: zoneIdx[k], a });
            }
            if (blocked) continue;
            support = area / (L * W);
            if (support < minSupport - EPS) continue;
            for (const t of touching) supporters.push({ idx: t.idx, share: t.a / area });
            if (!loadFits(placed, supporters, box.weight)) continue;
          }

          best = { p, L, W, rotated, support, supporters, score };
        }
      }

      if (!best) {
        overflow.push({ boxId: box.id, stopId, reason: "space" });
        continue;
      }

      const { p, L, W, rotated, support, supporters } = best;
      const rec: Internal = {
        boxId: box.id,
        stopId,
        step: placed.length,
        x: p.x,
        y: p.y,
        z: p.z,
        l: L,
        w: W,
        h: box.h,
        rotated,
        weight: box.weight,
        support: Math.min(1, support),
        restsOn: supporters.map((s) => placed[s.idx].boxId),
        maxStackKg: box.maxStackKg,
        loadAboveKg: 0,
        noStack: box.fragile || box.highValue,
        supporters,
      };
      applyLoad(placed, supporters, box.weight);
      placed.push(rec);
      zone.push(rec);
      zoneIdx.push(rec.step);
      totalWeight += box.weight;
      points = nextPoints(points, rec, zone);
    }

    const xEnd = zone.reduce((m, o) => Math.max(m, o.x + o.l), zoneStart);
    zones.push({ stopId, xStart: zoneStart, xEnd });
    zoneStart = xEnd;
  }

  // Centre of gravity, then move the whole load toward the door if it sits too far forward.
  let cogX = totalWeight > 0 ? placed.reduce((s, o) => s + o.weight * (o.x + o.l / 2), 0) / totalWeight : trailer.length / 2;
  const loadEnd = zones.reduce((m, z) => Math.max(m, z.xEnd), 0);
  let shiftIn = 0;
  const bandMin = trailer.cogBand[0] * trailer.length;
  if (totalWeight > 0 && cogX < bandMin) {
    shiftIn = Math.min(Math.floor(trailer.length - loadEnd), Math.ceil(bandMin - cogX));
    if (shiftIn > 0) {
      for (const o of placed) o.x += shiftIn;
      for (const z of zones) {
        z.xStart += shiftIn;
        z.xEnd += shiftIn;
      }
      cogX += shiftIn;
    } else shiftIn = 0;
  }

  const volume = placed.reduce((s, o) => s + o.l * o.w * o.h, 0);
  const cogFraction = cogX / trailer.length;
  const tandemShare = Math.min(1, Math.max(0, (cogX - trailer.kingpinX) / (trailer.tandemX - trailer.kingpinX)));

  return {
    trailer,
    placements: placed.map((o) => ({
      boxId: o.boxId,
      stopId: o.stopId,
      step: o.step,
      x: o.x,
      y: o.y,
      z: o.z,
      l: o.l,
      w: o.w,
      h: o.h,
      rotated: o.rotated,
      weight: o.weight,
      support: o.support,
      restsOn: o.restsOn,
    })),
    overflow,
    zones,
    totalWeightKg: Math.round(totalWeight * 10) / 10,
    volumeUtil: volume / (trailer.length * trailer.width * trailer.height),
    weightUtil: totalWeight / trailer.maxPayloadKg,
    cogX,
    cogFraction,
    cogInBand: cogFraction >= trailer.cogBand[0] - EPS && cogFraction <= trailer.cogBand[1] + EPS,
    tandemShare,
    shiftIn,
  };
}

function lexLess(a: number[], b: number[]) {
  for (let i = 0; i < a.length; i++) {
    if (a[i] < b[i] - EPS) return true;
    if (a[i] > b[i] + EPS) return false;
  }
  return false;
}

/** Would adding `kg` on top of these supporters exceed any stack limit, all the way down? */
function loadFits(placed: Internal[], supporters: Array<{ idx: number; share: number }>, kg: number): boolean {
  for (const s of supporters) {
    const o = placed[s.idx];
    const add = kg * s.share;
    if (o.loadAboveKg + add > o.maxStackKg + EPS) return false;
    if (!loadFits(placed, o.supporters, add)) return false;
  }
  return true;
}

function applyLoad(placed: Internal[], supporters: Array<{ idx: number; share: number }>, kg: number) {
  for (const s of supporters) {
    const o = placed[s.idx];
    const add = kg * s.share;
    o.loadAboveKg += add;
    applyLoad(placed, o.supporters, add);
  }
}

/** Add the three extreme points of a new box, each also dropped to the surface below it. */
function nextPoints(points: Point[], b: Internal, zone: Internal[]): Point[] {
  const cand: Point[] = [
    { x: b.x + b.l, y: b.y, z: b.z },
    { x: b.x, y: b.y + b.w, z: b.z },
    { x: b.x, y: b.y, z: b.z + b.h },
  ];
  for (const c of cand.slice(0, 2)) {
    if (c.z <= EPS) continue;
    let floor = 0;
    for (const o of zone) {
      const top = o.z + o.h;
      if (top <= c.z + EPS && top > floor && c.x >= o.x - EPS && c.x < o.x + o.l - EPS && c.y >= o.y - EPS && c.y < o.y + o.w - EPS) floor = top;
    }
    if (floor < c.z - EPS) cand.push({ x: c.x, y: c.y, z: floor });
  }

  const seen = new Set<string>();
  const out: Point[] = [];
  for (const p of [...points, ...cand]) {
    const key = `${p.x.toFixed(3)},${p.y.toFixed(3)},${p.z.toFixed(3)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    // Drop points that now sit inside the new box.
    if (p.x >= b.x - EPS && p.x < b.x + b.l - EPS && p.y >= b.y - EPS && p.y < b.y + b.w - EPS && p.z >= b.z - EPS && p.z < b.z + b.h - EPS) continue;
    out.push(p);
  }
  return out;
}
