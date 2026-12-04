import { CARTON_CODES, CATALOG, type CartonCode } from "./data/catalog";
import { DEPOT, LOCATION_POOL } from "./data/locations";
import { mulberry32, randInt, randRange, shuffle, type Rng } from "./rng";
import type { Box, Day, Order } from "./types";

/** Relative frequency of each carton size in an order line. */
const CARTON_WEIGHTS: Record<CartonCode, number> = { S: 22, M: 26, L: 20, XL: 12, FLAT: 8, TALL: 12, PLT: 0 };

function weightedCarton(rng: Rng): CartonCode {
  const codes = CARTON_CODES.filter((c) => CARTON_WEIGHTS[c] > 0);
  const total = codes.reduce((s, c) => s + CARTON_WEIGHTS[c], 0);
  let r = rng() * total;
  for (const c of codes) {
    r -= CARTON_WEIGHTS[c];
    if (r <= 0) return c;
  }
  return codes[codes.length - 1];
}

function makeBox(rng: Rng, code: CartonCode, id: string, orderId: string, stopId: string): Box {
  const c = CATALOG[code];
  const isPallet = code === "PLT";
  const fragile = !isPallet && rng() < 0.08;
  const highValue = !isPallet && !fragile && rng() < 0.05;
  return {
    id,
    orderId,
    stopId,
    code,
    l: c.l,
    w: c.w,
    h: c.h,
    weight: Math.round(randRange(rng, c.minKg, c.maxKg) * 10) / 10,
    fragile,
    highValue,
    maxStackKg: c.maxStackKg,
  };
}

/** Build one deterministic day of orders from a seed. */
export function generateDay(seed: number): Day {
  const rng = mulberry32(seed);
  const stopCount = randInt(rng, 6, 10);
  const stops = shuffle(rng, LOCATION_POOL).slice(0, stopCount);
  const orderCount = randInt(rng, 40, 80);

  const orders: Order[] = [];
  const boxes: Box[] = [];
  let boxSeq = 0;

  for (let i = 0; i < orderCount; i++) {
    // Every stop gets at least one order; the rest are spread at random.
    const stop = i < stops.length ? stops[i] : stops[Math.floor(rng() * stops.length)];
    const orderId = `O${String(i + 1).padStart(3, "0")}`;
    const order: Order = { id: orderId, stopId: stop.id, boxIds: [] };

    const palletOrder = rng() < 0.18;
    const count = palletOrder ? randInt(rng, 1, 3) : randInt(rng, 1, 10);
    for (let b = 0; b < count; b++) {
      const code: CartonCode = palletOrder ? "PLT" : weightedCarton(rng);
      boxSeq += 1;
      const box = makeBox(rng, code, `B${String(boxSeq).padStart(4, "0")}`, orderId, stop.id);
      boxes.push(box);
      order.boxIds.push(box.id);
    }
    orders.push(order);
  }

  return { seed, depot: DEPOT, stops, orders, boxes };
}
