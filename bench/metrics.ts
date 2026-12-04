/**
 * Load-quality measures used by the benchmarks: open floor, trapped voids and boxes with
 * nothing to stop them sliding. Grid resolution 2 in.
 */
import type { LoadPlan } from "../lib/packing/pack";

const G = 2;

export function loadQuality(plan: Pick<LoadPlan, "trailer" | "placements">) {
  const t = plan.trailer;
  const nx = Math.ceil(t.length / G);
  const ny = Math.ceil(t.width / G);
  const top = new Float64Array(nx * ny);
  const filled = new Float64Array(nx * ny);
  const ps = plan.placements;
  let loadEnd = 0;
  let loadStart = t.length;
  for (const p of ps) {
    loadEnd = Math.max(loadEnd, p.x + p.l);
    loadStart = Math.min(loadStart, p.x);
    for (let i = Math.floor(p.x / G); i < Math.ceil((p.x + p.l) / G); i++)
      for (let j = Math.floor(p.y / G); j < Math.ceil((p.y + p.w) / G); j++) {
        const k = i * ny + j;
        top[k] = Math.max(top[k], p.z + p.h);
        filled[k] += p.h;
      }
  }
  let topSum = 0;
  let openFloor = 0;
  let trapped = 0;
  let cells = 0;
  for (let i = Math.floor(loadStart / G); i < Math.ceil(loadEnd / G); i++)
    for (let j = 0; j < ny; j++) {
      const k = i * ny + j;
      cells++;
      topSum += top[k];
      if (top[k] === 0) openFloor++;
      trapped += Math.max(0, top[k] - filled[k]) * G * G;
    }
  // A box slides toward the nose under braking unless its nose-side face rests on the nose wall
  // or on other boxes over at least half its area; sideways unless each side is within 3 in of a box or wall.
  const EPS = 1e-6;
  const ov = (a0: number, a1: number, b0: number, b1: number) => Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));
  let unbracedFore = 0;
  let unbracedSide = 0;
  for (const p of ps) {
    let fore = p.x <= loadStart + EPS ? p.w * p.h : 0;
    let left = p.y <= 3;
    let right = p.y + p.w >= t.width - 3;
    for (const o of ps) {
      if (o === p) continue;
      if (Math.abs(o.x + o.l - p.x) < EPS) fore += ov(p.y, p.y + p.w, o.y, o.y + o.w) * ov(p.z, p.z + p.h, o.z, o.z + o.h);
      const yz = ov(p.x, p.x + p.l, o.x, o.x + o.l) > EPS && ov(p.z, p.z + p.h, o.z, o.z + o.h) > EPS;
      if (yz && o.y + o.w <= p.y + EPS && p.y - (o.y + o.w) <= 3) left = true;
      if (yz && o.y >= p.y + p.w - EPS && o.y - (p.y + p.w) <= 3) right = true;
    }
    if (fore < 0.5 * p.w * p.h) unbracedFore++;
    if (!left || !right) unbracedSide++;
  }
  return {
    loadLength: loadEnd - loadStart,
    meanTop: topSum / Math.max(1, cells),
    openFloor: openFloor / Math.max(1, cells),
    trappedFt3: trapped / 1728,
    unbracedFore,
    unbracedSide,
    boxes: ps.length,
  };
}
