import "server-only";

import { promises as fs } from "node:fs";
import path from "node:path";

import type { Place } from "../data/locations";
import type { RoutePlan } from "../types";
import { approximateRoute, stopSetKey } from "./fallback";

// api.openrouteservice.org was shut down in November 2026; openrouteservice now lives
// under api.heigit.org (same keys, same request bodies, new paths).
const HEIGIT_BASE = "https://api.heigit.org";
const OPTIMIZATION_URL = `${HEIGIT_BASE}/vroom/v0`;
const DIRECTIONS_HGV_URL = `${HEIGIT_BASE}/openrouteservice/v2/directions/driving-hgv/geojson`;
const CACHE_DIR = path.join(process.cwd(), "data", "route-cache");

/**
 * Tractor + 53 ft trailer, for the driving-hgv profile (metres and tonnes):
 * ~22 m overall, 2.6 m (102 in) wide, 4.11 m (13 ft 6 in) tall, 36.3 t (80,000 lb) gross.
 */
const HGV_RESTRICTIONS = { length: 22, width: 2.6, height: 4.11, weight: 36.3 };

const memory = new Map<string, RoutePlan>();

export const NO_KEY_NOTE = "Approximate route (routing key not configured)";
export const ORS_FAILED_NOTE = "Approximate route (routing service unavailable)";

async function readCacheFile(key: string): Promise<RoutePlan | null> {
  try {
    const raw = await fs.readFile(path.join(CACHE_DIR, `${key}.json`), "utf8");
    const plan = JSON.parse(raw) as RoutePlan;
    return Array.isArray(plan.order) && Array.isArray(plan.geometry) ? plan : null;
  } catch {
    return null;
  }
}

async function writeCacheFile(key: string, plan: RoutePlan) {
  // Only the precompute script (dev server with ROUTE_CACHE_WRITE=1) writes committed cache files.
  if (process.env.NODE_ENV === "production" || process.env.ROUTE_CACHE_WRITE !== "1") return;
  await fs.mkdir(CACHE_DIR, { recursive: true });
  await fs.writeFile(path.join(CACHE_DIR, `${key}.json`), JSON.stringify(plan, null, 2) + "\n");
}

async function orsJson<T>(url: string, key: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: { Authorization: key, "Content-Type": "application/json", Accept: "application/json, application/geo+json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
    cache: "no-store",
  });
  if (!res.ok) {
    const detail = (await res.text().catch(() => "")).slice(0, 300);
    throw new Error(`openrouteservice ${res.status} ${new URL(url).pathname}: ${detail}`);
  }
  return (await res.json()) as T;
}

interface OptimizationResponse {
  routes?: Array<{ steps: Array<{ type: string; job?: number }> }>;
  unassigned?: Array<{ id: number }>;
}

interface DirectionsResponse {
  features?: Array<{
    geometry: { coordinates: Array<[number, number]> };
    properties: { summary?: { distance?: number; duration?: number } };
  }>;
}

async function fromOrs(apiKey: string, depot: Place, stops: readonly Place[]): Promise<RoutePlan> {
  const start: [number, number] = [depot.lng, depot.lat];
  const opt = await orsJson<OptimizationResponse>(OPTIMIZATION_URL, apiKey, {
    jobs: stops.map((s, i) => ({ id: i + 1, location: [s.lng, s.lat] })),
    vehicles: [{ id: 1, profile: "driving-hgv", start, end: start }],
  });
  const steps = opt.routes?.[0]?.steps ?? [];
  const order = steps.filter((s) => s.type === "job" && typeof s.job === "number").map((s) => stops[s.job! - 1]);
  if (order.length !== stops.length) throw new Error("optimization left stops unassigned");

  const coords = [depot, ...order, depot].map((p) => [p.lng, p.lat]);
  const dir = await orsJson<DirectionsResponse>(DIRECTIONS_HGV_URL, apiKey, {
    coordinates: coords,
    options: { vehicle_type: "hgv", profile_params: { restrictions: HGV_RESTRICTIONS } },
  });
  const feature = dir.features?.[0];
  if (!feature) throw new Error("directions returned no route");
  const summary = feature.properties.summary ?? {};
  return {
    order: order.map((s) => s.id),
    geometry: feature.geometry.coordinates.map(([lng, lat]) => [lng, lat] as [number, number]),
    distanceKm: Math.round(((summary.distance ?? 0) / 1000) * 10) / 10,
    durationMin: summary.duration != null ? Math.round(summary.duration / 60) : null,
    source: "ors",
    note: null,
  };
}

/**
 * Route for a depot and stop set: memory cache, then committed cache file,
 * then openrouteservice (if ORS_API_KEY is set), else nearest neighbour + 2-opt.
 * Never throws.
 */
export async function planRoute(depot: Place, stops: readonly Place[]): Promise<RoutePlan & { key: string }> {
  const key = stopSetKey(depot, stops);
  const hit = memory.get(key) ?? (await readCacheFile(key));
  if (hit) {
    memory.set(key, hit);
    return { ...hit, source: hit.source === "approximate" ? "approximate" : "cache", key };
  }

  const apiKey = process.env.ORS_API_KEY?.trim();
  if (!apiKey) return { ...approximateRoute(depot, stops, NO_KEY_NOTE), key };

  try {
    const plan = await fromOrs(apiKey, depot, stops);
    memory.set(key, plan);
    await writeCacheFile(key, plan).catch(() => undefined);
    return { ...plan, key };
  } catch (err) {
    console.warn(`[route] ${key}: ${err instanceof Error ? err.message : String(err)}`);
    return { ...approximateRoute(depot, stops, ORS_FAILED_NOTE), key };
  }
}
