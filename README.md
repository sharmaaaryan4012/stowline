# Stowline

Route-aware trailer loading planner. Each run generates one day of orders from a seed, plans the delivery route, then loads a 53 ft dry van so every stop's freight is at the door when the truck gets there.

Working name; Milestone 1 of [PLAN.md](PLAN.md).

## Run it

```bash
npm install
npm run dev        # http://localhost:3000
npm test           # vitest: packer, generator, route fallback
npm run build
```

The URL carries the day and the step: `/?day=20261203&step=120`. With no `day`, the app uses today's date (America/Chicago) as the seed.

### Routing key (optional)

Routes come from openrouteservice (VROOM optimization + directions, `driving-hgv` profile), served from `api.heigit.org` since `api.openrouteservice.org` was retired in November 2026. Copy `.env.example` to `.env.local` and set `ORS_API_KEY`. `.env.local` is gitignored.

Without a key, or if openrouteservice fails, `/api/route` falls back to nearest neighbour + 2-opt over straight-line distances, draws straight dashed segments, and the UI shows "Approximate route (routing key not configured)". The app never needs the key to work.

Route results are cached by stop-set hash: in memory, then `data/route-cache/<hash>.json`. To precompute cache files with a key:

```bash
ROUTE_CACHE_WRITE=1 npm run dev
npm run precompute-routes                 # today + 30 days
node scripts/precompute-routes.mjs 1 50   # or a seed range
```

## How it works

| Piece | Where |
| --- | --- |
| Seeded RNG (mulberry32) | `lib/rng.ts` |
| Carton catalog, location pool | `lib/data/` |
| Day generator (6 to 10 stops, 40 to 80 orders) | `lib/generate.ts` |
| Route: ORS + cache + fallback | `lib/route/`, `app/api/route/route.ts` |
| Packer (pure TS, tested) | `lib/packing/` |
| Views | `components/` (floor SVG, three.js trailer, MapLibre map, timeline) |

### Trailer numbers (`lib/packing/trailer.ts`)

Typical 53 ft dry van interior from common manufacturer spec sheets: about 52 ft 6 in long (630 in), 100 in wide, 108 in usable height (the rear door opening is the binding height). Payload 45,000 lb (about 20,412 kg). For balance reporting the kingpin is taken as 36 in behind the nose wall and the trailer tandem centre 480 in behind the kingpin; these are approximations.

### Packing rules (`lib/packing/pack.ts`)

- LIFO by stop: the last stop is loaded first at the nose; each stop gets a contiguous slice of the length, so the first stop is at the door.
- Within a stop: extreme-point placement, boxes sorted sturdy first, then heavier, then larger. Yaw rotation only (this side up). The packer prefers the placement that extends the load least toward the door, then lowest, then the left wall: it builds walls floor to ceiling.
- At least 75% of a stacked box's base must rest on boxes directly below it.
- Nothing is stacked on fragile or high-value boxes; they go last in their stop.
- Each carton size has a stack-load limit; weight is passed down proportionally through every box underneath.
- Payload limit is enforced; anything that does not fit (space or weight) is listed as overflow for trailer 2.
- Longitudinal centre of gravity is reported with the kingpin / tandem split. If it sits ahead of the 40% to 60% band and there is free floor, the whole load is set back toward the door and the void at the nose is flagged for bracing.

## Known gaps (Milestone 1)

- `data/route-cache/` holds openrouteservice routes for 2026-12-03 through 2027-01-02 (plus seeds 42, 777 and 123456). Other days call openrouteservice live when a key is set, else fall back to the approximate route.
- The packer is a greedy heuristic. On heavy days it reaches roughly 55 to 70% cube before overflowing, partly because each stop zone ends at a straight wall.
- The load sequence assumes the placement robot can reach any free slot inside the current stop zone.
- No lateral (left/right) balance check.
- Light theme only. Terms, Privacy, 404, SEO files and the full QA checklist are scheduled for before deploy (see PLAN.md).
