import type { Placement } from "./pack";
import type { TrailerSpec } from "./trailer";

/**
 * How the load is held in place once it is packed, the way a dry van is secured in practice:
 * freight in contact with the walls and with each other, dunnage in the gaps that are left, and
 * load bars (load locks) across the trailer.
 *
 * Every side of every box is checked: both sidewall sides, the nose side and the door side. A
 * side is held when freight, dunnage or a wall stands within 3 in of it over at least its lower
 * half: then the box can neither slide nor tip that way. Otherwise the gap is closed:
 *   3 to 18 in: an airbag.
 *   wider, along the trailer: a load bar across the trailer at that face (a step in the load, or
 *     the open face at the door), where nothing is in the bar's way.
 *   wider otherwise: void fill (blocking, foam or air pillows) up to the top of the box.
 * Dunnage always stands on the floor or on freight, never in the air: where a box stands taller
 * than its neighbour, the fill sits on the neighbour. A bar also goes at the door face and at the
 * face left behind after each stop, so the rest of the load stays braced for the next leg.
 */
export interface Dunnage {
  kind: "airbag" | "void";
  x: number;
  y: number;
  z: number;
  l: number;
  w: number;
  h: number;
  /** goes in once this many boxes are loaded */
  step: number;
}

export interface LoadBar {
  /** the bar is set after this stop's freight is off; null = the bar at the doors for departure */
  afterStopId: string | null;
  /** inches from the nose */
  x: number;
  /** heights of the bars across the face, inches from the floor */
  heights: number[];
}

/** A load bar across a step in the face of the load, holding the boxes that end there. */
export interface StepBar {
  /** inches from the nose */
  x: number;
  /** height of the bar, inches from the floor */
  z: number;
  /** goes in once this many boxes are loaded */
  step: number;
}

export interface Securement {
  airbags: Dunnage[];
  voidFill: Dunnage[];
  loadBars: LoadBar[];
  /** bars across the steps of a stepped face, where a wall ends lower than the one behind it */
  stepBars: StepBar[];
  /** cubic inches of void fill */
  voidVolume: number;
}

/** Gaps of this many inches or less are tight; boxes are in contact or close enough. */
export const MIN_GAP = 3;
/** A large dunnage airbag fills a gap up to about this wide. Wider gaps get void fill. */
export const MAX_BAG_GAP = 18;

const EPS = 1e-6;

/** Sorted distinct values. */
function breaks(values: number[]): number[] {
  const s = values.slice().sort((a, b) => a - b);
  const out: number[] = [];
  for (const v of s) if (!out.length || v - out[out.length - 1] > EPS) out.push(v);
  return out;
}

/** Index of v in sorted breakpoints (v is one of them). */
function at(arr: number[], v: number): number {
  let lo = 0;
  let hi = arr.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (arr[mid] < v - EPS) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export function secureLoad(placements: readonly Placement[], stopOrder: readonly string[], trailer: TrailerSpec): Securement {
  if (!placements.length) return { airbags: [], voidFill: [], loadBars: [], stepBars: [], voidVolume: 0 };
  const face = placements.reduce((m, p) => Math.max(m, p.x + p.l), 0);

  // The floor of the loaded section, cut at every box edge: each cell is under one stack of freight.
  const xs = breaks([0, face, ...placements.flatMap((p) => [p.x, p.x + p.l])]);
  const ys = breaks([0, trailer.width, ...placements.flatMap((p) => [p.y, p.y + p.w])]);
  const nx = xs.length - 1;
  const ny = ys.length - 1;
  const cell = (i: number, j: number) => i * ny + j;
  const stacks: number[][] = Array.from({ length: nx * ny }, () => []);
  placements.forEach((p, k) => {
    const i1 = at(xs, p.x + p.l);
    const j1 = at(ys, p.y + p.w);
    for (let i = at(xs, p.x); i < i1; i++) for (let j = at(ys, p.y); j < j1; j++) stacks[cell(i, j)].push(k);
  });

  const raw: Dunnage[] = [];
  const stepBars: StepBar[] = [];
  // Can a 2 in bar go across the full width at height z, just behind x? Nothing may be in its way.
  const barFits = (x: number, z: number) =>
    placements.every((o) => !(o.x < x + 2 - EPS && o.x + o.l > x + EPS && o.z < z + 1 - EPS && o.z + o.h > z - 1 + EPS)) &&
    raw.every((o) => !(o.x < x + 2 - EPS && o.x + o.l > x + EPS && o.z < z + 1 - EPS && o.z + o.h > z - 1 + EPS));
  // Height each cell is solid to (freight or dunnage), and the load step that made it so.
  const top = new Float64Array(nx * ny);
  const topStep = new Int32Array(nx * ny);

  // Holes under an overhang: fill them so every stack is solid from the floor to its top.
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < ny; j++) {
      const c = cell(i, j);
      const list = stacks[c].slice().sort((a, b) => placements[a].z - placements[b].z);
      let z = 0;
      for (const k of list) {
        const p = placements[k];
        if (p.z > z + EPS) raw.push({ kind: "void", x: xs[i], y: ys[j], z, l: xs[i + 1] - xs[i], w: ys[j + 1] - ys[j], h: p.z - z, step: p.step + 1 });
        if (p.z + p.h > z) {
          z = p.z + p.h;
          topStep[c] = p.step + 1;
        }
      }
      top[c] = z;
    }

  // Gaps at a step, waiting for a load bar: the box, the open cells, the bar's place and range.
  interface Step {
    cells: Array<[number, number]>;
    gap: number;
    zTop: number;
    lo: number;
    x: number;
    step: number;
    bar?: StepBar;
  }
  const steps: Step[] = [];
  const fill = (cells: Array<[number, number]>, gap: number, zTop: number, step: number) => {
    const kind = gap <= MAX_BAG_GAP + EPS ? "airbag" : "void";
    for (const [i, j] of cells) {
      const c = cell(i, j);
      if (top[c] >= zTop - EPS) continue;
      raw.push({ kind, x: xs[i], y: ys[j], z: top[c], l: xs[i + 1] - xs[i], w: ys[j + 1] - ys[j], h: zTop - top[c], step });
      top[c] = zTop;
      topStep[c] = Math.max(topStep[c], step);
    }
  };

  // Each side of each box, lowest boxes first so fill for a low box can carry fill for a higher one.
  const order = placements.map((_, k) => k).sort((a, b) => placements[a].z + placements[a].h - (placements[b].z + placements[b].h) || placements[a].step - placements[b].step);
  for (const k of order) {
    const p = placements[k];
    const zTop = p.z + p.h;
    const i0 = at(xs, p.x);
    const i1 = at(xs, p.x + p.l);
    const j0 = at(ys, p.y);
    const j1 = at(ys, p.y + p.w);
    // A strip of cells running away from one face, nearest first; it ends at the wall, the nose or
    // the load face (where the load bar holds it). alongX: the strip runs along the length.
    const strips: Array<{ cells: Array<[number, number]>; alongX: boolean; door?: boolean; nose?: boolean }> = [];
    for (let j = j0; j < j1; j++) {
      const door: Array<[number, number]> = [];
      for (let i = i1; i < nx; i++) door.push([i, j]);
      const nose: Array<[number, number]> = [];
      for (let i = i0 - 1; i >= 0; i--) nose.push([i, j]);
      strips.push({ cells: door, alongX: true, door: true }, { cells: nose, alongX: true, nose: true });
    }
    for (let i = i0; i < i1; i++) {
      const right: Array<[number, number]> = [];
      for (let j = j1; j < ny; j++) right.push([i, j]);
      const left: Array<[number, number]> = [];
      for (let j = j0 - 1; j >= 0; j--) left.push([i, j]);
      strips.push({ cells: right, alongX: false }, { cells: left, alongX: false });
    }
    for (const { cells, alongX, door, nose } of strips) {
      const open: Array<[number, number]> = [];
      let gap = 0;
      let step = p.step + 1;
      let held = false;
      for (const [i, j] of cells) {
        const c = cell(i, j);
        step = Math.max(step, topStep[c]);
        if (top[c] >= p.z + p.h / 2 - EPS) {
          held = true; // freight or dunnage up to at least half this box's height: it can neither slide nor tip this way
          break;
        }
        open.push([i, j]);
        gap += alongX ? xs[i + 1] - xs[i] : ys[j + 1] - ys[j];
      }
      if (gap <= MIN_GAP + EPS) continue; // tight enough
      if ((door || nose) && (gap > MAX_BAG_GAP + EPS || (door && !held))) {
        // A step: this box stands taller than the freight in front of it (or behind it) for more
        // than an airbag can span, or all the way to the door. A load bar across the trailer at the
        // step holds it, where one fits; otherwise the step is filled. Bars are set once all the
        // other dunnage is in, so nothing else ends up in a bar's way.
        steps.push({ cells: open, gap, zTop, lo: Math.max(p.z, top[cell(open[0][0], open[0][1])]), x: door ? p.x + p.l : p.x - 2, step });
        continue;
      }
      fill(open, gap, zTop, step);
    }
  }

  // Bars for the steps. A step with no room for a bar is filled; fill can block a bar set earlier,
  // whose steps then try again.
  let pending = steps;
  for (let round = 0; pending.length; round++) {
    const failed: Step[] = [];
    for (const st of pending) {
      st.bar = undefined;
      const have = stepBars.find((b) => Math.abs(b.x - st.x) <= EPS && b.z > st.lo + 1 && b.z < st.zTop - 1);
      const z = Math.round(Math.max(st.lo + 2, st.zTop - 6));
      if (have) {
        have.step = Math.max(have.step, st.step);
        st.bar = have;
      } else if (round < 8 && z < st.zTop - 1 && barFits(st.x, z)) {
        st.bar = { x: st.x, z, step: st.step };
        stepBars.push(st.bar);
      } else failed.push(st);
    }
    for (const st of failed) fill(st.cells, st.gap, st.zTop, st.step);
    const blocked = new Set(stepBars.filter((b) => !barFits(b.x, b.z)));
    if (!blocked.size) break;
    for (let i = stepBars.length - 1; i >= 0; i--) if (blocked.has(stepBars[i])) stepBars.splice(i, 1);
    pending = steps.filter((st) => st.bar && blocked.has(st.bar));
  }

  const merged = mergeDunnage(raw);
  const airbags = merged.filter((d) => d.kind === "airbag");
  const voidFill = merged.filter((d) => d.kind === "void");

  // Load bars: at the doors-side face of the whole load, and at the face left after each stop.
  const bars: LoadBar[] = [];
  const faceOf = (rest: readonly Placement[]) => {
    const x = rest.reduce((m, p) => Math.max(m, p.x + p.l), 0);
    const high = rest.filter((p) => p.x + p.l >= x - 12).reduce((m, p) => Math.max(m, p.z + p.h), 0);
    const heights = high > 48 ? [24, Math.round(high - 12)] : [Math.round(high / 2)];
    return { x, heights };
  };
  bars.push({ afterStopId: null, ...faceOf(placements) });
  for (let k = 0; k < stopOrder.length - 1; k++) {
    const gone = new Set(stopOrder.slice(0, k + 1));
    const rest = placements.filter((p) => !gone.has(p.stopId));
    if (!rest.length) break;
    const f = faceOf(rest);
    const prev = bars[bars.length - 1];
    if (prev && Math.abs(prev.x - f.x) < 1) continue; // the bar already there still holds the face
    bars.push({ afterStopId: stopOrder[k], ...f });
  }

  return { airbags, voidFill, loadBars: bars, stepBars, voidVolume: voidFill.reduce((s, d) => s + d.l * d.w * d.h, 0) };
}

/** Join pieces of the same kind and step that line up into one block, so a gap reads as one bag or one block. */
function mergeDunnage(pieces: Dunnage[]): Dunnage[] {
  const out = pieces.map((d) => ({ ...d }));
  const same = (a: number, b: number) => Math.abs(a - b) <= EPS;
  for (let changed = true; changed; ) {
    changed = false;
    for (let a = 0; a < out.length; a++)
      for (let b = a + 1; b < out.length; b++) {
        const p = out[a];
        const q = out[b];
        if (p.kind !== q.kind || p.step !== q.step) continue;
        let u: Dunnage | null = null;
        if (same(p.y, q.y) && same(p.w, q.w) && same(p.z, q.z) && same(p.h, q.h) && (same(p.x + p.l, q.x) || same(q.x + q.l, p.x)))
          u = { ...p, x: Math.min(p.x, q.x), l: p.l + q.l };
        else if (same(p.x, q.x) && same(p.l, q.l) && same(p.z, q.z) && same(p.h, q.h) && (same(p.y + p.w, q.y) || same(q.y + q.w, p.y)))
          u = { ...p, y: Math.min(p.y, q.y), w: p.w + q.w };
        else if (same(p.x, q.x) && same(p.l, q.l) && same(p.y, q.y) && same(p.w, q.w) && (same(p.z + p.h, q.z) || same(q.z + q.h, p.z)))
          u = { ...p, z: Math.min(p.z, q.z), h: p.h + q.h };
        if (!u) continue;
        out[a] = u;
        out.splice(b, 1);
        b--;
        changed = true;
      }
  }
  return out;
}
