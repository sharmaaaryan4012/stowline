// Precompute openrouteservice routes into data/route-cache/*.json so the
// deployed app does not spend the daily quota.
//
// 1. Put ORS_API_KEY in .env.local.
// 2. Start the dev server with cache writes on:  ROUTE_CACHE_WRITE=1 npm run dev
// 3. In another shell:  node scripts/precompute-routes.mjs [fromSeed] [toSeed]
//    Default range: today's date seed plus the next 30 days.
//    Set BASE_URL if the dev server is not on http://localhost:3000.
//
// Each uncached day costs one optimization call and one directions call per truck. Check
// the current free-plan quotas on your HeiGIT dashboard; the script waits 2 s
// between days to stay under the per-minute limits.

const base = process.env.BASE_URL ?? "http://localhost:3000";

function dateSeed(d) {
  const s = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
  return Number(s.replace(/-/g, ""));
}

const args = process.argv.slice(2).map(Number);
let seeds;
if (args.length > 2 && args.every(Number.isInteger)) {
  seeds = args;
} else if (args.length === 2 && args.every(Number.isInteger)) {
  seeds = Array.from({ length: args[1] - args[0] + 1 }, (_, i) => args[0] + i);
} else {
  const now = Date.now();
  seeds = Array.from({ length: 31 }, (_, i) => dateSeed(new Date(now + i * 86_400_000)));
}

for (const seed of seeds) {
  const res = await fetch(`${base}/api/route?day=${seed}`);
  const body = await res.json();
  const trucks = (body.trucks ?? []).map((t) => `${t.order.length} stops ${t.distanceKm} km`).join(" | ");
  console.log(seed, res.status, body.source, body.key, trucks);
  if (body.source === "approximate") {
    console.error("Got an approximate route: is ORS_API_KEY set and ROUTE_CACHE_WRITE=1 on the dev server?");
    process.exitCode = 1;
    break;
  }
  await new Promise((r) => setTimeout(r, 2000));
}
