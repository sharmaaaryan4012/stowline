import type { CartonCode } from "./data/catalog";
import type { Place } from "./data/locations";

export interface Box {
  id: string;
  orderId: string;
  stopId: string;
  code: CartonCode;
  /** inches */
  l: number;
  w: number;
  h: number;
  /** kg */
  weight: number;
  fragile: boolean;
  highValue: boolean;
  /** kg this box may carry on its top face */
  maxStackKg: number;
}

export interface Order {
  id: string;
  stopId: string;
  boxIds: string[];
}

export interface Day {
  seed: number;
  depot: Place;
  stops: Place[];
  orders: Order[];
  boxes: Box[];
}

export type RouteSource = "ors" | "cache" | "approximate";

/** One truck's road route. */
export interface TruckRoute {
  /** stop ids in delivery order (depot excluded) */
  order: string[];
  /** [lng, lat] pairs from depot through every stop and back */
  geometry: Array<[number, number]>;
  distanceKm: number;
  durationMin: number | null;
}

/** The day's dispatch: one route per truck (one or two trucks). */
export interface RoutePlan {
  trucks: TruckRoute[];
  source: RouteSource;
  note: string | null;
}
