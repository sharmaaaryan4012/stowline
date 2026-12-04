/** mulberry32: small, fast, deterministic 32-bit PRNG. Same seed, same day. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type Rng = () => number;

export const randInt = (rng: Rng, min: number, max: number) => min + Math.floor(rng() * (max - min + 1));
export const randRange = (rng: Rng, min: number, max: number) => min + rng() * (max - min);
export const pick = <T,>(rng: Rng, items: readonly T[]): T => items[Math.floor(rng() * items.length)];

export function shuffle<T>(rng: Rng, items: readonly T[]): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Seeds are positive integers up to 9 digits so they stay readable in a URL. */
export const MAX_SEED = 999_999_999;

export function parseSeed(value: string | string[] | undefined | null): number | null {
  const raw = Array.isArray(value) ? value[0] : value;
  if (!raw || !/^\d{1,9}$/.test(raw)) return null;
  const n = Number(raw);
  return n >= 1 && n <= MAX_SEED ? n : null;
}

export function randomSeed(): number {
  return 1 + Math.floor(Math.random() * MAX_SEED);
}

/** Default seed for a calendar date, e.g. 20261203. */
export function dateSeed(date: Date, timeZone = "America/Chicago"): number {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
  return Number(parts.replace(/-/g, ""));
}
