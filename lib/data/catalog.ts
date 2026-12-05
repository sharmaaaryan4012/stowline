/**
 * Fixed, modular carton catalog. Dimensions are outside dimensions in inches, weights are per-box
 * ranges in kg, and maxStackKg is the most weight (kg) a box may carry on its top face, a
 * conservative figure for corrugated cartons of that size and for a standard pallet.
 *
 * Footprints are multiples of 12.5 in, so any mix of cartons, turned either way, tiles the 100 in
 * trailer width with no gap (8, 4 or 2 across). Heights of 9, 12, 24 and 36 in stack to the 108 in
 * door height in many ways (12 x 9, 9 x 12, 3 x 36, 3 x 24 + 36). This is the idea behind modular
 * packaging standards such as ISO 3394, which size cartons to tile a pallet and a truck. No carton
 * is more than three times as tall as its narrow side, so none tips over on its own.
 *
 * The 48 x 40 in pallet stays as it is, because that is what customers ship on. Two across leave
 * a 4 in gap, which an airbag fills.
 */
export type CartonCode = "S" | "M" | "L" | "XL" | "FLAT" | "TALL" | "PLT";

export interface Carton {
  code: CartonCode;
  label: string;
  l: number;
  w: number;
  h: number;
  minKg: number;
  maxKg: number;
  maxStackKg: number;
}

export const CATALOG: Record<CartonCode, Carton> = {
  S: { code: "S", label: "Small carton", l: 12.5, w: 12.5, h: 9, minKg: 2, maxKg: 7, maxStackKg: 35 },
  M: { code: "M", label: "Medium carton", l: 25, w: 12.5, h: 12, minKg: 4, maxKg: 14, maxStackKg: 70 },
  L: { code: "L", label: "Large carton", l: 25, w: 25, h: 12, minKg: 8, maxKg: 22, maxStackKg: 110 },
  XL: { code: "XL", label: "Extra-large carton", l: 25, w: 25, h: 24, minKg: 12, maxKg: 32, maxStackKg: 150 },
  FLAT: { code: "FLAT", label: "Flat carton", l: 37.5, w: 25, h: 9, minKg: 6, maxKg: 18, maxStackKg: 60 },
  TALL: { code: "TALL", label: "Tall carton", l: 25, w: 12.5, h: 36, minKg: 10, maxKg: 26, maxStackKg: 90 },
  PLT: { code: "PLT", label: "Pallet, 48 x 40", l: 48, w: 40, h: 50, minKg: 250, maxKg: 650, maxStackKg: 900 },
};

export const CARTON_CODES = Object.keys(CATALOG) as CartonCode[];
