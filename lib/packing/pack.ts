import { secureLoad, type Securement } from "./secure";
import { TRAILER_53, type TrailerSpec } from "./trailer";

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

/** Where a stop's freight sits along the length. Stops can share a wall, so their extents can overlap. */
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
  /** height the walls were built to, inches */
  wallHeight: number;
  /** airbags, void fill and load bars that hold the load in place */
  securement: Securement;
}

export interface PackOptions {
  /** minimum fraction of a box's base that must be supported (default 0.75; a box also may not reach more than MAX_OVERHANG past its support) */
  minSupport?: number;
  /** wall heights to try, tallest first; the best plan wins (default: WALL_HEIGHTS) */
  heights?: number[];
}

/** Passes and boxes placed by the most recent packTrailer call (for benchmarks). */
export const lastPackStats = { tries: 0, work: 0 };

/**
 * Width of one lane, inches. Cartons in the catalog are multiples of it, so eight lanes tile the
 * 100 in trailer width with no gap.
 */
export const LANE = 12.5;
/**
 * Wall heights tried, inches. A full-height wall keeps the load short; a lower one spreads light
 * freight along the floor so the weight sits between the axles instead of against the nose.
 */
export const WALL_HEIGHTS = [108, 96, 84, 72, 60];
/** A box whose top is within this of the wall height, or of a neighbour's top, leaves a flat top. */
const LEVEL = 3;
/** A stack taller than this many times its narrowest base side needs a neighbour or wall on a side. */
const TOWER_RATIO = 3;
/** A fragile or high-value carton may load before the rest of its stop when it tops out a column within this many inches of the wall height. */
const DELICATE_EARLY = 24;
/** Gaps of this many inches or less are tight. */
const TIGHT = 3;
/** A box may reach past the boxes under it by this much (a carton over a pallet's edge). */
export const MAX_OVERHANG = 2.5;

const EPS = 1e-6;

interface Internal extends Placement {
  /** narrower side of the floor-level footprint this box's stack stands on */
  colBase: number;
  maxStackKg: number;
  loadAboveKg: number;
  noStack: boolean;
  supporters: Array<{ idx: number; share: number }>;
}

interface Attempt {
  cap: number;
  placed: Internal[];
  overflow: OverflowBox[];
  volume: number;
  weight: number;
  cogMiss: number;
  inBand: boolean;
  /** cubic inches of airbags and void fill the load needs */
  dunnage: number;
  securement: Securement;
}

const delicateOf = (b: PackBox) => b.fragile || b.highValue;

/**
 * Pack boxes into one trailer.
 *
 * stopOrder is the delivery order. Boxes are loaded last stop first, nose to door, in walls: a
 * wall is a slice of the trailer as deep as the cartons (25 in for most, 40 in for pallets), built
 * across the full width in eight 12.5 in lanes, from the floor up. A box only goes on a flat
 * surface it covers completely: the floor, or boxes whose tops are all at the same height. Each
 * new box goes on the lowest open surface, and the box chosen is the one that fills the wall's
 * depth, closes the surface's width and brings its top level with a neighbour or the wall height.
 * A wall is finished before the next one starts, so nothing already loaded is ever between a box
 * and the door or on top of it. Every stop's freight therefore comes off through the door without
 * moving freight for a later stop.
 *
 * Fragile and high-value cartons carry nothing and load last within their stop. Stack limits,
 * payload and a 3:1 limit on narrow stacks without a neighbour hold throughout. Several wall
 * heights are tried; the plan that loads the most, keeps the centre of gravity in band and needs
 * the least dunnage wins.
 */
export function packTrailer(
  boxes: readonly PackBox[],
  stopOrder: readonly string[],
  trailer: TrailerSpec = TRAILER_53,
  options: PackOptions = {},
): LoadPlan {
  const minSupport = options.minSupport ?? 0.75;
  const caps = (options.heights ?? WALL_HEIGHTS).map((h) => Math.min(h, trailer.height)).filter((h, i, a) => a.indexOf(h) === i);
  const rank = new Map(stopOrder.map((s, i) => [s, i]));
  const onRoute = boxes.filter((b) => rank.has(b.stopId));
  // Boxes for stops that are not on the route cannot be sequenced: report them.
  const offRoute: OverflowBox[] = boxes.filter((b) => !rank.has(b.stopId)).map((b) => ({ boxId: b.id, stopId: b.stopId, reason: "space" }));

  // Last stop first. Within a stop: sturdy cartons, then pallets, then delicate cartons. Cartons
  // first finish the wall the stop starts in; the pallets then take a pallet-deep wall in front.
  const kind = (b: PackBox) => (delicateOf(b) ? 2 : Math.min(b.l, b.w) > 2 * LANE + EPS ? 1 : 0);
  const order = onRoute.slice().sort((a, b) => {
    const ra = rank.get(a.stopId)!;
    const rb = rank.get(b.stopId)!;
    if (ra !== rb) return rb - ra;
    if (kind(a) !== kind(b)) return kind(a) - kind(b);
    return b.l * b.w - a.l * a.w || b.weight - a.weight || b.h - a.h || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  });

  let best: Attempt | null = null;
  let work = 0;
  for (const cap of caps) {
    const run = packWalls(order, trailer, minSupport, cap, stopOrder);
    work += run.placed.length;
    if (!best || better(run, best)) best = run;
  }
  lastPackStats.tries = caps.length;
  lastPackStats.work = work;
  return finish(best!, [...offRoute, ...best!.overflow], stopOrder, trailer);
}

function better(a: Attempt, b: Attempt): boolean {
  if (Math.abs(a.volume - b.volume) > EPS) return a.volume > b.volume;
  if (Math.abs(a.weight - b.weight) > EPS) return a.weight > b.weight;
  if (a.inBand !== b.inBand) return a.inBand;
  if (Math.abs(a.dunnage - b.dunnage) > 1728) return a.dunnage < b.dunnage;
  return a.cogMiss < b.cogMiss;
}

/** One way a box type can stand in a wall: k boxes in a row from the nose side, turned so `along` runs down the trailer. */
interface Item {
  box: PackBox;
  along: number;
  across: number;
  k: number;
  rotated: boolean;
}

/** One packing pass with walls no taller than `cap`. */
function packWalls(order: readonly PackBox[], trailer: TrailerSpec, minSupport: number, cap: number, stopOrder: readonly string[]): Attempt {
  const placed: Internal[] = [];
  const overflow: OverflowBox[] = [];
  let totalWeight = 0;
  let volume = 0;

  // Lanes across the width; the last one takes any remainder.
  const nLanes = Math.max(1, Math.floor((trailer.width + EPS) / LANE));
  const laneY = (k: number) => (nLanes === 1 ? 0 : k * LANE);
  const laneEnd = (k: number) => (k === nLanes - 1 ? trailer.width : (k + 1) * LANE);

  // Boxes that are interchangeable for packing share a key.
  const keyOf = (b: PackBox) => `${b.l}x${b.w}x${b.h}|${delicateOf(b) ? 1 : 0}|${b.maxStackKg}`;

  // Group by stop, keeping the order.
  const stops: PackBox[][] = [];
  for (const b of order) {
    const last = stops[stops.length - 1];
    if (last && last[0].stopId === b.stopId) last.push(b);
    else stops.push([b]);
  }

  interface Wall {
    x: number;
    depth: number;
    /** indices into placed */
    boxes: number[];
    /** per lane: height of the freight */
    top: number[];
    /** per lane: nothing more goes on it (a fragile or high-value carton on top) */
    closed: boolean[];
    /** height of the boxes that started each level, so a level stays one height across the wall */
    layer: Map<number, number>;
  }
  const walls: Wall[] = [];
  const openWall = (x: number, depth: number) =>
    walls.push({ x, depth, boxes: [], top: new Array(nLanes).fill(0), closed: new Array(nLanes).fill(false), layer: new Map() });

  // Wall depth for what is left of a stop: two lanes (25 in), so 12.5 in cartons go in pairs, or
  // the short side of a pallet (40 in; three 12.5 in cartons in a row fill it). When the stop's
  // cartons would only half fill a wall and it has pallets, the wall is made pallet-deep: the
  // pallets go in first and the cartons ride on them, instead of a low wall stranded behind them.
  const palletDepth = (b: PackBox) => (Math.min(b.l, b.w) > 2 * LANE + EPS ? Math.min(b.l, b.w) : 0);
  const depthFor = (left: readonly PackBox[]) => {
    const own = palletDepth(left[0]);
    if (own) return own;
    const pallet = left.find((b) => palletDepth(b));
    const cartons = left.reduce((v, b) => v + (palletDepth(b) ? 0 : b.l * b.w * b.h), 0);
    return pallet && cartons < 0.5 * 2 * LANE * trailer.width * cap ? palletDepth(pallet) : 2 * LANE;
  };

  const supportOf = (wall: Wall, x: number, y: number, z: number, l: number, w: number) => {
    // Boxes of this wall whose top is exactly z, under this footprint, and how far the box reaches
    // past them on each side.
    let area = 0;
    const touching: Array<{ idx: number; a: number }> = [];
    for (const k of wall.boxes) {
      const o = placed[k];
      if (Math.abs(o.z + o.h - z) > EPS) continue;
      const dx = Math.min(x + l, o.x + o.l) - Math.max(x, o.x);
      const dy = Math.min(y + w, o.y + o.w) - Math.max(y, o.y);
      if (dx <= EPS || dy <= EPS) continue;
      if (o.noStack) return null;
      area += dx * dy;
      touching.push({ idx: k, a: dx * dy });
    }
    // How far the base reaches past its support: the farthest point of the base from a supporting box.
    let overhang = area > 0 ? 0 : Infinity;
    if (area > 0 && area < l * w - EPS) {
      const off = (v: number, a0: number, a1: number) => Math.max(0, a0 - v, v - a1);
      for (let px = x + 0.625; px < x + l && overhang <= MAX_OVERHANG + EPS; px += 1.25)
        for (let py = y + 0.625; py < y + w; py += 1.25) {
          let d = Infinity;
          for (const t of touching) {
            const o = placed[t.idx];
            d = Math.min(d, Math.hypot(off(px, o.x, o.x + o.l), off(py, o.y, o.y + o.w)));
          }
          overhang = Math.max(overhang, d);
        }
    }
    return { support: area / (l * w), touching, area, overhang };
  };

  const braced = (wall: Wall, y: number, z: number, x: number, l: number, w: number, h: number) => {
    if (y <= TIGHT + EPS || trailer.width - (y + w) <= TIGHT + EPS) return true;
    for (const k of wall.boxes) {
      const o = placed[k];
      if (Math.min(x + l, o.x + o.l) - Math.max(x, o.x) <= EPS || Math.min(z + h, o.z + o.h) - Math.max(z, o.z) <= EPS) continue;
      if (o.y + o.w <= y + EPS && y - (o.y + o.w) <= TIGHT + EPS) return true;
      if (o.y >= y + w - EPS && o.y - (y + w) <= TIGHT + EPS) return true;
    }
    return false;
  };

  /** Items the remaining boxes of a stop offer for a wall of this depth. */
  const itemsFor = (left: readonly PackBox[], depth: number): Item[] => {
    const counts = new Map<string, { box: PackBox; n: number }>();
    for (const b of left) {
      const key = keyOf(b);
      const c = counts.get(key);
      if (c) c.n++;
      else counts.set(key, { box: b, n: 1 });
    }
    const out: Item[] = [];
    for (const { box, n } of counts.values()) {
      const orients: Array<[number, number, boolean]> = [[box.l, box.w, false]];
      if (box.l !== box.w) orients.push([box.w, box.l, true]);
      for (const [along, across, rotated] of orients) {
        if (along > depth + EPS) continue;
        const k = Math.min(n, Math.floor((depth + EPS) / along));
        out.push({ box, along, across, k, rotated });
      }
    }
    return out;
  };

  /** Lanes a box of this width covers when it starts at lane s. */
  const lanesFor = (s: number, across: number) => {
    let e = s;
    while (e < nLanes && laneEnd(e) - laneY(s) < across - EPS) e++;
    return e < nLanes ? e - s + 1 : -1;
  };

  interface Choice {
    wall: Wall;
    item: Item;
    s: number;
    n: number;
    y: number;
    z: number;
    picks: PackBox[];
    supports: Array<Array<{ idx: number; share: number }>>;
    score: number[];
  }

  /**
   * Best place for one of the stop's boxes. The open walls are the newest and the one before it
   * (a loader reaches over one wall, not two); the older wall is finished first. In a wall, the
   * lowest open surface comes first. A slot in the older wall is out of reach when the newer wall
   * already stands higher than it in any of its lanes.
   */
  const choose = (left: PackBox[], minH: number): Choice | null => {
    const open = walls.slice(-2);
    // When only fragile and high-value cartons are left, the highest top anywhere in reach wins.
    let topmost: Choice | null = null;
    for (let wi = 0; wi < open.length; wi++) {
      const wall = open[wi];
      const ahead = open.slice(wi + 1);
      const items = itemsFor(left, wall.depth);
      if (!items.length) continue;
      const runs: Array<{ s: number; e: number; z: number }> = [];
      for (let k = 0; k < nLanes; ) {
        if (wall.closed[k]) {
          k++;
          continue;
        }
        let e = k;
        while (e + 1 < nLanes && !wall.closed[e + 1] && Math.abs(wall.top[e + 1] - wall.top[k]) <= EPS) e++;
        runs.push({ s: k, e, z: wall.top[k] });
        k = e + 1;
      }
      // Fragile and high-value cartons carry nothing, so they go on top: highest surface first. They
      // wait for the end of their stop unless they top out a column at the wall height.
      const onlyDelicate = items.every((it) => delicateOf(it.box));
      runs.sort((a, b) => (onlyDelicate ? b.z - a.z : a.z - b.z) || a.s - b.s);
      for (const run of runs) {
        let best: Choice | null = null;
        const z = run.z;
        // Height for this level: the one whose boxes cover most of the surface's width.
        let layerH = wall.layer.get(z);
        if (layerH === undefined) {
          const cover = new Map<number, number>();
          for (const it of items)
            if (!delicateOf(it.box) && z + it.box.h <= cap + EPS && it.k * it.along >= wall.depth - TIGHT - EPS) {
              const lanes = Math.max(1, Math.round(it.across / LANE));
              const count = left.filter((b) => keyOf(b) === keyOf(it.box)).length / it.k;
              cover.set(it.box.h, (cover.get(it.box.h) ?? 0) + lanes * Math.floor(count));
            }
          let most = 0;
          for (const [h, c] of cover) {
            const c2 = Math.min(c, run.e - run.s + 1);
            if (c2 > most || (c2 === most && layerH !== undefined && h > layerH)) [most, layerH] = [c2, h];
          }
        }
        for (const item of items) {
          const { box, along, across } = item;
          if (z + box.h > cap + EPS || z + box.h > trailer.height + EPS) continue;
          // Before the end of its stop, a delicate carton only goes where it nearly tops out a column.
          if (delicateOf(box) && !onlyDelicate && cap - (z + box.h) > DELICATE_EARLY + EPS) continue;
          for (let s = run.s; s <= run.e; s++) {
            const n = lanesFor(s, across);
            if (n < 0 || s + n - 1 > run.e) continue;
            if (ahead.some((v) => v.top.slice(s, s + n).some((t) => t > z + EPS))) continue; // the newer wall is in the way
            const y = laneY(s);
            // The heaviest boxes of this type that the payload and the boxes below can take.
            const same = left.filter((b) => keyOf(b) === keyOf(box)).sort((a, b) => b.weight - a.weight);
            const picks: PackBox[] = [];
            const supports: Array<Array<{ idx: number; share: number }>> = [];
            let kg = totalWeight;
            let ok = true;
            for (let i = 0; i < item.k; i++) {
              const x = wall.x + i * along;
              let sup: Array<{ idx: number; share: number }> = [];
              if (z > EPS) {
                const r = supportOf(wall, x, y, z, along, across);
                if (!r || r.support < minSupport - EPS || r.overhang > MAX_OVERHANG + EPS) {
                  if (i === 0) ok = false;
                  break;
                }
                sup = r.touching.map((t) => ({ idx: t.idx, share: t.a / r.area }));
              }
              const pick = same.find((b) => !picks.includes(b) && kg + b.weight <= trailer.maxPayloadKg + EPS && (!sup.length || loadFits(placed, sup, b.weight)));
              // A tall, narrow stack must lean on something: a neighbour or the sidewall.
              const base = sup.length ? Math.max(...sup.map((t) => placed[t.idx].colBase)) : Math.min(along, across);
              const tower = z + box.h > TOWER_RATIO * Math.min(base, Math.max(along, across)) + EPS && !braced(wall, y, z, x, along, across, box.h);
              if (!pick || tower) {
                if (i === 0) ok = false;
                break;
              }
              picks.push(pick);
              supports.push(sup);
              kg += pick.weight;
              // Count this box's weight before checking the next one in the row (they may share a box below).
              applyLoad(placed, sup, pick.weight);
            }
            picks.forEach((b, i) => applyLoad(placed, supports[i], -b.weight));
            if (!ok || !picks.length) continue;
            const filled = picks.length * along;
            const newTop = z + box.h;
            const neighbour = (s > 0 && Math.abs(wall.top[s - 1] - newTop) <= LEVEL) || (s + n < nLanes && Math.abs(wall.top[s + n] - newTop) <= LEVEL);
            const level = cap - newTop <= LEVEL + EPS || neighbour ? 0 : cap - newTop < minH - EPS ? 2 : 1;
            const score = [
              onlyDelicate ? cap - newTop : 0, // a carton that carries nothing goes as high as it can
              z <= EPS && wall.depth > 2 * LANE + EPS && !palletDepth(box) && left.some((b) => palletDepth(b)) ? 1 : 0, // pallets take a pallet wall's floor first
              wall.depth - filled > TIGHT + EPS ? 1 : 0, // fills the wall's depth
              layerH === undefined || Math.abs(layerH - box.h) <= EPS ? 0 : 1, // same height as the level it starts on
              level, // top level with a neighbour or the wall height, and no headroom too small to use
              run.e - run.s + 1 - n, // closes the surface's width
              s - run.s, // from the left of the surface
              -(along * across * box.h * picks.length), // biggest first
            ];
            if (!best || lexLess(score, best.score)) best = { wall, item, s, n, y, z, picks, supports, score };
          }
        }
        if (best && !onlyDelicate) return best;
        if (best && (!topmost || lexLess(best.score, topmost.score))) topmost = best;
      }
    }
    return topmost;
  };

  const place = (c: Choice, left: PackBox[]) => {
    const { wall, item, y, z, picks, supports } = c;
    picks.forEach((chosen, i) => {
      const sup = supports[i];
      const x = wall.x + i * item.along;
      const rec: Internal = {
        boxId: chosen.id,
        stopId: chosen.stopId,
        step: placed.length,
        x,
        y,
        z,
        l: item.along,
        w: item.across,
        h: chosen.h,
        rotated: item.rotated,
        weight: chosen.weight,
        support: z > EPS ? Math.min(1, supportOf(wall, x, y, z, item.along, item.across)?.support ?? 1) : 1,
        restsOn: sup.map((t) => placed[t.idx].boxId),
        colBase: sup.length ? Math.max(...sup.map((t) => placed[t.idx].colBase)) : Math.min(item.along, item.across),
        maxStackKg: chosen.maxStackKg,
        loadAboveKg: 0,
        noStack: delicateOf(chosen),
        supporters: sup,
      };
      applyLoad(placed, sup, chosen.weight);
      wall.boxes.push(placed.length);
      placed.push(rec);
      left.splice(left.indexOf(chosen), 1);
      totalWeight += chosen.weight;
      volume += item.along * item.across * chosen.h;
    });
    if (!wall.layer.has(z)) wall.layer.set(z, item.box.h);
    for (let k = c.s; k < c.s + c.n; k++) {
      wall.top[k] = z + item.box.h;
      if (delicateOf(item.box)) wall.closed[k] = true;
    }
  };

  // Smallest box height among each stop and the stops loaded after it.
  const laterH: number[] = new Array(stops.length + 1).fill(Infinity);
  for (let i = stops.length - 1; i >= 0; i--) laterH[i] = Math.min(laterH[i + 1], ...stops[i].map((b) => b.h));

  if (stops.length) openWall(0, Math.min(depthFor(stops[0]), trailer.length));
  for (let si = 0; si < stops.length; si++) {
    const left = stops[si].slice();
    while (left.length) {
      if (left.every((b) => totalWeight + b.weight > trailer.maxPayloadKg + EPS)) {
        for (const b of left) overflow.push({ boxId: b.id, stopId: b.stopId, reason: "payload" });
        break;
      }
      const minH = Math.min(laterH[si + 1], ...left.map((b) => b.h));
      let c = choose(left, minH);
      const last = walls[walls.length - 1];
      if (!c && last.boxes.length) {
        // The open walls can take nothing more of this stop: start the next one behind them.
        const x = last.x + last.depth;
        const d = Math.min(depthFor(left), trailer.length - x);
        if (d >= Math.min(...left.map((b) => Math.min(b.l, b.w))) - EPS) {
          openWall(x, d);
          c = choose(left, minH);
        }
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
  const frac = cogX / trailer.length;
  const securement = secureLoad(placed, stopOrder, trailer);
  const dunnage = [...securement.airbags, ...securement.voidFill].reduce((s, d) => s + d.l * d.w * d.h, 0);
  return {
    cap,
    placed,
    overflow,
    volume,
    weight: totalWeight,
    cogMiss: Math.abs(cogX - mid),
    inBand: totalWeight === 0 || (frac >= trailer.cogBand[0] - EPS && frac <= trailer.cogBand[1] + EPS),
    dunnage,
    securement,
  };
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
  const placements: Placement[] = placed.map((o) => ({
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
  }));

  return {
    trailer,
    placements,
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
    wallHeight: run.cap,
    securement: shiftIn ? secureLoad(placements, stopOrder, trailer) : run.securement,
  };
}

function lexLess(a: number[], b: number[]) {
  for (let i = 0; i < a.length; i++) {
    if (a[i] < b[i] - EPS) return true;
    if (a[i] > b[i] + EPS) return false;
  }
  return false;
}

/** Would adding `kg` on top of these supporters exceed any stack limit, all the way down? Weight
 * reaching one box by two paths (a box resting on two stacks that share a base) counts twice. */
function loadFits(placed: Internal[], supporters: Array<{ idx: number; share: number }>, kg: number): boolean {
  const add = new Map<number, number>();
  const spread = (sup: Array<{ idx: number; share: number }>, w: number) => {
    for (const s of sup) {
      add.set(s.idx, (add.get(s.idx) ?? 0) + w * s.share);
      spread(placed[s.idx].supporters, w * s.share);
    }
  };
  spread(supporters, kg);
  for (const [idx, w] of add) if (placed[idx].loadAboveKg + w > placed[idx].maxStackKg + EPS) return false;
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
