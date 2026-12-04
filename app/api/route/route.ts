import { NextResponse, type NextRequest } from "next/server";

import { generateDay } from "@/lib/generate";
import { parseSeed } from "@/lib/rng";
import { planRoute } from "@/lib/route/ors";

/**
 * GET /api/route?day=<seed>
 * The stop set is rebuilt from the seed on the server, so the routing key is
 * only ever spent on the app's own generated days.
 */
export async function GET(request: NextRequest) {
  const seed = parseSeed(request.nextUrl.searchParams.get("day"));
  if (seed == null) return NextResponse.json({ error: "day must be a whole number from 1 to 999999999" }, { status: 400 });
  const day = generateDay(seed);
  const plan = await planRoute(day.depot, day.stops);
  return NextResponse.json(plan, { headers: { "Cache-Control": "public, max-age=300" } });
}
