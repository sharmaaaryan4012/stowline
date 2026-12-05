import { secureLoad, type Securement } from "./secure-v4";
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
  /** airbags and load bars that hold the load in place */
  securement: Securement;
}

export interface PackOptions {
  /** minimum fraction of a box's base that must be supported (default 0.75) */
  minSupport?: number;
  /** packing passes to try (strategy x box ordering, then shuffles); the best plan wins (default: all, within the work budget) */
  attempts?: number;
}

/**
 * One way of building walls. The packer tries a portfolio of these and keeps the best plan.
 * depth: a new wall is as deep as the first box's short side ("first"), its long side ("long"),
 * or the box side that carries the most of the stop's remaining volume ("dominant").
 * fill: inside the open walls, take the lowest slot first ("level") or finish each column, left to
 * right, first ("column").
 * headroom: prefer boxes that leave either no headroom or enough for the smallest box still to load.
 */
interface Strategy {
  depth: "first" | "long" | "dominant";
  fill: "level" | "column";
  headroom: boolean;
  /** a delicate carton topping out within this many inches of the ceiling beats a sturdy one for a slot (0 = off, as in v3) */
  capWithin: number;
}

/** In the order they are tried. The first one is v3 unchanged, so a day can only get better. */
const PORTFOLIO: Strategy[] = [
  { depth: "first", fill: "level", headroom: false, capWithin: 0 },
  { depth: "first", fill: "level", headroom: false, capWithin: 8 },
  { depth: "first", fill: "column", headroom: false, capWithin: 8 },
  { depth: "first", fill: "level", headroom: true, capWithin: 8 },
  { depth: "long", fill: "level", headroom: false, capWithin: 8 },
  { depth: "dominant", fill: "level", headroom: false, capWithin: 8 },
];
/** Passes and geometry checks used by the most recent packTrailer call (for benchmarks). */
export const lastPackStats = { tries: 0, work: 0 };

/** Seeded shuffles of the best plan tried after the portfolio, when freight is still left over. */
const MAX_SHUFFLES = 6;
/** Box orderings packed with each strategy before moving to the next. */
const ORDERINGS_PER_STRATEGY = 2;

const EPS = 1e-6;

interface Internal extends Placement {
  /** narrower side of the floor-level footprint this box's stack stands on */
  colBase: number;
  maxStackKg: number;
  loadAboveKg: number;
  noStack: boolean;
  supporters: Array<{ idx: number; share: number }>;
}

interface Point {
  x: number;
  y: number;
  z: number;
  /** for a point on top of a box: that box's width, so a narrower box can also sit flush with its far edge */
  sw?: number;
}

/** Geometry checks allowed across all attempts for one plan (about 15 ms per million on a laptop). */
const WORK_BUDGET = 24_000_000;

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
  const attempts = Math.max(1, options.attempts ?? Infinity);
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

  // Each strategy with a couple of box orderings, then seeded shuffles of the best plan found so
  // far. Stop as soon as a plan loads everything. A fixed budget of geometry checks keeps the worst
  // day under about 500 ms in a browser while staying deterministic (the same day always stops
  // after the same attempt, on any machine).
  let best: Attempt | null = null;
  let work = 0;
  let tries = 0;
  passes: for (const strategy of PORTFOLIO)
    for (const key of SORTS.slice(0, ORDERINGS_PER_STRATEGY)) {
      if (tries >= attempts || work >= WORK_BUDGET) break passes;
      const run = packOnce(orderWith(key), trailer, minSupport, strategy);
      tries++;
      work += run.work;
      if (!best || better(run, best)) best = run;
      if (!best.overflow.length) break passes; // everything is on
    }
  const rng = seededRng(onRoute);
  for (let shuffles = 0; shuffles < MAX_SHUFFLES && best!.overflow.length && tries < attempts && work < WORK_BUDGET; shuffles++) {
    const base = best!.order.slice();
    for (let k = 0; k < Math.max(4, base.length / 8); k++) {
      const i = Math.floor(rng() * (base.length - 1));
      const x = base[i];
      const y = base[i + 1];
      // Swap neighbours of the same stop; delicate boxes keep their place at the end of a stop.
      if (x.stopId === y.stopId && !(x.fragile || x.highValue) && !(y.fragile || y.highValue)) [base[i], base[i + 1]] = [y, x];
    }
    const run = packOnce(base, trailer, minSupport, best!.strategy);
    tries++;
    work += run.work;
    if (better(run, best!)) best = run;
  }
  lastPackStats.tries = tries;
  lastPackStats.work = work;
  const chosen = best!;
  return finish(chosen, [...offRoute, ...chosen.overflow], stopOrder, trailer);
}

interface Attempt {
  order: PackBox[];
  strategy: Strategy;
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
  /** box indices sorted by far end (x1), door-most first: a slot at x only meets boxes with x1 > x */
  ord: Int32Array;
  /** boxes examined, for the work budget */
  visits: number;
}

function addToGeo(g: Geo, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) {
  const k = g.n;
  g.x0[k] = x0;
  g.x1[k] = x1;
  g.y0[k] = y0;
  g.y1[k] = y1;
  g.z0[k] = z0;
  g.z1[k] = z1;
  // Insert into ord, keeping it sorted by x1 descending (ties: older box first).
  let lo = 0;
  let hi = g.n;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (g.x1[g.ord[mid]] >= x1) lo = mid + 1;
    else hi = mid;
  }
  g.ord.copyWithin(lo + 1, lo, g.n);
  g.ord[lo] = k;
  g.n++;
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
  for (let t = 0; t < g.n; t++) {
    const k = g.ord[t];
    if (g.x1[k] <= x + EPS) break; // this box and all after it end at or behind the slot
    g.visits++;
    if (g.y0[k] >= ye - EPS || g.y1[k] <= y + EPS) continue; // no overlap across the width: never in the way
    const oz = g.z0[k] < ze - EPS && g.z1[k] > z + EPS;
    const ox = g.x0[k] < xe - EPS && g.x1[k] > x + EPS;
    if (oz && (ox || g.x0[k] >= xe - EPS)) return true; // collision, or in the way to the door
    if (ox && g.z0[k] >= ze - EPS) return true; // above the slot
  }
  return false;
}

/** Gap to the nearest box or sidewall on each side of a slot, over the slot's length and height. */
function sideGaps(g: Geo, x: number, y: number, z: number, L: number, W: number, H: number, width: number): [number, number] {
  let left = y;
  let right = width - (y + W);
  for (let t = 0; t < g.n; t++) {
    const k = g.ord[t];
    if (g.x1[k] <= x + EPS) break;
    g.visits++;
    if (g.x0[k] >= x + L - EPS || g.x1[k] <= x + EPS || g.z0[k] >= z + H - EPS || g.z1[k] <= z + EPS) continue;
    if (g.y1[k] <= y + EPS) left = Math.min(left, y - g.y1[k]);
    else if (g.y0[k] >= y + W - EPS) right = Math.min(right, g.y0[k] - (y + W));
  }
  return [left, right];
}

/** Free width to the right of a slot: up to the nearest box beside it (over its length and height) or the sidewall. */
function rightFree(g: Geo, width: number, x: number, y: number, z: number, L: number, H: number): number {
  let free = width - y;
  for (let t = 0; t < g.n; t++) {
    const k = g.ord[t];
    if (g.x1[k] <= x + EPS) break;
    g.visits++;
    if (g.y0[k] < y - EPS || g.x0[k] >= x + L - EPS || g.x1[k] <= x + EPS || g.z0[k] >= z + H - EPS || g.z1[k] <= z + EPS) continue;
    free = Math.min(free, g.y0[k] - y);
  }
  return free;
}

/** Floor plan in 2 in cells: the top of the freight in each cell (0 = bare floor). */
const CELL = 2;
interface HeightMap {
  nx: number;
  ny: number;
  top: Float64Array;
}

function coversFreight(hm: HeightMap, x: number, y: number, L: number, W: number): boolean {
  // Every cell under the footprint must already hold freight, so no overhang shades bare floor.
  const i0 = Math.floor((x + EPS) / CELL);
  const i1 = Math.ceil((x + L - EPS) / CELL);
  const j0 = Math.floor((y + EPS) / CELL);
  const j1 = Math.ceil((y + W - EPS) / CELL);
  for (let i = i0; i < i1; i++) for (let j = j0; j < j1; j++) if (hm.top[i * hm.ny + j] <= EPS) return false;
  return true;
}

function raise(hm: HeightMap, b: Internal) {
  const i0 = Math.floor((b.x + EPS) / CELL);
  const i1 = Math.ceil((b.x + b.l - EPS) / CELL);
  const j0 = Math.floor((b.y + EPS) / CELL);
  const j1 = Math.ceil((b.y + b.w - EPS) / CELL);
  for (let i = i0; i < i1; i++) for (let j = j0; j < j1; j++) hm.top[i * hm.ny + j] = Math.max(hm.top[i * hm.ny + j], b.z + b.h);
}

/** Free side gap above which a slot counts as unbraced (dunnage fills gaps up to this). */
const BRACE_GAP = 3;
/** A stack taller than this many times its narrowest base side needs a neighbour or wall on a side. */
const TOWER_RATIO = 3;

interface Candidate {
  p: Point;
  box: PackBox;
  L: number;
  W: number;
  rotated: boolean;
  support: number;
  supporters: Array<{ idx: number; share: number }>;
  fit: number[];
}

/**
 * One wall-building pass. The trailer is filled in walls across the full width, floor to ceiling,
 * from the nose toward the door. A wall's depth is set by the first box of the stop being loaded.
 * Inside the walls opened so far, the lowest free slot (then nose-most, then left-most) is filled
 * with the box of the current stop that fits it best. When nothing of the current stop fits, the
 * next wall opens. Boxes shallower than their wall leave a step that later boxes fill, so walls
 * interlock. Stops change inside a wall, never at a wall of their own.
 */
function packOnce(order: readonly PackBox[], trailer: TrailerSpec, minSupport: number, strategy: Strategy): Attempt {
  const placed: Internal[] = [];
  const overflow: OverflowBox[] = [];
  const cap = order.length;
  const g: Geo = { n: 0, x0: new Float64Array(cap), x1: new Float64Array(cap), y0: new Float64Array(cap), y1: new Float64Array(cap), z0: new Float64Array(cap), z1: new Float64Array(cap), ord: new Int32Array(cap), visits: 0 };
  const hm: HeightMap = { nx: Math.ceil(trailer.length / CELL), ny: Math.ceil(trailer.width / CELL), top: new Float64Array(Math.ceil(trailer.length / CELL) * Math.ceil(trailer.width / CELL)) };
  let totalWeight = 0;
  let volume = 0;
  let points: Point[] = [{ x: 0, y: 0, z: 0 }];

  // Group the boxes by stop, keeping the given order.
  const stops: PackBox[][] = [];
  for (const b of order) {
    const last = stops[stops.length - 1];
    if (last && last[0].stopId === b.stopId) last.push(b);
    else stops.push([b]);
  }

  // Boxes that are interchangeable for packing share a key.
  const shapeIds = new Map<string, number>();
  const shapeKey = new Map<PackBox, number>();
  for (const b of order) {
    const k = `${b.l}x${b.w}x${b.h}|${b.fragile || b.highValue ? 1 : 0}|${b.maxStackKg}`;
    if (!shapeIds.has(k)) shapeIds.set(k, shapeIds.size);
    shapeKey.set(b, shapeIds.get(k)!);
  }

  let wallEnd = 0;
  const wallEnds: number[] = [];
  const openWall = (left: readonly PackBox[]) => {
    // Wall depth: by default the narrower side of the first box still to load, so it can face the
    // door either way round.
    let depth = Math.min(left[0].l, left[0].w);
    if (strategy.depth === "long") depth = Math.max(left[0].l, left[0].w);
    else if (strategy.depth === "dominant") {
      const share = new Map<number, number>();
      for (const b of left) for (const side of new Set([b.l, b.w])) share.set(side, (share.get(side) ?? 0) + b.l * b.w * b.h);
      let most = -1;
      for (const [side, v] of share) if (v > most + EPS || (Math.abs(v - most) <= EPS && side < depth)) [most, depth] = [v, side];
    }
    wallEnd = Math.min(trailer.length, wallEnd + depth);
    wallEnds.push(wallEnd);
  };
  const wallOf = (x: number) => {
    for (let i = 0; i < wallEnds.length; i++) if (x < wallEnds[i] - EPS) return i;
    return wallEnds.length;
  };

  const tryPlace = (left: PackBox[], limit: number): Candidate | null => {
    // Distinct box shapes still to load for this stop, sturdy before delicate, in queue order.
    const seen = new Set<number>();
    const kinds: PackBox[] = [];
    for (const b of left) {
      const key = shapeKey.get(b)!;
      if (seen.has(key)) continue;
      seen.add(key);
      kinds.push(b);
    }
    // Finish the walls nearest the nose first, floor to ceiling, before starting on a newer one.
    const slots = points.filter((p) => p.x < limit - EPS).map((p) => ({ p, w: wallOf(p.x) }));
    if (strategy.fill === "column") slots.sort((a, b) => a.w - b.w || a.p.y - b.p.y || a.p.z - b.p.z || a.p.x - b.p.x);
    else slots.sort((a, b) => a.w - b.w || a.p.z - b.p.z || a.p.x - b.p.x || a.p.y - b.p.y);
    // Fragile and high-value cartons carry nothing, so they go as high as they can: on top of the
    // walls, where little would fit above them anyway. Sturdy cartons fill from the floor up.
    if (kinds.every((k) => k.fragile || k.highValue)) slots.sort((a, b) => a.w - b.w || b.p.z - a.p.z || a.p.x - b.p.x || a.p.y - b.p.y);
    const minSide = Math.min(...left.map((b) => Math.min(b.l, b.w)));
    // Smallest box height still to load, this stop or any stop loaded after it.
    const minH = Math.min(laterMinH, ...left.map((b) => b.h));
    for (const { p } of slots) {
      let best: Candidate | null = null;
      // Free width to the right, per anchor, length and height: many shapes share them.
      const freeCache = new Map<number, number>();
      for (const box of kinds) {
        if (box.weight + totalWeight > trailer.maxPayloadKg + EPS) continue;
        if (p.z + box.h > trailer.height + EPS) continue;
        const orients: Array<[number, number, boolean]> = [[box.l, box.w, false]];
        if (box.l !== box.w) orients.push([box.w, box.l, true]);
        const anchors: Array<[number, number, boolean, Point]> = [];
        for (const [L, W, rotated] of orients) {
          anchors.push([L, W, rotated, p]);
          // On a box top, also try the far edge, so the box lines up with the wall side of its support.
          if (p.sw && p.sw - W > EPS) anchors.push([L, W, rotated, { x: p.x, y: p.y + p.sw - W, z: p.z }]);
        }
        for (const [L, W, rotated, q] of anchors) {
          const p = q;
          if (p.x + L > limit + EPS || p.y + W > trailer.width + EPS) continue;
          // Delicate cartons carry nothing, so they wait for the end of their stop, unless this slot
          // puts their top within capWithin of the ceiling: then they cap a nearly full column.
          const topGap = trailer.height - (p.z + box.h);
          const delicate = box.fragile || box.highValue ? (strategy.capWithin && topGap <= strategy.capWithin + EPS ? -1 : 1) : 0;
          // Best fit: sturdy first, then the depth that fills the wall, then the width that closes
          // the row against a box or the wall, then the biggest box.
          const depthLeft = limit - (p.x + L);
          // Width that tiles: the space left to the next box or the sidewall should be either closed
          // (3 in or less) or wide enough for another box; anything between is a gap for dunnage.
          // Headroom a later box can still use, or none: anything in between is lost.
          const lostHead = strategy.headroom && topGap > BRACE_GAP + EPS && topGap < minH - EPS ? 1 : 0;
          // Prune before measuring the width: even a perfect tile would not beat the best so far.
          if (best && !lexLess([delicate, 0, lostHead, depthLeft, -(L * W * box.h)], best.fit)) continue;
          const fk = (q.y * 1024 + L) * 1024 + box.h;
          let free = freeCache.get(fk);
          if (free === undefined) {
            free = rightFree(g, trailer.width, p.x, p.y, p.z, L, box.h);
            freeCache.set(fk, free);
          }
          const residual = free - W;
          const tile = residual <= BRACE_GAP + EPS || residual >= minSide - EPS ? 0 : 1;
          const fit = [delicate, tile, lostHead, depthLeft, -(L * W * box.h)];
          if (best && !lexLess(fit, best.fit)) continue;
          if (blockedOrColliding(g, p.x, p.y, p.z, L, W, box.h)) continue;

          let support = 1;
          const supporters: Array<{ idx: number; share: number }> = [];
          if (p.z > EPS) {
            let area = 0;
            let blocked = false;
            const touching: Array<{ idx: number; a: number }> = [];
            const xe = p.x + L;
            const ye = p.y + W;
            for (let t = 0; t < g.n; t++) {
              const k = g.ord[t];
              if (g.x1[k] <= p.x + EPS) break;
              g.visits++;
              if (Math.abs(g.z1[k] - p.z) > EPS) continue;
              const dx = Math.min(xe, g.x1[k]) - Math.max(p.x, g.x0[k]);
              if (dx <= 0) continue;
              const dy = Math.min(ye, g.y1[k]) - Math.max(p.y, g.y0[k]);
              if (dy <= 0) continue;
              if (placed[k].noStack) {
                blocked = true;
                break;
              }
              area += dx * dy;
              touching.push({ idx: k, a: dx * dy });
            }
            if (blocked) continue;
            support = area / (L * W);
            if (support < minSupport - EPS) continue;
            if (!coversFreight(hm, p.x, p.y, L, W)) continue;
            // A tall, narrow stack must lean on something: a neighbour or the sidewall. The stack's
            // base is the widest footprint it stands on at the floor.
            let base = 0;
            for (const t of touching) base = Math.max(base, placed[t.idx].colBase);
            if (p.z + box.h > TOWER_RATIO * Math.min(base, Math.max(L, W))) {
              const [gl, gr] = sideGaps(g, p.x, p.y, p.z, L, W, box.h, trailer.width);
              if (gl > BRACE_GAP && gr > BRACE_GAP) continue;
            }
            for (const t of touching) supporters.push({ idx: t.idx, share: t.a / area });
            if (!loadFits(placed, supporters, box.weight)) continue;
          }
          best = { p, box, L, W, rotated, support, supporters, fit };
        }
      }
      if (best) return best;
    }
    return null;
  };

  const place = (c: Candidate, left: PackBox[]) => {
    const { p, box, L, W, rotated, support, supporters } = c;
    // Take the heaviest box of that shape still waiting: heavy freight low.
    let pick = left.indexOf(box);
    for (let i = 0; i < left.length; i++) {
      const b = left[i];
      if (b.l === box.l && b.w === box.w && b.h === box.h && b.fragile === box.fragile && b.highValue === box.highValue && b.maxStackKg === box.maxStackKg && b.weight > left[pick].weight) {
        if (b.weight + totalWeight > trailer.maxPayloadKg + EPS) continue;
        if (supporters.length && !loadFits(placed, supporters, b.weight)) continue;
        pick = i;
      }
    }
    const chosen = left.splice(pick, 1)[0];
    const rec: Internal = {
      boxId: chosen.id,
      stopId: chosen.stopId,
      step: placed.length,
      x: p.x,
      y: p.y,
      z: p.z,
      l: L,
      w: W,
      h: chosen.h,
      rotated,
      weight: chosen.weight,
      support: Math.min(1, support),
      restsOn: supporters.map((sp) => placed[sp.idx].boxId),
      colBase: supporters.length ? Math.max(...supporters.map((sp) => placed[sp.idx].colBase)) : Math.min(L, W),
      maxStackKg: chosen.maxStackKg,
      loadAboveKg: 0,
      noStack: chosen.fragile || chosen.highValue,
      supporters,
    };
    applyLoad(placed, supporters, chosen.weight);
    placed.push(rec);
    addToGeo(g, rec.x, rec.x + rec.l, rec.y, rec.y + rec.w, rec.z, rec.z + rec.h);
    raise(hm, rec);
    totalWeight += chosen.weight;
    volume += L * W * chosen.h;
    points = nextPoints(points, rec, placed);
  };

  // Smallest box height among the stops loaded after each stop.
  const laterH: number[] = new Array(stops.length + 1).fill(Infinity);
  for (let i = stops.length - 1; i >= 0; i--) laterH[i] = Math.min(laterH[i + 1], ...stops[i].map((b) => b.h));
  let laterMinH = Infinity;
  for (let si = 0; si < stops.length; si++) {
    const stop = stops[si];
    laterMinH = laterH[si + 1];
    const left = stop.slice();
    while (left.length) {
      if (left.every((b) => totalWeight + b.weight > trailer.maxPayloadKg + EPS)) {
        for (const b of left) overflow.push({ boxId: b.id, stopId: b.stopId, reason: "payload" });
        break;
      }
      if (wallEnd === 0) openWall(left);
      let c = tryPlace(left, wallEnd);
      while (!c && wallEnd < trailer.length - EPS) {
        openWall(left);
        c = tryPlace(left, wallEnd);
      }
      if (!c) {
        // The trailer is full for this stop: what is left goes to the next truck.
        for (const b of left) overflow.push({ boxId: b.id, stopId: b.stopId, reason: totalWeight + b.weight > trailer.maxPayloadKg + EPS ? "payload" : "space" });
        left.length = 0;
        break;
      }
      place(c, left);
    }
  }

  const cogX = totalWeight > 0 ? placed.reduce((sum, o) => sum + o.weight * (o.x + o.l / 2), 0) / totalWeight : trailer.length / 2;
  const mid = ((trailer.cogBand[0] + trailer.cogBand[1]) / 2) * trailer.length;
  return { order: order.slice(), strategy, placed, overflow, volume, weight: totalWeight, cogMiss: Math.abs(cogX - mid), work: g.visits };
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
    securement: secureLoad(placed, stopOrder, trailer),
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
    { x: b.x, y: b.y, z: b.z + b.h, sw: b.w },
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

  // Coordinates are whole or half inches, so a point packs into one number.
  const seen = new Set<number>();
  const out: Point[] = [];
  const inY = (p: Point) => p.y >= b.y - EPS && p.y < b.y + b.w - EPS;
  const inZ = (p: Point) => p.z >= b.z - EPS && p.z < b.z + b.h - EPS;
  const inX = (p: Point) => p.x >= b.x - EPS && p.x < b.x + b.l - EPS;
  for (const p of [...points, ...cand]) {
    const key = (Math.round(p.x * 8) * 1024 + Math.round(p.y * 8)) * 1024 + Math.round(p.z * 8);
    if (seen.has(key)) continue;
    seen.add(key);
    if (inY(p) && inZ(p) && (inX(p) || b.x >= p.x - EPS)) continue; // inside the box, or behind it
    if (inX(p) && inY(p) && b.z >= p.z - EPS) continue; // under it
    out.push(p);
  }
  // Lowest first, then nearest the nose, then nearest the left wall: walls build in level tiers.
  return out.sort((a, c) => a.z - c.z || a.x - c.x || a.y - c.y);
}
