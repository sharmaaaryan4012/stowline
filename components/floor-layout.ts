import type { Model } from "@/lib/model";
import type { Placement } from "@/lib/packing/pack";

export type Orientation = "landscape" | "portrait";

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Lane extends Rect {
  stopId: string;
  index: number;
  label: string;
  labelX: number;
  labelY: number;
  overflow: number;
}

export interface FloorLayout {
  orientation: Orientation;
  vbW: number;
  vbH: number;
  font: number;
  lanes: Lane[];
  laneBox: Map<string, Rect>;
  trailer: Rect;
  wall: Array<[number, number, number, number]>;
  door: { x: number; y: number };
  /** parking spot for the loader when idle */
  loaderHome: { x: number; y: number };
  /** waypoints for the loader (lane to door) and the placement robot (door to slot) */
  paths: (from: Rect, to: Rect) => { loader: Array<[number, number]>; robot: Array<[number, number]> };
  placementRect: (p: Placement) => Rect;
}

const center = (r: Rect): [number, number] => [r.x + r.w / 2, r.y + r.h / 2];

/** Shelf-pack each lane's footprints. u runs along the lane from the aisle end, v across it. */
function packLanes(model: Model, laneLen: number, laneAcross: number) {
  const order = new Map(model.plan.placements.map((p, i) => [p.boxId, i]));
  const perStop = model.stops.map((s) =>
    model.day.boxes
      .filter((b) => b.stopId === s.id)
      .sort((a, b) => (order.get(a.id) ?? 1e9) - (order.get(b.id) ?? 1e9)),
  );

  const attempt = (scale: number) => {
    const out = new Map<string, { u: number; v: number; a: number; b: number }>();
    for (const list of perStop) {
      let u = 0;
      let v = 0;
      let shelf = 0;
      for (const box of list) {
        const a = box.l * scale;
        const b = box.w * scale;
        if (u > 0 && u + a > laneLen) {
          v += shelf + 1.5;
          u = 0;
          shelf = 0;
        }
        if (v + b > laneAcross) return null;
        out.set(box.id, { u, v, a, b });
        u += a + 1.5;
        shelf = Math.max(shelf, b);
      }
    }
    return out;
  };

  for (let s = 1.3; s > 0.05; s -= 0.01) {
    const r = attempt(s);
    if (r) return r;
  }
  return attempt(0.05) ?? new Map();
}

export function computeFloorLayout(model: Model, orientation: Orientation): FloorLayout {
  const n = model.stops.length;
  const T = model.plan.trailer;
  const overflowByStop = new Map<string, number>();
  for (const o of model.plan.overflow) overflowByStop.set(o.stopId, (overflowByStop.get(o.stopId) ?? 0) + 1);

  if (orientation === "landscape") {
    const vbW = 1200;
    const vbH = 600;
    const font = 14;
    const top = 14;
    const gap = 6;
    const left = 14;
    const right = 380;
    // Lanes are only as tall as a stop's boxes need (at most 96 units), centred on the dock door.
    const laneH = Math.min(96, (vbH - top * 2 - gap * (n - 1)) / n);
    const lanesTop = (vbH - (laneH * n + gap * (n - 1))) / 2;
    // Each lane: a stop-number chip at the left, the stop's boxes packed to its right.
    const chipW = 34;
    const lanes: Lane[] = model.stops.map((s, i) => {
      const y = lanesTop + i * (laneH + gap);
      return {
        stopId: s.id,
        index: model.stopIndex.get(s.id) ?? i,
        label: String((model.stopIndex.get(s.id) ?? i) + 1),
        x: left,
        y,
        w: right - left,
        h: laneH,
        labelX: left + chipW / 2,
        labelY: y + laneH / 2,
        overflow: overflowByStop.get(s.id) ?? 0,
      };
    });
    const local = packLanes(model, right - left - chipW - 10, laneH - 8);
    const laneBox = new Map<string, Rect>();
    const laneOf = new Map(model.stops.map((s, i) => [s.id, lanes[i]]));
    for (const b of model.day.boxes) {
      const pos = local.get(b.id);
      const lane = laneOf.get(b.stopId);
      if (!pos || !lane) continue;
      laneBox.set(b.id, { x: lane.x + lane.w - 5 - pos.u - pos.a, y: lane.y + 4 + pos.v, w: pos.a, h: pos.b });
    }

    const st = 700 / T.length;
    const doorY = vbH / 2;
    const wallX = 470;
    const trailer: Rect = { x: wallX + 14, y: doorY - (T.width * st) / 2, w: T.length * st, h: T.width * st };
    const aisleX = 425;
    return {
      orientation,
      vbW,
      vbH,
      font,
      lanes,
      laneBox,
      trailer,
      wall: [
        [wallX, 0, wallX, doorY - 52],
        [wallX, doorY + 52, wallX, vbH],
      ],
      door: { x: wallX, y: doorY },
      loaderHome: { x: aisleX, y: doorY },
      placementRect: (p) => ({ x: trailer.x + (T.length - p.x - p.l) * st, y: trailer.y + p.y * st, w: p.l * st, h: p.w * st }),
      paths: (from, to) => {
        const [fx, fy] = center(from);
        const [tx, ty] = center(to);
        return {
          loader: [
            [fx, fy],
            [aisleX, fy],
            [aisleX, doorY],
            [wallX + 4, doorY],
          ],
          robot: [
            [wallX + 4, doorY],
            [tx, doorY],
            [tx, ty],
          ],
        };
      },
    };
  }

  // Portrait: lanes are columns, aisle below them, trailer backed onto a dock in the bottom wall.
  const vbW = 600;
  const vbH = 1060;
  const font = 15;
  const left = 10;
  const top = 10;
  const gap = 6;
  const laneW = (vbW - left * 2 - gap * (n - 1)) / n;
  const laneBottom = 520;
  const labelH = 26;
  const lanes: Lane[] = model.stops.map((s, i) => {
    const x = left + i * (laneW + gap);
    return {
      stopId: s.id,
      index: model.stopIndex.get(s.id) ?? i,
      label: String((model.stopIndex.get(s.id) ?? i) + 1),
      x,
      y: top,
      w: laneW,
      h: laneBottom - top,
      labelX: x + laneW / 2,
      labelY: top + 18,
      overflow: overflowByStop.get(s.id) ?? 0,
    };
  });
  const local = packLanes(model, laneBottom - top - labelH - 8, laneW - 6);
  const laneBox = new Map<string, Rect>();
  const laneOf = new Map(model.stops.map((s, i) => [s.id, lanes[i]]));
  for (const b of model.day.boxes) {
    const pos = local.get(b.id);
    const lane = laneOf.get(b.stopId);
    if (!pos || !lane) continue;
    // a (along lane) is vertical here.
    laneBox.set(b.id, { x: lane.x + 3 + pos.v, y: laneBottom - 4 - pos.u - pos.a, w: pos.b, h: pos.a });
  }

  const aisleY = 575;
  const wallY = 630;
  const doorX = vbW / 2;
  const st = 400 / T.length;
  const trailer: Rect = { x: doorX - (T.width * st) / 2, y: wallY + 14, w: T.width * st, h: T.length * st };
  return {
    orientation,
    vbW,
    vbH,
    font,
    lanes,
    laneBox,
    trailer,
    wall: [
      [0, wallY, doorX - 52, wallY],
      [doorX + 52, wallY, vbW, wallY],
    ],
    door: { x: doorX, y: wallY },
    loaderHome: { x: doorX, y: aisleY },
    placementRect: (p) => ({ x: trailer.x + p.y * st, y: trailer.y + (T.length - p.x - p.l) * st, w: p.w * st, h: p.l * st }),
    paths: (from, to) => {
      const [fx, fy] = center(from);
      const [tx, ty] = center(to);
      return {
        loader: [
          [fx, fy],
          [fx, aisleY],
          [doorX, aisleY],
          [doorX, wallY + 4],
        ],
        robot: [
          [doorX, wallY + 4],
          [doorX, ty],
          [tx, ty],
        ],
      };
    },
  };
}

/** Point at fraction f (0..1) along a polyline. */
export function along(points: Array<[number, number]>, f: number): [number, number] {
  const segs: number[] = [];
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    const d = Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
    segs.push(d);
    total += d;
  }
  if (total === 0) return points[0];
  let target = Math.min(1, Math.max(0, f)) * total;
  for (let i = 0; i < segs.length; i++) {
    if (target <= segs[i] || i === segs.length - 1) {
      const k = segs[i] === 0 ? 0 : target / segs[i];
      return [points[i][0] + (points[i + 1][0] - points[i][0]) * k, points[i][1] + (points[i + 1][1] - points[i][1]) * k];
    }
    target -= segs[i];
  }
  return points[points.length - 1];
}
