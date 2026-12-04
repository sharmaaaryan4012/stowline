/**
 * Fixed carton catalog. Dimensions are outside dimensions in inches,
 * weights are per-box ranges in kg. maxStackKg is the most weight (kg) the
 * box may carry on its top face, a conservative figure for corrugated
 * cartons of that size and the standard 48 x 40 in pallet.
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
  S: { code: "S", label: "Small carton", l: 12, w: 10, h: 8, minKg: 2, maxKg: 7, maxStackKg: 35 },
  M: { code: "M", label: "Medium carton", l: 18, w: 14, h: 12, minKg: 4, maxKg: 14, maxStackKg: 70 },
  L: { code: "L", label: "Large carton", l: 24, w: 18, h: 16, minKg: 8, maxKg: 22, maxStackKg: 110 },
  XL: { code: "XL", label: "Extra-large carton", l: 30, w: 24, h: 20, minKg: 12, maxKg: 32, maxStackKg: 150 },
  FLAT: { code: "FLAT", label: "Flat carton", l: 36, w: 24, h: 8, minKg: 6, maxKg: 18, maxStackKg: 60 },
  TALL: { code: "TALL", label: "Tall carton", l: 20, w: 16, h: 30, minKg: 10, maxKg: 26, maxStackKg: 90 },
  PLT: { code: "PLT", label: "Pallet, 48 x 40", l: 48, w: 40, h: 50, minKg: 250, maxKg: 650, maxStackKg: 900 },
};

export const CARTON_CODES = Object.keys(CATALOG) as CartonCode[];
