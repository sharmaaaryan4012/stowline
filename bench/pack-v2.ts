// Packer v2 (multi-drop accessibility, extreme points), kept only to benchmark v3 against it.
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

/** Where a stop's freight sits along the length. With staircase boundaries, stops' extents can overlap. */
export interface Zone {
  stopId: string;
  xStart: number;
  xEnd: number;
}

/** What stopped more freight going on: floor and cube space, the payload limit, or nothing (everything fits). */
export type Binding = "space" | "payload" | null;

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
  binding: Binding;
}

export interface PackOptions {
  /** minimum fraction of a box's base that must be supported (default 0.75) */
  minSupport?: number;
  /** box orderings to try; the best plan wins (default 8) */
  attempts?: number;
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

/** Geometry checks allowed across all attempts for one plan (about 15 ms per million on a laptop). */
const WORK_BUDGET = 14_000_000;

type SortKey = (a: PackBox, b: PackBox) => number;

const vol = (b: PackBox) => b.l * b.w * b.h;
const byId = (a: PackBox, b: PackBox) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** Orderings tried within each stop (sturdy before delicate always comes first). */
const SORTS: SortKey[] = [
  (a, b) => b.weight - a.weight || vol(b) - vol(a) || byId(a, b),
  (a, b) => vol(b) - vol(a) || b.weight - a.weight || byId(a, b),
  (a, b) => b.l * b.w - a.l * a.w || b.h - a.h || byId(a, b),
  (a, b) => b.h - a.h || b.l * b.w - a.l * a.w || byId(a, b),
  (a, b) => Math.max(b.l, b.w) - Math.max(a.l, a.w) || b.weight - a.weight || byId(a, b),
];

/** mulberry32, seeded from the box ids so the same day always gets the same restarts. */
function seededRng(boxes: readonly PackBox[]) {
  let h = 0x811c9dc5;
  for (const b of boxes) for (let i = 0; i < b.id.length; i++) h = Math.imul(h ^ b.id.charCodeAt(i), 0x01000193);
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Pack boxes into one trailer.
 *
 * stopOrder is the delivery order. Boxes are loaded last stop first, nose to door, and every
 * placement must be reachable from the door when it is made: no box already loaded may sit
 * between it and the door (overlapping its width x height projection) or above it (overlapping
 * its footprint). Because every box already loaded belongs to the same or a later stop, this
 * gives the multi-drop accessibility rule: at each stop, all of that stop's freight comes off
 * through the door without moving freight for a later stop. Stops can share a slice of the
 * trailer, so their boundaries form staircases instead of flat walls.
 *
 * Several within-stop orderings (plus seeded shuffles) are packed and the plan that loads the
 * most cube, then the most weight, then the best balance, is kept.
 */
export function packTrailer(
  boxes: readonly PackBox[],
  stopOrder: readonly string[],
  trailer: TrailerSpec = TRAILER_53,
  options: PackOptions = {},
): LoadPlan {
  const minSupport = options.minSupport ?? 0.75;
  const attempts = Math.max(1, options.attempts ?? 8);
  const rank = new Map(stopOrder.map((s, i) => [s, i]));
  const onRoute = boxes.filter((b) => rank.has(b.stopId));
  // Boxes for stops that are not on the route cannot be sequenced: report them.
  const offRoute: OverflowBox[] = boxes.filter((b) => !rank.has(b.stopId)).map((b) => ({ boxId: b.id, stopId: b.stopId, reason: "space" }));

  const orderWith = (key: SortKey) =>
    onRoute.slice().sort((a, b) => {
      const ra = rank.get(a.stopId)!;
      const rb = rank.get(b.stopId)!;
      if (ra !== rb) return rb - ra; // last stop first
      const da = a.fragile || a.highValue ? 1 : 0;
      const db = b.fragile || b.highValue ? 1 : 0;
      if (da !== db) return da - db; // delicate last within a stop, so nothing lands on them
      return key(a, b);
    });

  const better = (a: Attempt, b: Attempt) => {
    if (Math.abs(a.volume - b.volume) > EPS) return a.volume > b.volume;
    if (Math.abs(a.weight - b.weight) > EPS) return a.weight > b.weight;
    return a.cogMiss < b.cogMiss;
  };

  // Deterministic orderings first, then seeded shuffles of the best one found so far.
  // A fixed budget of geometry checks keeps the worst day near 200 ms in a browser while staying
  // deterministic (the same day always stops after the same attempt, on any machine).
  let best: Attempt | null = null;
  let work = 0;
  for (const key of SORTS.slice(0, attempts)) {
    const run = packOnce(orderWith(key), trailer, minSupport);
    work += run.work;
    if (!best || better(run, best)) best = run;
    if (!best.overflow.length || work >= WORK_BUDGET) break; // everything is on, or out of budget
  }
  const rng = seededRng(onRoute);
  for (let t = SORTS.length; t < attempts && best!.overflow.length && work < WORK_BUDGET; t++) {
    const base = best!.order.slice();
    for (let k = 0; k < Math.max(4, base.length / 8); k++) {
      const i = Math.floor(rng() * (base.length - 1));
      const x = base[i];
      const y = base[i + 1];
      // Swap neighbours of the same stop; delicate boxes keep their place at the end of a stop.
      if (x.stopId === y.stopId && !(x.fragile || x.highValue) && !(y.fragile || y.highValue)) [base[i], base[i + 1]] = [y, x];
    }
    const run = packOnce(base, trailer, minSupport);
    work += run.work;
    if (better(run, best!)) best = run;
  }
  const chosen = best!;
  return finish(chosen, [...offRoute, ...chosen.overflow], stopOrder, trailer);
}

interface Attempt {
  order: PackBox[];
  placed: Internal[];
  overflow: OverflowBox[];
  volume: number;
  weight: number;
  cogMiss: number;
  /** rough count of geometry checks, for the work budget */
  work: number;
}

/** Placed boxes as flat arrays of their bounds, for the hot geometry checks. */
interface Geo {
  n: number;
  x0: Float64Array;
  x1: Float64Array;
  y0: Float64Array;
  y1: Float64Array;
  z0: Float64Array;
  z1: Float64Array;
}

/**
 * Is a slot at (x, y, z) of this size taken, or out of reach from the door? It is out of reach
 * when a box already loaded sits between it and the door (overlapping its width x height) or
 * above it (overlapping its footprint).
 */
function blockedOrColliding(g: Geo, x: number, y: number, z: number, L: number, W: number, H: number): boolean {
  const xe = x + L;
  const ye = y + W;
  const ze = z + H;
  for (let k = 0; k < g.n; k++) {
    if (g.y0[k] >= ye - EPS || g.y1[k] <= y + EPS) continue; // no overlap across the width: never in the way
    const oz = g.z0[k] < ze - EPS && g.z1[k] > z + EPS;
    const ox = g.x0[k] < xe - EPS && g.x1[k] > x + EPS;
    if (oz && (ox || g.x0[k] >= xe - EPS)) return true; // collision, or in the way to the door
    if (ox && g.z0[k] >= ze - EPS) return true; // above the slot
  }
  return false;
}

function packOnce(order: readonly PackBox[], trailer: TrailerSpec, minSupport: number): Attempt {
  const placed: Internal[] = [];
  const overflow: OverflowBox[] = [];
  const cap = order.length;
  const g: Geo = { n: 0, x0: new Float64Array(cap), x1: new Float64Array(cap), y0: new Float64Array(cap), y1: new Float64Array(cap), z0: new Float64Array(cap), z1: new Float64Array(cap) };
  let totalWeight = 0;
  let volume = 0;
  let work = 0;
  let points: Point[] = [{ x: 0, y: 0, z: 0 }];
  // Sizes that found no slot since the last placement; a box that size and at least that heavy cannot fit either.
  const failed = new Map<string, { at: number; weight: number }>();

  for (const box of order) {
    if (totalWeight + box.weight > trailer.maxPayloadKg + EPS) {
      overflow.push({ boxId: box.id, stopId: box.stopId, reason: "payload" });
      continue;
    }
    const sizeKey = `${box.l}x${box.w}x${box.h}`;
    const f = failed.get(sizeKey);
    if (f && f.at === placed.length && box.weight >= f.weight - EPS) {
      overflow.push({ boxId: box.id, stopId: box.stopId, reason: "space" });
      continue;
    }
    const orients: Array<[number, number, boolean]> = [[box.l, box.w, false]];
    if (box.l !== box.w) orients.push([box.w, box.l, true]);

    let best: { p: Point; L: number; W: number; rotated: boolean; support: number; supporters: Array<{ idx: number; share: number }>; score: number[] } | null = null;

    const minLen = Math.min(box.l, box.w);
    const H = box.h;
    for (const p of points) {
      // Points are kept sorted by x: once even the shorter side reaches past the best front face, stop.
      if (best && p.x + minLen > best.score[0] + EPS) break;
      if (p.z + H > trailer.height + EPS) continue;
      for (const [L, W, rotated] of orients) {
        if (p.x + L > trailer.length + EPS || p.y + W > trailer.width + EPS) continue;
        // Deepest front face first (fill nose to door), then lowest, then against the left wall.
        const score = [p.x + L, p.z, p.y, p.x];
        if (best && !lexLess(score, best.score)) continue;
        work += g.n;
        if (blockedOrColliding(g, p.x, p.y, p.z, L, W, H)) continue;

        let support = 1;
        const supporters: Array<{ idx: number; share: number }> = [];
        if (p.z > EPS) {
          let area = 0;
          let blocked = false;
          const touching: Array<{ idx: number; a: number }> = [];
          const xe = p.x + L;
          const ye = p.y + W;
          for (let k = 0; k < g.n; k++) {
            if (Math.abs(g.z1[k] - p.z) > EPS) continue;
            const dx = Math.min(xe, g.x1[k]) - Math.max(p.x, g.x0[k]);
            if (dx <= 0) continue;
            const dy = Math.min(ye, g.y1[k]) - Math.max(p.y, g.y0[k]);
            if (dy <= 0) continue;
            const a = dx * dy;
            if (a <= EPS) continue;
            if (placed[k].noStack) {
              blocked = true;
              break;
            }
            area += a;
            touching.push({ idx: k, a });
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
      failed.set(sizeKey, { at: placed.length, weight: f && f.at === placed.length ? Math.min(f.weight, box.weight) : box.weight });
      overflow.push({ boxId: box.id, stopId: box.stopId, reason: "space" });
      continue;
    }
    const { p, L, W, rotated, support, supporters } = best;
    const rec: Internal = {
      boxId: box.id,
      stopId: box.stopId,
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
      restsOn: supporters.map((sp) => placed[sp.idx].boxId),
      maxStackKg: box.maxStackKg,
      loadAboveKg: 0,
      noStack: box.fragile || box.highValue,
      supporters,
    };
    applyLoad(placed, supporters, box.weight);
    placed.push(rec);
    g.x0[g.n] = rec.x;
    g.x1[g.n] = rec.x + rec.l;
    g.y0[g.n] = rec.y;
    g.y1[g.n] = rec.y + rec.w;
    g.z0[g.n] = rec.z;
    g.z1[g.n] = rec.z + rec.h;
    g.n++;
    totalWeight += box.weight;
    volume += L * W * box.h;
    points = nextPoints(points, rec, placed);
  }

  const cogX = totalWeight > 0 ? placed.reduce((sum, o) => sum + o.weight * (o.x + o.l / 2), 0) / totalWeight : trailer.length / 2;
  const mid = ((trailer.cogBand[0] + trailer.cogBand[1]) / 2) * trailer.length;
  return { order: order.slice(), placed, overflow, volume, weight: totalWeight, cogMiss: Math.abs(cogX - mid), work };
}

function finish(run: Attempt, overflow: OverflowBox[], stopOrder: readonly string[], trailer: TrailerSpec): LoadPlan {
  const placed = run.placed;
  const totalWeight = run.weight;

  // Centre of gravity, then move the whole load toward the door if it sits too far forward.
  let cogX = totalWeight > 0 ? placed.reduce((s, o) => s + o.weight * (o.x + o.l / 2), 0) / totalWeight : trailer.length / 2;
  const loadEnd = placed.reduce((m, o) => Math.max(m, o.x + o.l), 0);
  let shiftIn = 0;
  const bandMin = trailer.cogBand[0] * trailer.length;
  if (totalWeight > 0 && cogX < bandMin) {
    shiftIn = Math.min(Math.floor(trailer.length - loadEnd), Math.ceil(bandMin - cogX));
    if (shiftIn > 0) {
      for (const o of placed) o.x += shiftIn;
      cogX += shiftIn;
    } else shiftIn = 0;
  }

  // Each stop's extent along the length, in load order (last stop first).
  const zones: Zone[] = [];
  for (const stopId of [...stopOrder].reverse()) {
    const mine = placed.filter((o) => o.stopId === stopId);
    if (!mine.length) continue;
    zones.push({ stopId, xStart: Math.min(...mine.map((o) => o.x)), xEnd: Math.max(...mine.map((o) => o.x + o.l)) });
  }

  const cogFraction = cogX / trailer.length;
  const tandemShare = Math.min(1, Math.max(0, (cogX - trailer.kingpinX) / (trailer.tandemX - trailer.kingpinX)));
  const binding: Binding = overflow.some((o) => o.reason === "payload") ? "payload" : overflow.length ? "space" : null;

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
    volumeUtil: run.volume / (trailer.length * trailer.width * trailer.height),
    weightUtil: totalWeight / trailer.maxPayloadKg,
    cogX,
    cogFraction,
    cogInBand: cogFraction >= trailer.cogBand[0] - EPS && cogFraction <= trailer.cogBand[1] + EPS,
    tandemShare,
    shiftIn,
    binding,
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

/**
 * Add the three extreme points of a new box (the side ones also dropped to the surface below),
 * and drop points the new box makes useless: inside it, behind it (it blocks the way to the door)
 * or under it.
 */
function nextPoints(points: Point[], b: Internal, placed: Internal[]): Point[] {
  const cand: Point[] = [
    { x: b.x + b.l, y: b.y, z: b.z },
    { x: b.x, y: b.y + b.w, z: b.z },
    { x: b.x, y: b.y, z: b.z + b.h },
  ];
  for (const c of cand.slice(0, 2)) {
    if (c.z <= EPS) continue;
    let floor = 0;
    for (const o of placed) {
      const top = o.z + o.h;
      if (top <= c.z + EPS && top > floor && c.x >= o.x - EPS && c.x < o.x + o.l - EPS && c.y >= o.y - EPS && c.y < o.y + o.w - EPS) floor = top;
    }
    if (floor < c.z - EPS) cand.push({ x: c.x, y: c.y, z: floor });
  }

  const seen = new Set<string>();
  const out: Point[] = [];
  const inY = (p: Point) => p.y >= b.y - EPS && p.y < b.y + b.w - EPS;
  const inZ = (p: Point) => p.z >= b.z - EPS && p.z < b.z + b.h - EPS;
  const inX = (p: Point) => p.x >= b.x - EPS && p.x < b.x + b.l - EPS;
  for (const p of [...points, ...cand]) {
    const key = `${p.x.toFixed(3)},${p.y.toFixed(3)},${p.z.toFixed(3)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (inY(p) && inZ(p) && (inX(p) || b.x >= p.x - EPS)) continue; // inside the box, or behind it
    if (inX(p) && inY(p) && b.z >= p.z - EPS) continue; // under it
    out.push(p);
  }
  return out.sort((a, c) => a.x - c.x || a.z - c.z || a.y - c.y);
}
